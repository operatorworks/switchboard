import './fixtures/source-loader.mjs';
import './fixtures/offline.mjs';
import assert from 'node:assert/strict';
import { regressionTest } from './fixtures/realtime-regression-register.mjs';
import { RealtimeScheduler, deferred } from './fixtures/realtime-scheduler.mjs';
const test = regressionTest(import.meta.url);
const { makeRealtimeFixture } = await import('./fixtures/realtime.mjs');
const api = await import('@operatorworks/switchboard/voice');
const audio = delta => ({ type: 'response.output_audio.delta', response_id: 'r', item_id: 'item', content_index: 0, delta });
function holdTransaction(f) {
  const entered = deferred(); const held = deferred(); const original = f.store.journal.transactGuarded; let once = true;
  f.store.journal.transactGuarded = async (...args) => { if (once) { once = false; entered.release(); await held.promise; } return original(...args); };
  return { entered: entered.promise, release: held.release };
}

test('stale receipt retry preserves created before terminal and latest clear ownership', async () => {
  const f = makeRealtimeFixture(); await f.commit('input'); const h = holdTransaction(f);
  const created = f.created('input'); await h.entered;
  const older = f.r.connection.clear('older'); const newer = f.r.connection.clear('newer'); const done = f.done('r', 'cancelled');
  h.release(); await Promise.all([created, older, newer, done]);
  await f.r.connection.finishInterrupt('newer');
  assert.equal((await f.store.journal.read()).providerState.interruptPlan, null);
  await f.commit('next'); assert.equal(f.sent.filter(x => x.type === 'response.create').length, 2); await f.r.connection.close();
});

test('clear as first call initializes before taking the durable barrier', async () => {
  const prior = makeRealtimeFixture(); await prior.r.connection.attach(); await prior.r.connection.close();
  const f = { ...makeRealtimeFixture({ journal: prior.store.journal }), store: prior.store }; const h = holdTransaction(f); const clear = f.r.connection.clear('first'); await h.entered; h.release(); const plan = await clear; assert.equal(plan.interruptionId, 'first');
  await f.r.connection.finishInterrupt('first'); await f.r.connection.attach(); await f.r.connection.close();
});

test('expired queued and pending commands never acquire a later writer permit', async () => {
  for (const pending of [false, true]) {
    const s = new RealtimeScheduler(1); const f = makeRealtimeFixture({ clock: s.clock }); await f.r.connection.attach();
    const h = holdTransaction(f);
    const first = pending ? f.r.deliverFunctionOutput('call', 'task', {}) : f.r.receive({ type: 'input_audio_buffer.speech_started' });
    const results = [first.catch(e => e)]; await h.entered;
    if (!pending) results.push(f.r.deliverFunctionOutput('call', 'task', {}).catch(e => e));
    await s.checkpoint(); s.advance(2100); await s.releaseAll(); h.release(); await Promise.all(results); await s.checkpoint();
    assert.equal(f.sent.filter(x => x.item?.type === 'function_call_output').length, 0);
    assert(f.gaps.includes('realtime-request-timeout-replace-epoch')); await assert.rejects(f.r.connection.attach(), /replace-epoch/);
    assert.equal((await f.store.journal.read()).operations['delivery:1:call'], undefined); await f.r.connection.close();
  }
  // A stalled fault report must not recursively create more recovery timers.
  const s = new RealtimeScheduler(1); const f = makeRealtimeFixture({ clock: s.clock }); await f.r.connection.attach();
  const held = deferred(); const entered = deferred(); const original = f.store.journal.transactGuarded;
  f.store.journal.transactGuarded = async (...args) => { entered.release(); await held.promise; return original(...args); };
  const request = f.r.deliverFunctionOutput('call', 'task', {}).catch(e => e); await entered.promise;
  s.advance(2100); await s.releaseAll(); await request; s.advance(2100); await s.releaseAll();
  assert.equal(s.timers.size, 0); held.release(); await s.checkpoint(); await f.r.connection.close();
});

test('late sideband response owner requires its exact buffer clear receipt', async () => {
  const s = new RealtimeScheduler(1); const f = makeRealtimeFixture({ mode: 'sideband', clock: s.clock }); await f.commit('input');
  await f.r.connection.clear('stop'); let finished = false; const finish = f.r.connection.finishInterrupt('stop').then(() => { finished = true; });
  await s.checkpoint(); await f.created('input'); await f.r.receive({ type: 'output_audio_buffer.started', response_id: 'r' }); await f.done('r', 'cancelled');
  await s.checkpoint(); assert.equal(finished, false); assert.equal(f.sent.filter(x => x.type === 'output_audio_buffer.clear').length, 1);
  await f.r.receive({ type: 'output_audio_buffer.cleared', response_id: 'r' }); await finish; await f.r.connection.close();
});

test('plain cancel cannot be undone by a late preparation callback', async () => {
  const entered = deferred(); const held = deferred(); const f = makeRealtimeFixture({ prepareResponse: async () => { entered.release(); await held.promise; } });
  const input = f.commit('input'); await entered.promise; await f.r.connection.cancel(); held.release(); await input;
  assert.equal(f.sent.filter(x => x.type === 'response.create').length, 0);
  assert.equal((await f.store.journal.read()).operations['response:1:input'].effect, 'none'); await f.r.connection.close();
});

test('completion narration waits for successful context and refuses an interrupt boundary', async () => {
  for (const interrupted of [false, true]) {
    const f = makeRealtimeFixture(); await f.r.connection.attach();
    await f.store.journal.transact(1, state => { state.connection = 'ready'; state.media = { rendererId: 'sink', rendererLease: 1, mediaEpoch: 1, renderRate: 24000 }; return { state, events: [], value: null }; });
    if (interrupted) await f.r.connection.clear('stop');
    const send = f.transport.send; f.transport.send = raw => { if (JSON.parse(raw).type === 'conversation.item.create') throw new Error('Context send failed'); return send(raw); };
    if (interrupted) { assert.equal(await f.r.completeAtQuietBoundary('task', 1, 'result', true), false); await f.r.connection.finishInterrupt('stop'); }
    else await assert.rejects(f.r.completeAtQuietBoundary('task', 1, 'result', true));
    assert.equal(f.sent.filter(x => x.type === 'response.create').length, 0); await f.r.connection.close();
  }
});

test('policy callbacks admit turns in provider commit order', async () => {
  const s = new RealtimeScheduler(1); const held = deferred(); const f = makeRealtimeFixture({ clock: s.clock, admitInput: item => item === 'a' ? held.promise : Promise.resolve('accepted') });
  const a = f.commit('a'); await s.checkpoint(); const b = f.commit('b'); const c = f.commit('c'); await s.checkpoint();
  assert.equal(f.sent.filter(x => x.type === 'response.create').length, 0); held.release('accepted'); await Promise.all([a, b, c]);
  assert.equal(f.sent.filter(x => x.type === 'response.create').length, 0);
  assert.equal(f.sent.find(x => x.type === 'conversation.item.delete').item_id, 'c');
  await f.r.receive({ type: 'conversation.item.deleted', item_id: 'c' });
  assert.equal(f.sent.find(x => x.type === 'response.create').response.metadata.input_ref, 'a');
  assert(Object.hasOwn((await f.store.journal.read()).acceptedTurns, 'b')); await f.r.connection.close();
});

test('overflow terminal clears reconciliation and preserves the next input', async () => {
  const prepared = []; const f = makeRealtimeFixture({ maxAudioBytes: 2, prepareResponse: async item => { prepared.push(item); } }); await f.commit('a'); await f.created('a');
  await f.r.receive(audio('AAAAAA==')); await f.done('r', 'cancelled'); await f.commit('b');
  assert.equal(f.sent.filter(x => x.type === 'response.create').length, 2); assert.deepEqual(prepared, ['a', 'b']); await f.r.connection.close();
});

test('drain cannot spend reserved unpublished audio', async () => {
  const entered = deferred(); const held = deferred(); const f = makeRealtimeFixture({ maxAudioBytes: 2 }); await f.commit('a'); await f.created('a');
  const original = f.store.journal.withFence; f.store.journal.withFence = async (...args) => { entered.release(); await held.promise; return original(...args); };
  const delta = f.r.receive(audio('AAA=')); await entered.promise;
  assert.throws(() => f.r.drained(2), /Invalid drain/); held.release(); await delta; f.r.drained(2); await f.r.connection.close();
});





test('invocation evidence survives an unrelated commit before the invoked receipt', async () => {
  const s = new RealtimeScheduler(1); let f; let receipt; let h;
  f = makeRealtimeFixture({ clock: s.clock, transport: { bufferedAmount: 0, close() {}, send(raw) {
    f.sent.push(JSON.parse(raw));
    if (JSON.parse(raw).type === 'response.create' && !h) { h = holdTransaction(f); receipt = f.r.receive({ type: 'input_audio_buffer.speech_stopped' }); }
  } } });
  const input = f.commit('input'); await s.checkpoint(); await h.entered;
  const clear = f.r.connection.clear('stop'); const finish = f.r.connection.finishInterrupt('stop'); const observed = finish.catch(e => e);
  h.release(); await Promise.all([input, receipt, clear]); await s.checkpoint();
  assert.notEqual((await f.store.journal.read()).operations['response:1:input'].effect, 'none');
  assert.equal(f.sent.filter(x => x.type === 'response.create').length, 1);
  await f.created('input'); await f.done('r', 'cancelled'); await observed; await f.r.connection.close();
});

test('completed preparation proof survives its callback deadline while interrupted', async () => {
  const s = new RealtimeScheduler(1); let preparations = 0; const f = makeRealtimeFixture({ clock: s.clock, prepareResponse: async () => { preparations++; } });
  const entered = deferred(); const held = deferred(); const original = f.store.journal.withFence; let once = true;
  f.store.journal.withFence = async (...args) => { if (once) { once = false; entered.release(); await held.promise; } return original(...args); };
  const input = f.commit('input'); await entered.promise; await f.r.connection.clear('stop'); held.release(); await input;
  s.advance(2100); await s.releaseAll(); await f.r.connection.finishInterrupt('stop'); await s.checkpoint();
  assert.equal(preparations, 1); assert.equal(f.sent.filter(x => x.type === 'response.create').length, 1); await f.r.connection.close();
});

for (const expire of [false, true]) test(`preparation context parks at clear and retains the original deadline expire=${expire}`, async () => {
  const s = new RealtimeScheduler(1); const startContext = deferred(); const entered = deferred(); const held = deferred(); let bridge; let f; let contextResult;
  f = makeRealtimeFixture({ clock: s.clock, prepareResponse: async (turn, responseRef, scope) => {
    await bridge.grant({ requestRef: 'grant', turn, responseRef, epoch: 1, targets: ['agent'] }, scope);
    await startContext.promise;
    contextResult = f.r.insertGrantContext('grant', 'context', scope); await contextResult;
  } });
  bridge = api.createVoiceToolBridge({ journal: f.store.journal, fence: 1, authorize: () => true, wait: p => p, execute: async () => ({ status: 'completed', effect: 'complete', result: null }) });
  const original = f.store.journal.withFence; let once = true;
  f.store.journal.withFence = async (...args) => { if (once) { once = false; entered.release(); await held.promise; } return original(...args); };
  const input = f.commit('input').catch(e => e); await s.checkpoint(); s.advance(1500); startContext.release(); await entered.promise;
  let contextSettled = false; const context = contextResult.then(() => { contextSettled = true; return 'sent'; }, () => { contextSettled = true; return 'refused'; }); await f.r.connection.clear('stop'); held.release(); await s.checkpoint();
  assert.equal(f.sent.length, 0); assert.equal(contextSettled, false);
  if (expire) {
    s.advance(501); await s.releaseAll(); assert.equal(await context, 'refused'); await input;
    assert.equal((await f.store.journal.read()).operations['context:1:grant'].effect, 'none');
  } else {
    await f.r.connection.finishInterrupt('stop'); assert.equal(await context, 'sent'); await input;
    assert.equal(f.sent.filter(x => x.type === 'conversation.item.create').length, 1);
  }
  await f.r.connection.close();
});

test('preparation expiry reports an already committed grant truthfully', async () => {
  const s = new RealtimeScheduler(1); const entered = deferred(); const held = deferred(); let bridge; let grant;
  const f = makeRealtimeFixture({ clock: s.clock, prepareResponse: async (turn, responseRef, scope) => {
    grant = bridge.grant({ requestRef: 'grant', turn, responseRef, epoch: 1, targets: ['agent'] }, scope); await grant;
  } });
  bridge = api.createVoiceToolBridge({ journal: f.store.journal, fence: 1, authorize: () => true, wait: p => p, execute: async () => ({ status: 'completed', effect: 'complete', result: null }) });
  const read = f.store.journal.read; let once = true;
  f.store.journal.read = async () => { const state = await read(); if (once && state.operations['grant:grant']) { once = false; entered.release(); await held.promise; } return state; };
  const input = f.commit('input').catch(e => e); await entered.promise; const granted = grant.then(() => true, () => false);
  s.advance(2001); await s.releaseAll(); held.release(); assert.equal(await granted, true); await input; await f.r.connection.close();
});

test('active reconciliation during clear cancels and clears the discovered response', async () => {
  const s = new RealtimeScheduler(1); const f = makeRealtimeFixture({ mode: 'sideband', clock: s.clock }); await f.commit('input'); await f.r.connection.clear('stop');
  s.advance(2100); await s.releaseAll(); await f.r.tick();
  await f.r.reconcileResponse({ ref: 'input', outcome: 'active', responseId: 'r' });
  assert.equal(f.sent.filter(x => x.type === 'response.cancel').length, 1); assert.equal(f.sent.filter(x => x.type === 'output_audio_buffer.clear').length, 1);
  await f.done('r', 'cancelled'); await f.r.receive({ type: 'output_audio_buffer.cleared', response_id: 'r' }); await f.r.connection.finishInterrupt('stop'); await f.r.connection.close();
});



async function reducerFixture() {
  const entry = import.meta.resolve('@operatorworks/switchboard/voice/openai-realtime'); const extension = entry.endsWith('.ts') ? 'ts' : 'js';
  const { reduceRealtime } = await import(new URL(`./machine.${extension}`, entry));
  const { freshEngine } = await import(new URL(`./engine-state.${extension}`, entry));
  const { freshRealtimeSnapshot } = await import(new URL(`./state.${extension}`, entry));
  const state = { engine: freshEngine(), maxAudioBytes: 24000, phase: { kind: 'idle', waiting: null }, reconciliation: { kind: 'clear' }, safetyGeneration: 0,
    epoch: 1, fence: 1, incarnation: 'instance', providerTime: null, closed: false, capabilities: [], preparedProofs: [], pending: null, backlog: [], retainedBytes: 0, retainedCount: 0, audioBytes: 0 };
  const event = input => ({ sequence: 10, epoch: 1, fence: 1, time: { host: 600, elapsed: 600, provider: 1500 }, ...input });
  const current = api.initialVoiceState({ sessionId: 'session', conversationId: 'conversation', principal: 'principal', scope: 'scope', authorityRepo: 'host', ownerInstance: 'owner' }, 1, 0);
  return { reduce: reduceRealtime, state, event, current, snapshot: freshRealtimeSnapshot(1, 'instance') };
}

test('context continuation uses commit time rather than rewinding the provider clock', async () => {
  const { reduce, state, event, current } = await reducerFixture(); const scope = Object.freeze({});
  const context = event({ kind: 'ContextRequested', requestId: 'context', object: scope, requestRef: 'grant', context: 'result', time: { host: 100, elapsed: 100, provider: 1000 } });
  state.providerTime = { elapsed: 100, utc: 1000 }; state.pending = { effectId: 'context', safetyGeneration: 0, event: context };
  state.capabilities = [{ object: scope, expiresAt: 2000 }];
  const result = reduce(state, event({ kind: 'JournalCommitted', effectId: 'context', requestId: 'context', safetyGeneration: 0, current, value: true }));
  assert.equal(result.state.providerTime.elapsed, 600); assert.equal(result.state.providerTime.utc, 1500);
  const next = reduce(result.state, event({ kind: 'ClockSampled' })); assert.equal(next.state.providerTime.utc, 1500);
});

test('clear confirmation and release survive a safety generation advance', async () => {
  const { reduce, state, event, current, snapshot } = await reducerFixture(); const plan = { interruptionId: 'stop', providerEpoch: 1, retirementIds: [], targets: [] };
  state.phase = { kind: 'interrupting', interruption: { id: 'stop', plan: { kind: 'pending' }, response: null, preparation: null, truncates: [], finishRequested: false } };
  state.safetyGeneration = 1; state.pending = { effectId: 'tx', safetyGeneration: 0 };
  state.engine.transaction = event({ kind: 'AdapterRequested', requestId: 'clear', action: { kind: 'clear', input: { id: 'stop' } } });
  state.engine.requests = { clear: { count: 1, bytes: 0, value: null, error: null, tolerant: false, timerToken: null } };
  const result = reduce(state, event({ kind: 'JournalCommitted', effectId: 'tx', requestId: 'clear', safetyGeneration: 0, current, value: { snapshot: { ...snapshot, phase: 'interrupting', interruptPlan: plan }, work: [], value: plan } }));
  assert.equal(result.state.phase.interruption.plan.kind, 'confirmed');
  const finishing = result.state; finishing.pending = { effectId: 'finish', safetyGeneration: 1 };
  finishing.engine.transaction = event({ kind: 'AdapterRequested', requestId: 'finish', action: { kind: 'finish', input: { id: 'stop' } } });
  const released = reduce(finishing, event({ kind: 'JournalCommitted', effectId: 'finish', requestId: 'finish', safetyGeneration: 1, current, value: { snapshot, work: [], value: null } }));
  assert.equal(released.state.phase.kind, 'idle');
});

test('a committed passive snapshot cannot erase physical create invocation evidence', async () => {
  const { reduce, state, event, current, snapshot } = await reducerFixture(); const response = { ref: 'input', origin: 'input' };
  state.phase = { kind: 'creating', response, effectId: 'create', admission: 'admitted', deadline: 3000 };
  state.pending = { effectId: 'passive', safetyGeneration: 0 };
  state.engine.transaction = event({ kind: 'AdapterRequested', requestId: 'passive', action: { kind: 'provider', input: { frame: { type: 'input_audio_buffer.speech_stopped' } } } });
  const result = reduce(state, event({ kind: 'JournalCommitted', effectId: 'passive', requestId: 'passive', safetyGeneration: 0, current, value: { snapshot: { ...snapshot, phase: 'creating', response: { response, invoked: false, responseId: null, terminal: null } }, work: [], value: null } }));
  assert.equal(result.state.phase.admission, 'admitted'); assert.equal(result.state.phase.deadline, 3000);
  const clear = reduce(result.state, event({ kind: 'AdapterRequested', requestId: 'clear', action: { kind: 'clear', input: { id: 'stop' } } }));
  assert.equal(clear.effects.find(e => e.kind === 'Persist').event.action.input.observedInvocation, true);
});

test('admission refusal removes the speculative local clear barrier', async () => {
  const f = makeRealtimeFixture(); await f.r.connection.attach();
  await f.store.journal.transact(1, state => {
    for (let i = 0; i < 256; i++) state.operations[`interrupt:old${i}`] = { id: `interrupt:old${i}`, payload: '{}', status: 'accepted', effect: 'complete', delivery: 'delivered', result: null };
    return { state, events: [], value: null };
  });
  await assert.rejects(f.r.connection.clear('stop'), /budget/); await f.r.connection.attach(); await f.r.connection.close();
});

test('matching terminal resolves provider expiry without unrelated active frames reopening admission', async () => {
  const s = new RealtimeScheduler(1); const f = makeRealtimeFixture({ clock: s.clock }); await f.commit('a'); await f.created('a'); await f.r.connection.cancel();
  s.advance(2100); await s.releaseAll(); await f.created('a');
  assert.equal((await f.store.journal.read()).providerState.reconciliation.kind, 'required');
  await f.done('r', 'cancelled'); await f.commit('b'); assert.equal(f.sent.filter(x => x.type === 'response.create').length, 2); await f.r.connection.close();
});

test('refused preparation cannot become a successful scope-free callback', async () => {
  const { reduce, state, event } = await reducerFixture();
  state.engine.preparing = [{ requestId: 'input', ref: 'a', generation: 0, launched: false }];
  const result = reduce(state, event({ kind: 'PreparationFinished', requestId: 'input', scope: null, success: true }));
  assert.equal(result.effects.find(e => e.kind === 'RunWork').work.action.input.success, false);
});
