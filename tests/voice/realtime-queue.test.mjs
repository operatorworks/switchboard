import './fixtures/source-loader.mjs';
import './fixtures/offline.mjs';
import assert from 'node:assert/strict';
import { regressionTest } from './fixtures/realtime-regression-register.mjs';
const test = regressionTest(import.meta.url);
const { makeRealtimeFixture } = await import('./fixtures/realtime.mjs');
const api = await import('@operatorworks/switchboard/voice');
const entry = import.meta.resolve('@operatorworks/switchboard/voice/openai-realtime');
const extension = entry.endsWith('.ts') ? 'ts' : 'js';
const { reduceRealtime } = await import(new URL(`./machine.${extension}`, entry));
const { freshEngine } = await import(new URL(`./engine-state.${extension}`, entry));
const { reduceDurable } = await import(new URL(`./durable.${extension}`, entry));
const flush = () => new Promise(resolve => setImmediate(resolve));
function gate() { let release; const promise = new Promise(resolve => { release = resolve; }); return { promise, release }; }
const audio = () => ({ type: 'response.output_audio.delta', response_id: 'r', item_id: 'item', content_index: 0, delta: 'AAA=' });
const caption = () => ({ type: 'response.output_audio_transcript.delta', response_id: 'r', item_id: 'item', content_index: 0, delta: 'caption' });
async function active(extra) { const f = makeRealtimeFixture(extra); await f.commit('input'); await f.created('input'); return f; }

for (const point of ['before-reduction', 'after-commit']) test(`clear preempts media with journal result held ${point}`, async () => {
  const callbacks = []; const f = await active({ onAudio: () => callbacks.push('audio'), onCaption: () => callbacks.push('caption'), stopRenderer: () => callbacks.push('stop') });
  const held = gate(); const entered = gate(); const original = f.store.journal.transactGuarded; let first = true;
  f.store.journal.transactGuarded = async (...args) => {
    if (!first) return original(...args); first = false;
    if (point === 'before-reduction') { entered.release(); await held.promise; return original(...args); }
    const result = await original(...args); entered.release(); await held.promise; return result;
  };
  const pending = f.r.receive(audio()); await entered.promise;
  const clear = f.r.connection.clear('stop');
  assert.deepEqual(callbacks, [], 'clear ingress only reduces; host code stays deferred');
  await flush(); assert.deepEqual(callbacks, ['stop']);
  held.release(); await pending; await clear;
  await f.r.receive(caption()); assert.deepEqual(callbacks, ['stop']);
  await f.done('r', 'cancelled'); await f.r.connection.finishInterrupt('stop'); await f.commit('next'); await f.created('next', 'next-response');
  await f.r.receive({ ...audio(), response_id: 'next-response' }); assert.deepEqual(callbacks, ['stop', 'audio']);
  await f.r.connection.close();
});

test('held input policy does not block clear, receipt persistence or local close', async () => {
  const held = gate(); let stopped = 0;
  const f = makeRealtimeFixture({ admitInput: () => held.promise, stopRenderer: () => { stopped++; } });
  const pending = f.commit('input'); await flush();
  await f.r.receive({ type: 'conversation.item.input_audio_transcription.completed', item_id: 'input', transcript: 'bounded fixture' });
  await f.r.connection.clear('stop'); assert.equal(stopped, 1); assert.equal(f.sent.length, 0);
  held.release('accepted'); await pending; assert.equal(f.sent.length, 0);
  await f.r.connection.finishInterrupt('stop'); assert.equal(f.sent.filter(e => e.type === 'response.create').length, 1);
  await f.r.connection.close();
});

test('preparation can await scoped grant and context while the same pump processes receipts', async () => {
  let bridge; let f; const held = gate(); const entered = gate();
  f = makeRealtimeFixture({ prepareResponse: async (turn, responseRef, scope) => {
    await bridge.grant({ requestRef: 'grant', turn, responseRef, epoch: 1, targets: ['agent'] }, scope);
    await f.r.insertGrantContext('grant', 'bounded context', scope); entered.release(); await held.promise;
  } });
  bridge = api.createVoiceToolBridge({ journal: f.store.journal, fence: 1, authorize: () => true, wait: p => p, execute: async () => ({ status: 'completed', effect: 'complete', result: null }) });
  const pending = f.commit('input'); await entered.promise;
  await f.r.receive({ type: 'conversation.item.input_audio_transcription.completed', item_id: 'input', transcript: 'revised fixture' });
  assert.equal((await f.store.journal.read()).acceptedTurns.input, 'revised fixture');
  await f.r.connection.clear('stop'); held.release(); await pending;
  assert.equal(f.sent.filter(e => e.type === 'response.create').length, 0);
  await f.r.connection.finishInterrupt('stop'); assert.equal(f.sent.filter(e => e.type === 'response.create').length, 1);
  await f.r.connection.close();
});

test('synchronous send receipts and terminal media settle before held transport completion', async () => {
  const held = gate(); const entered = gate(); const received = []; const callbacks = []; let inBoundary = false; let f;
  f = makeRealtimeFixture({ transport: { bufferedAmount: 0, close() {}, send(raw) {
    const frame = JSON.parse(raw); if (frame.type !== 'response.create') return;
    inBoundary = true;
    received.push(f.created('input'), f.r.receive(audio()), f.r.receive(caption()), f.done());
    inBoundary = false; entered.release(); return held.promise;
  } }, onAudio: () => { assert.equal(inBoundary, false); callbacks.push('audio'); }, onCaption: () => { assert.equal(inBoundary, false); callbacks.push('caption'); },
  onGap: () => assert.equal(inBoundary, false), stopRenderer: () => assert.equal(inBoundary, false) });
  const pending = f.commit('input'); await entered.promise; await Promise.all(received);
  assert.deepEqual(callbacks, ['audio', 'caption']);
  assert.equal((await f.store.journal.read()).operations['response:1:input'].result.status, 'completed');
  held.release(); await pending;
  assert.equal((await f.store.journal.read()).operations['response:1:input'].result.status, 'completed');
  await f.r.connection.close();
});

test('accepted publications remain ordered through response.done with a held non-FIFO fence', async () => {
  const output = []; const f = await active({ onAudio: () => output.push('audio'), onCaption: () => output.push('caption') });
  const held = gate(); const entered = gate(); const original = f.store.journal.withFence; let entries = 0;
  f.store.journal.withFence = async (...args) => { entries++; if (entries === 1) { entered.release(); await held.promise; } return original(...args); };
  const first = f.r.receive(audio()); await entered.promise; const second = f.r.receive(caption()); await f.done();
  assert.equal(entries, 1, 'the second publication must wait for first entry, regardless of host scheduling'); assert.deepEqual(output, []);
  held.release(); await first; await second; assert.deepEqual(output, ['audio', 'caption']);
  await f.r.receive(audio()); assert.deepEqual(output, ['audio', 'caption'], 'new deltas after terminal are refused');
  f.r.drained(2); assert.throws(() => f.r.drained(1), /Invalid drain/);
  await f.r.connection.close();
});

test('clear called inside publication revokes the next callback before it begins', async () => {
  const output = []; let clear; let f;
  f = await active({ onAudio: () => { output.push('audio'); clear = f.r.connection.clear('stop'); f.r.drained(2); }, onCaption: () => output.push('caption') });
  const a = f.r.receive(audio()); const b = f.r.receive(caption()); await Promise.all([a, b]); await clear;
  assert.deepEqual(output, ['audio']); await f.r.connection.close();
});

test('clear and close remain responsive to a stalled writer entry and late completion', async () => {
  const f = makeRealtimeFixture(); await f.r.connection.attach(); f.sent.length = 0;
  const held = gate(); const entered = gate(); const original = f.store.journal.withFence; let first = true;
  f.store.journal.withFence = async (...args) => { if (first) { first = false; entered.release(); await held.promise; } return original(...args); };
  const pending = f.commit('input'); const rejected = assert.rejects(pending); await entered.promise;
  await f.r.connection.clear('stop'); await f.r.connection.close(); await rejected;
  held.release(); await flush(); assert.equal(f.sent.length, 0);
});

test('held publication is released by local close without waiting for the journal fence', async () => {
  const f = await active(); const held = gate(); const entered = gate(); const original = f.store.journal.withFence;
  f.store.journal.withFence = async (...args) => { entered.release(); await held.promise; return original(...args); };
  const pending = f.r.receive(audio()); const settled = pending.catch(() => {}); await entered.promise;
  await f.r.connection.close(); await settled; held.release(); await flush();
});

function machineState() { return { engine: freshEngine(), maxAudioBytes: 24000, phase: { kind: 'idle', waiting: null }, reconciliation: { kind: 'clear' }, safetyGeneration: 0,
  epoch: 1, fence: 1, incarnation: 'instance', providerTime: null, closed: false, capabilities: [], preparedProofs: [], pending: null, backlog: [], retainedBytes: 0, retainedCount: 0, audioBytes: 0 }; }
function event(sequence, input) { return { sequence, time: { host: sequence, elapsed: sequence, provider: sequence }, epoch: 1, fence: 1, ...input }; }
function freeze(value) { if (value && typeof value === 'object' && !Object.isFrozen(value)) { Object.freeze(value); for (const item of Object.values(value)) freeze(item); } return value; }
test('transition inputs and retryable durable candidates are immutable and deterministic', async () => {
  let state = machineState();
  for (const input of [{ kind: 'AdapterRequested', requestId: 'clear', action: { kind: 'clear', input: { id: 'stop' } } }, { kind: 'Drained', bytes: 0 }, { kind: 'LocalClose', requestId: 'close' }]) {
    freeze(state); const before = JSON.stringify(state); const e = freeze(event(1, input));
    const first = reduceRealtime(state, e); const second = reduceRealtime(state, e);
    assert.equal(JSON.stringify(state), before); assert.deepEqual(first, second); state = first.state;
  }
  const f = makeRealtimeFixture(); const initial = freeze(await f.store.journal.read());
  const e = event(1, { kind: 'AdapterRequested', requestId: 'initialize', action: { kind: 'initialize', input: {} } });
  const first = reduceDurable(initial, e, 'instance', 'relay'); const second = reduceDurable(initial, e, 'instance', 'relay');
  assert.deepEqual(first, second); assert.equal(initial.providerState, null); assert.notEqual(first.state, initial);
});

for (const frame of [audio(), caption()]) test(`lost ${frame.type} journal notification publishes its accepted descriptor once`, async () => {
  const seen = []; const f = await active({ onAudio: () => seen.push('media'), onCaption: () => seen.push('media') });
  f.store.failNext('after-commit'); await f.r.receive(frame); assert.deepEqual(seen, ['media']); assert.deepEqual(f.gaps, []);
  await f.r.connection.close();
});

test('journal retries compute effects as data and preserve unrelated shared facts', async () => {
  let reducing = false; let reductions = 0;
  const f = makeRealtimeFixture({ onAudio: () => assert.equal(reducing, false), stopRenderer: () => assert.equal(reducing, false) });
  const original = f.store.journal.transactGuarded;
  f.store.journal.transactGuarded = (fence, reduce, guard) => original(fence, current => {
    reducing = true;
    try { const first = reduce(structuredClone(current)); const second = reduce(structuredClone(current)); assert.deepEqual(first, second); reductions += 2; return second; }
    finally { reducing = false; }
  }, guard);
  await f.commit('input'); await f.created('input'); await f.r.receive(audio());
  assert(reductions >= 6); assert.equal(f.sent.filter(e => e.type === 'response.create').length, 1);
  await f.r.connection.close();
});

test('clear, scope expiry and ACK advancement survive a held scoped commit result', async () => {
  let f; let bridge; const held = gate(); const entered = gate(); let scopeSeen;
  f = makeRealtimeFixture({ prepareResponse: async (turn, responseRef, scope) => {
    scopeSeen = scope; await bridge.grant({ requestRef: 'grant', turn, responseRef, epoch: 1, targets: ['agent'] }, scope);
  } });
  bridge = api.createVoiceToolBridge({ journal: f.store.journal, fence: 1, authorize: () => true, wait: p => p, execute: async () => ({ status: 'completed', effect: 'complete', result: null }) });
  const original = f.store.journal.transactGuarded; let first = true;
  f.store.journal.transactGuarded = async (fence, reduce, guard) => {
    const result = await original(fence, reduce, guard);
    if (first && (await f.store.journal.read()).operations['grant:grant']) { first = false; entered.release(); await held.promise; }
    return result;
  };
  const pending = f.commit('input'); const failed = assert.rejects(pending); await entered.promise;
  const clear = f.r.connection.clear('stop'); f.advance(2000); assert.throws(() => scopeSeen.assertActive());
  await f.store.journal.transact(1, state => {
    state.operations['host-ack'] = { id: 'host-ack', payload: '{}', status: 'accepted', effect: 'complete', delivery: 'delivered', result: { highWater: 480 } };
    state.pendingTasks.push('host-task'); return { state, events: [], value: null };
  });
  held.release(); await failed; await clear;
  const current = await f.store.journal.read(); assert.equal(current.operations['host-ack'].result.highWater, 480); assert.deepEqual(current.pendingTasks, ['host-task']);
  assert.equal(current.providerState.phase, 'interrupting'); assert.equal(f.sent.length, 0); await f.r.connection.close();
});

test('local close cancels policy and preparation resources and ignores their late results', async () => {
  for (const stage of ['policy', 'preparation']) {
    const held = gate(); const callbacks = new Set(); let closes = 0;
    const f = makeRealtimeFixture({ schedule: (_ms, cb) => { callbacks.add(cb); return () => callbacks.delete(cb); },
      ...(stage === 'policy' ? { admitInput: () => held.promise } : { prepareResponse: () => held.promise }),
      transport: { bufferedAmount: 0, send() { assert.fail('closed work must never write'); }, close() { closes++; } } });
    const pending = f.commit('input'); const rejected = assert.rejects(pending); await flush(); assert(callbacks.size > 0);
    await f.r.connection.close(); await rejected; assert.equal(callbacks.size, 0); assert.equal(closes, 1);
    held.release('accepted'); await flush(); await f.r.connection.close(); assert.equal(callbacks.size, 0); assert.equal(closes, 1);
  }
});

test('stale writer and request timers cannot expire a newer admission stage', () => {
  let state = machineState();
  state = { ...state, engine: { ...state.engine, requests: { root: { timerToken: 'new', tolerant: false, count: 1, value: null, error: null, bytes: 0 } },
    writes: [{ scope: null, id: 'write', operation: null, requestId: 'root', frame: { type: 'session.update' }, generation: 0, positive: true, status: 'invoked', expiresAt: 2000 }] } };
  const old = reduceRealtime(freeze(state), event(10, { kind: 'WriterExpired', id: 'write', stage: 'entry' }));
  assert.equal(old.state.engine.writes.length, 1); assert.deepEqual(old.effects, []);
  const request = reduceRealtime(old.state, event(11, { kind: 'RequestExpired', requestId: 'root', token: 'old' }));
  assert.equal(request.state.engine.requests.root.count, 1); assert.deepEqual(request.effects, []);
});

test('public interrupt enters adapter clear directly and fences media while its journal request is held', async () => {
  const { makeSessionFixture } = await import('./fixtures/session.mjs');
  const kit = await import('@operatorworks/switchboard/testkit');
  const rt = await import('@operatorworks/switchboard/voice/openai-realtime');
  const f = makeSessionFixture(api, kit); const held = gate(); const entered = gate(); let inFence = false; let clearIngress = false; let callbacks = 0;
  const clock = { now: () => 1000, utc: () => 1000 };
  const r = rt.createRealtimeConnection({ hostClock: api.createVoiceHostClock(clock), clock, journal: f.store.journal, fence: 1, epoch: 1,
    transport: { bufferedAmount: 0, send() {}, close() {} }, mode: 'relay', maxAudioBytes: 24000,
    settings: { model: 'gpt-realtime-2.1', voice: 'marin', maxOutputTokens: 256 }, admitInput: async () => 'accepted',
    onAudio: () => { assert.equal(clearIngress, false); callbacks++; }, onCaption() {}, onTool: async () => {}, onGap() {}, stopRenderer() {} });
  Object.assign(f.provider, r.connection);
  await f.session.open(); await f.session.attachMedia({ rendererId: 'sink', rendererLease: 1, mediaEpoch: 1, renderRate: 24000 });
  await r.receive({ type: 'input_audio_buffer.committed', item_id: 'input' }); await r.receive({ type: 'response.created', response: { id: 'r', metadata: { input_ref: 'input' } } });
  const originalFence = f.store.journal.withFence;
  f.store.journal.withFence = (fence, write) => originalFence(fence, current => { inFence = true; try { return write(current); } finally { inFence = false; } });
  const clear = f.provider.clear;
  f.provider.clear = id => { assert.equal(inFence, false); clearIngress = true; return clear(id); };
  const original = f.store.journal.transactGuarded; let first = true;
  f.store.journal.transactGuarded = async (...args) => { if (clearIngress && first) { first = false; entered.release(); await held.promise; } return original(...args); };
  const version = (await f.store.journal.read()).controlVersion;
  const command = f.session.command({ kind: 'interrupt-speech', operationId: 'stop', fence: 1, version }); await entered.promise;
  const media = r.receive(audio()); held.release(); await media; await r.receive({ type: 'response.done', response: { id: 'r', status: 'cancelled' } }); assert.equal((await command).status, 'accepted'); assert.equal(callbacks, 0);
  await f.session.close();
});
