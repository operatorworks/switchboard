import './fixtures/source-loader.mjs';
import './fixtures/offline.mjs';
import assert from 'node:assert/strict';
import { regressionTest } from './fixtures/realtime-regression-register.mjs';
const test = regressionTest(import.meta.url);
const { makeRealtimeFixture } = await import('./fixtures/realtime.mjs');
import { addPlayback } from './fixtures/tool.mjs';
const api = await import('@operatorworks/switchboard/voice');
const rt = await import('@operatorworks/switchboard/voice/openai-realtime');
const flush = () => new Promise(resolve => setImmediate(resolve));
function gate() { let release; const promise = new Promise(resolve => { release = resolve; }); return { promise, release }; }
function scheduler() {
  const timers = new Set();
  return { timers, schedule: (_ms, cb) => { timers.add(cb); return () => timers.delete(cb); }, fire: () => { for (const cb of [...timers]) cb(); } };
}
const creates = f => f.sent.filter(e => e.type === 'response.create');
const grant = (ref = 'grant', epoch = 1) => ({ requestRef: ref, turn: 'input', responseRef: `response:${epoch}:input`, epoch, targets: ['agent'] });
const bridgeFor = f => api.createVoiceToolBridge({ journal: f.store.journal, fence: 1, authorize: () => true, wait: p => p,
  execute: async () => ({ status: 'completed', effect: 'complete', result: null }) });
async function active(extra = {}) { const f = makeRealtimeFixture(extra); await f.commit('input'); await f.created('input'); return f; }
const truncated = (item = 'item', ms = 0) => ({ type: 'conversation.item.truncated', item_id: item, content_index: 0, audio_end_ms: ms });

test('finish preserves one pending preparation and parks scoped context behind clear', async () => {
  const entered = gate(); const proceed = gate(); let calls = 0; let bridge; let f; let contextDone = false;
  f = makeRealtimeFixture({ prepareResponse: async (_turn, _ref, scope) => {
    calls++; entered.release(); await proceed.promise;
    scope.assertActive(); await bridge.grant(grant(), scope);
    await f.r.insertGrantContext('grant', 'bounded context', scope); contextDone = true;
  } });
  bridge = bridgeFor(f);
  const pending = f.commit('input'); await entered.promise;
  await f.r.connection.clear('stop'); proceed.release(); await flush();
  assert.equal(contextDone, false); assert.equal(f.sent.length, 0);
  assert.equal((await f.store.journal.read()).operations['grant:grant'].status, 'accepted');
  await f.r.connection.finishInterrupt('stop'); await pending;
  assert.equal(contextDone, true); assert.equal(calls, 1); assert.equal(creates(f).length, 1);
  assert.equal(f.sent.filter(e => e.item?.id === 'grant-grant').length, 1);
  await f.r.connection.close();
});

test('parked context expires with effect none and does not gain an interrupt grace period', async () => {
  const timers = scheduler(); const entered = gate(); const proceed = gate(); let bridge; let f; let context;
  f = makeRealtimeFixture({ schedule: timers.schedule, prepareResponse: async (_turn, _ref, scope) => {
    entered.release(); await proceed.promise; await bridge.grant(grant(), scope);
    context = f.r.insertGrantContext('grant', 'bounded context', scope); await context;
  } });
  bridge = bridgeFor(f); const pending = f.commit('input'); const rejected = assert.rejects(pending);
  await entered.promise; f.advance(1500); await f.r.connection.clear('stop'); proceed.release(); await flush();
  assert(context); const contextRejected = assert.rejects(context);
  f.advance(501); timers.fire(); await contextRejected; await rejected; await flush();
  await f.r.connection.finishInterrupt('stop');
  const state = await f.store.journal.read();
  assert.equal(state.operations['context:1:grant'].status, 'rejected'); assert.equal(state.operations['context:1:grant'].effect, 'none');
  assert.equal(state.operations['grant:grant'].result.revoked, true); assert.equal(f.sent.length, 0);
  assert.equal(f.gaps.includes('provider-operation-unknown'), false);
  await f.r.connection.close();
});

test('wrong cutoff, duplicate receipts and superseded finish cannot release a fresh interrupt plan', async () => {
  const f = await active(); await addPlayback(f.store.journal); const first = await f.r.connection.clear('first');
  await f.r.connection.truncate('item', 0, 10);
  await f.store.journal.transact(1, state => { state.generations.next = { ...state.generations.g, id: 'next', providerItem: 'next-item' }; return { state, events: [], value: null }; });
  const second = await f.r.connection.clear('second'); assert.deepEqual(second.retirementIds, ['g', 'next']);
  assert.deepEqual(await f.r.connection.clear('first'), first);
  await assert.rejects(f.r.connection.finishInterrupt('first'), /superseded/); await f.done('r', 'cancelled');
  await f.r.connection.truncate('item', 0, 10); await assert.rejects(f.r.connection.truncate('item', 0, 11), /changed/);
  let released = false; const finish = f.r.connection.finishInterrupt('second').then(() => { released = true; });
  await f.r.receive(truncated('item', 11)); await flush(); assert.equal(released, false);
  await f.r.receive(truncated('item', 10)); await f.r.receive(truncated('item', 10)); await flush(); assert.equal(released, false);
  await f.r.connection.truncate('next-item', 0, 0); await f.r.receive(truncated('next-item')); await finish;
  assert.equal(f.sent.filter(e => e.type === 'conversation.item.truncate').length, 2);
  await f.store.journal.transact(1, state => { state.generations.later = { ...state.generations.g, id: 'later', retiredAt: null }; return { state, events: [], value: null }; });
  const count = f.sent.length; await f.r.connection.clear('second'); await f.r.connection.finishInterrupt('second');
  assert.equal((await f.store.journal.read()).generations.later.retiredAt, null); assert.equal(f.sent.length, count);
  await f.r.connection.close();
});

test('late exact evidence releases timed-out finish without replaying its host control', async () => {
  const timers = scheduler(); const f = await active({ schedule: timers.schedule }); await addPlayback(f.store.journal);
  await f.r.connection.clear('stop'); await f.r.connection.truncate('item', 0, 0); await f.done('r', 'cancelled');
  const finish = f.r.connection.finishInterrupt('stop'); const rejected = assert.rejects(finish); await flush(); timers.fire(); await rejected;
  assert((await f.store.journal.read()).providerState.interruptPlan);
  await f.r.receive(truncated());
  const state = await f.store.journal.read(); assert.equal(state.providerState.interruptPlan, null); assert.notEqual(state.generations.g.retiredAt, null);
  await f.commit('next'); assert.equal(creates(f).length, 2);
  assert(f.gaps.includes('response-create-unknown')); await f.r.connection.close();
});

test('sideband done and stopped cannot substitute for the captured clear receipt', async () => {
  const f = await active({ mode: 'sideband' });
  await f.r.receive({ type: 'output_audio_buffer.started', response_id: 'r' }); await f.done();
  await f.r.connection.clear('first'); await f.r.connection.clear('second');
  assert.equal(f.sent.filter(e => e.type === 'output_audio_buffer.clear').length, 1);
  let released = false; const finish = f.r.connection.finishInterrupt('second').then(() => { released = true; });
  await f.r.receive({ type: 'output_audio_buffer.cleared', response_id: 'other' });
  await f.r.receive({ type: 'output_audio_buffer.stopped', response_id: 'r' }); await flush(); assert.equal(released, false);
  await f.r.receive({ type: 'output_audio_buffer.cleared', response_id: 'r' }); await finish;
  await f.commit('next'); await f.created('next', 'next-response'); await f.r.connection.clear('third');
  const pending = f.r.connection.finishInterrupt('third'); const rejected = assert.rejects(pending); await flush();
  await f.r.receive({ type: 'output_audio_buffer.cleared', response_id: 'r' });
  assert((await f.store.journal.read()).providerState.interruptPlan);
  await f.r.connection.close(); await rejected;
});

test('sideband positively drained buffer before clear needs no new cleared receipt', async () => {
  const f = await active({ mode: 'sideband' }); await f.r.receive({ type: 'output_audio_buffer.stopped', response_id: 'r' }); await f.done();
  await f.r.connection.clear('stop'); await f.r.connection.finishInterrupt('stop');
  assert.equal(f.sent.filter(e => e.type === 'output_audio_buffer.clear').length, 0); await f.r.connection.close();
});

test('only nested exact client error correlation changes an outstanding create to unknown', async () => {
  const f = makeRealtimeFixture(); await f.commit('input'); const create = creates(f)[0]; assert(create.event_id);
  await f.r.receive({ type: 'error', event_id: create.event_id, error: { code: 'invalid_request_error', event_id: 'wrong-client' } });
  assert.equal((await f.store.journal.read()).providerState.reconciliation.kind, 'clear');
  await f.r.receive({ type: 'error', error: { code: 'invalid_request_error', event_id: create.event_id, message: 'private fixture details' } });
  const state = await f.store.journal.read(); assert.equal(state.operations['response:1:input'].status, 'outcome-unknown');
  assert.equal(state.providerState.reconciliation.kind, 'required'); assert(f.gaps.includes('provider-operation-unknown'));
  await f.r.reconcileResponse({ ref: 'input', outcome: 'not-created' }); await f.commit('next'); assert.equal(creates(f).length, 2);
  await f.r.connection.close();
});

test('uncorrelated errors and cancel rejection after known terminal preserve active next response', async () => {
  const f = await active(); await f.r.connection.clear('stop'); const cancel = f.sent.find(e => e.type === 'response.cancel');
  await f.done('r', 'cancelled'); await f.r.connection.finishInterrupt('stop'); await f.commit('next'); await f.created('next', 'next-response');
  await f.r.receive({ type: 'error', error: { code: 'invalid_request_error', event_id: cancel.event_id } });
  await f.r.receive({ type: 'error', error: { code: 'invalid_request_error' } });
  assert.equal((await f.store.journal.read()).providerState.phase, 'active'); await f.r.connection.close();
});

for (const stage of ['preparing', 'creating']) test(`restart ${stage} immediately reconciles without callback or create replay`, async () => {
  const held = gate(); const entered = gate(); let calls = 0;
  const f = makeRealtimeFixture({ ...(stage === 'preparing' ? { prepareResponse: async () => { entered.release(); await held.promise; } } : {}) });
  const pending = f.commit('input'); const observed = pending.catch(() => {});
  if (stage === 'preparing') await entered.promise; else await pending;
  const recovered = makeRealtimeFixture({ journal: f.store.journal, prepareResponse: async () => { calls++; } });
  await assert.rejects(recovered.r.connection.attach(), /reconciliation/);
  assert.equal(calls, 0); assert.equal(creates(recovered).length, 0);
  assert.deepEqual(recovered.gaps, ['response-create-unknown']);
  assert.equal((await f.store.journal.read()).operations['response:1:input'].status, 'outcome-unknown');
  await recovered.r.reconcileResponse({ ref: 'input', outcome: 'not-created' }); await recovered.commit('next');
  assert.equal(calls, 1); assert.equal(creates(recovered).length, 1);
  await f.r.connection.close(); held.release(); await observed; await recovered.r.connection.close();
});

test('replacement requires committed epoch advancement and retains unknown effects with old close held', async () => {
  const held = gate(); let closed = 0;
  const f = await active({ transport: { bufferedAmount: 0, send() {}, close() { closed++; return held.promise; } } });
  await f.commit('waiting');
  await assert.rejects(rt.replaceRealtimeEpoch(f.store.journal, 1, { epoch: 2, oldConversationRetired: true }), /Stale/);
  await f.store.journal.transact(1, state => { state.providerEpoch = 2; return { state, events: [], value: null }; });
  await rt.replaceRealtimeEpoch(f.store.journal, 1, { epoch: 2, oldConversationRetired: true });
  await f.r.connection.close(); assert.equal(closed, 1);
  const state = await f.store.journal.read(); assert.equal(state.providerState.epoch, 2); assert.equal(state.providerState.waiting.ref, 'waiting');
  assert.equal(state.operations['epoch-retired:1'].effect, 'complete');
  held.release(); await f.r.connection.close(); assert.equal(closed, 1);
});

test('uninvoked create retirement keeps its receipt and refuses the delayed old writer after a fresh attempt', async () => {
  const held = gate(); const entered = gate(); let calls = 0;
  const f = makeRealtimeFixture({ prepareResponse: async () => { calls++; } });
  const original = f.store.journal.withFence; let first = true;
  f.store.journal.withFence = async (...args) => { if (first) { first = false; entered.release(); await held.promise; } return original(...args); };
  const pending = f.commit('input'); await entered.promise;
  const old = (await f.store.journal.read()).operations['response:1:input'].result.createId;
  await f.r.connection.clear('stop'); await f.r.connection.finishInterrupt('stop');
  held.release(); await pending; await flush();
  const state = await f.store.journal.read(); const fresh = state.operations['response:1:input'].result.createId;
  assert.notEqual(fresh, old); assert.equal(state.operations[old].status, 'rejected'); assert.equal(state.operations[old].effect, 'none');
  assert.equal(state.operations[fresh].status, 'intent'); assert.equal(state.providerState.reconciliation.kind, 'clear');
  assert.equal(calls, 1); assert.equal(creates(f).length, 1);
  assert.notEqual(creates(f)[0].event_id, undefined);
  await f.created('input'); await f.r.connection.close();
});

test('successful suspended preparation retains a second accepted waiting input', async () => {
  const held = gate(); const entered = gate(); const calls = [];
  const f = makeRealtimeFixture({ prepareResponse: async id => { calls.push(id); if (id === 'input') { entered.release(); await held.promise; } } });
  const pending = f.commit('input'); await entered.promise; await f.commit('second');
  await f.r.connection.clear('stop'); held.release(); await pending; await f.r.connection.finishInterrupt('stop');
  await f.created('input'); await f.done();
  assert.deepEqual(calls, ['input', 'second']); assert.deepEqual(creates(f).map(e => e.response.metadata.input_ref), ['input', 'second']);
  await f.r.connection.close();
});

for (const boundary of ['prepare', 'writer', 'commit']) test(`committed epoch invalidation fences held ${boundary} through another wrapper`, async () => {
  const held = gate(); const entered = gate(); let scope; let bridge;
  const f = makeRealtimeFixture({ ...(boundary !== 'writer' ? { prepareResponse: async (_turn, _ref, live) => {
    scope = live; if (boundary === 'prepare') { entered.release(); await held.promise; scope.assertActive(); }
    else await bridge.grant(grant(), scope);
  } } : {}) });
  bridge = bridgeFor(f); const method = boundary === 'writer' ? 'withFence' : 'transactGuarded'; const original = f.store.journal[method]; let holdNext = boundary === 'writer';
  if (boundary === 'commit') {
    f.store.journal[method] = async (...args) => {
      if (scope && !holdNext) { holdNext = true; entered.release(); await held.promise; }
      return original(...args);
    };
  } else if (boundary === 'writer') {
    f.store.journal[method] = async (...args) => { if (holdNext) { holdNext = false; entered.release(); await held.promise; } return original(...args); };
  }
  const pending = f.commit('input'); const rejected = assert.rejects(pending); await entered.promise;
  const other = { ...f.store.journal };
  await other.transact(1, state => { state.providerEpoch = 2; return { state, events: [], value: null }; });
  await rt.replaceRealtimeEpoch(other, 1, { epoch: 2, oldConversationRetired: true });
  held.release(); await rejected; await flush();
  const state = await f.store.journal.read(); assert.equal(state.providerState.epoch, 2); assert.equal(state.operations['grant:grant'], undefined); assert.equal(creates(f).length, 0);
  await f.r.connection.close(); await f.r.connection.close();
});

test('a revoked same-epoch grant still blocks a new delegation until authoritative retirement', async () => {
  const entered = gate(); const held = gate(); let bridge;
  const f = makeRealtimeFixture({ prepareResponse: async (_turn, _ref, scope) => { await bridge.grant(grant(), scope); entered.release(); await held.promise; } });
  bridge = bridgeFor(f); const pending = f.commit('input'); await entered.promise;
  await f.store.journal.transact(1, state => { state.operations['grant:grant'].result.revoked = true; return { state, events: [], value: null }; });
  await assert.rejects(bridge.grant(grant('second')), /limit|preparation/);
  await f.r.connection.clear('stop'); held.release(); await pending;
  await f.store.journal.transact(1, state => { state.providerEpoch = 2; return { state, events: [], value: null }; });
  await rt.replaceRealtimeEpoch(f.store.journal, 1, { epoch: 2, oldConversationRetired: true });
  await bridge.grant(grant('fresh', 2)); assert.equal((await f.store.journal.read()).operations['grant:fresh'].status, 'accepted'); await f.r.connection.close();
});

for (const recovery of ['transport-lost', 'blocked-resume']) test(`real session ${recovery} replaces the epoch at the same fence with old close held and failing`, async () => {
  const kit = await import('@operatorworks/switchboard/testkit');
  const { makeSessionFixture } = await import('./fixtures/session.mjs');
  const fixture = makeSessionFixture(api, kit); const descriptor = (await fixture.store.journal.read()).descriptor;
  const held = gate(); let adapter; let old; const sends = []; let connects = 0;
  const clock = { now: () => 1000, utc: () => 1000 };
  const session = api.createVoiceSession({ journal: fixture.store.journal, fence: 1, descriptor, clock, captureRate: 24000, aecQualified: true, stopRenderer() {},
    budgets: { currency: 1, usage: 1000, journalBytes: 1000000, retentionMs: 60000, captureMs: 500, clientAudioMs: 2000, hostAudioMs: 30000, textBytes: 100000 },
    reconcile: async state => {
      if (state.providerState && state.providerState.epoch < state.providerEpoch) await rt.replaceRealtimeEpoch(fixture.store.journal, 1, { epoch: state.providerEpoch, oldConversationRetired: true });
      return true;
    },
    strategy: { kind: 'speech-to-speech', model: 'gpt-realtime-2.1', voice: 'marin', connect: async context => {
      connects++;
      adapter = rt.createRealtimeConnection({ journal: fixture.store.journal, fence: context.fence, epoch: context.providerEpoch, hostClock: context.hostClock, clock,
        transport: { bufferedAmount: 0, send(raw) { sends.push({ epoch: context.providerEpoch, frame: JSON.parse(raw) }); }, close() {} },
        settings: { model: 'gpt-realtime-2.1', voice: 'marin', maxOutputTokens: 256 }, mode: 'relay', maxAudioBytes: 24000,
        admitInput: async () => 'accepted', onAudio() { assert.fail('invalidated media'); }, onCaption() {}, onGap() {}, onTool: async () => {}, stopRenderer() {} });
      if (connects === 1) { old = adapter; return { ...adapter.connection, close: async () => { await held.promise; throw new Error('synthetic close failure'); } }; }
      return adapter.connection;
    } } });
  await session.open(); await old.receive({ type: 'input_audio_buffer.committed', item_id: 'input' });
  await old.receive({ type: 'response.created', response: { id: 'r', metadata: { input_ref: 'input' } } });
  if (recovery === 'transport-lost') await session.transportLost(1);
  else {
    fixture.store.failNext('before-commit'); const current = await fixture.store.journal.read();
    await assert.rejects(session.command({ kind: 'mute', muted: true, operationId: 'mute', fence: 1, version: current.controlVersion }));
  }
  await session.resume('manual');
  const current = await fixture.store.journal.read(); assert.equal(current.providerEpoch, 2); assert.equal(current.providerState.epoch, 2); assert.equal(current.connection, 'ready'); assert.equal(connects, 2);
  const count = sends.filter(s => s.epoch === 1).length;
  await assert.rejects(old.receive({ type: 'response.output_audio.delta', response_id: 'r', item_id: 'item', content_index: 0, delta: 'AAA=' }));
  assert.equal(sends.filter(s => s.epoch === 1).length, count);
  held.release(); await old.connection.close(); await session.close();
});

test('higher fence takeover advances epoch before replacement and refuses lost-owner work', async () => {
  const held = gate(); const entered = gate();
  const f = makeRealtimeFixture({ prepareResponse: async () => { entered.release(); await held.promise; } });
  const pending = f.commit('input'); const observed = pending.catch(() => {}); await entered.promise;
  const fence = await f.store.acquire(); assert.equal(fence, 2);
  await assert.rejects(rt.replaceRealtimeEpoch(f.store.journal, fence, { epoch: 2, oldConversationRetired: true }), /Stale/);
  await f.store.journal.transact(fence, state => { state.providerEpoch = 2; return { state, events: [], value: null }; });
  await rt.replaceRealtimeEpoch(f.store.journal, fence, { epoch: 2, oldConversationRetired: true });
  held.release(); await observed; assert.equal(creates(f).length, 0); assert.equal((await f.store.journal.read()).providerState.epoch, 2);
  await f.r.connection.close();
});

test('restart of completed preparation parked by clear requires reconciliation and new-epoch preparation', async () => {
  const held = gate(); const entered = gate(); let bridge; let prepared = 0;
  const f = makeRealtimeFixture({ prepareResponse: async (_turn, _ref, scope) => { await bridge.grant(grant(), scope); entered.release(); await held.promise; } });
  bridge = bridgeFor(f); const pending = f.commit('input'); await entered.promise;
  await f.r.connection.clear('stop'); held.release(); await pending;
  const recovered = makeRealtimeFixture({ journal: f.store.journal, prepareResponse: async () => { assert.fail('restart cannot resume preparation'); } });
  await assert.rejects(recovered.r.connection.attach()); assert.deepEqual(recovered.gaps, ['response-create-unknown']); assert.equal(creates(recovered).length, 0);
  await f.store.journal.transact(1, state => { state.providerEpoch = 2; return { state, events: [], value: null }; });
  await rt.replaceRealtimeEpoch(f.store.journal, 1, { epoch: 2, oldConversationRetired: true });
  const next = makeRealtimeFixture({ journal: f.store.journal, epoch: 2, prepareResponse: async (_turn, _ref, scope) => { prepared++; await bridge.grant(grant('fresh', 2), scope); } });
  await next.r.connection.attach(); await next.r.tick();
  assert.equal(prepared, 1); assert.equal(creates(next).length, 1); assert.equal((await f.store.journal.read()).operations['grant:grant'].result.revoked, true);
  await f.r.connection.close(); await recovered.r.connection.close(); await next.r.connection.close();
});

test('terminal tool permit rejects changed completed arguments before any native callback', async () => {
  let called = 0; const f = await active({ onTool: async () => { called++; } });
  const item = { type: 'function_call', call_id: 'call', name: 'run_agent', arguments: '{}', status: 'completed' };
  await f.r.receive({ type: 'response.output_item.done', response_id: 'r', item });
  await f.done('r', 'completed', [{ ...item, arguments: '{"changed":true}' }]);
  const state = await f.store.journal.read(); assert.equal(state.operations['response:1:input'].result.status, 'completed');
  assert.equal(state.operations['eligibility:1:call'].result.eligibility, 'unknown'); assert.equal(called, 0);
  assert.equal(state.operations['call:1:call'].result.disposition, 'no-execution'); await f.r.connection.close();
});

test('clear and finish reentered from send retain synchronous create invocation before its journal notification', async () => {
  let f; let clear; let finish; let finished = false; let creates = 0;
  f = makeRealtimeFixture({ transport: { bufferedAmount: 0, close() {}, send(raw) {
    if (JSON.parse(raw).type !== 'response.create') return;
    creates++; clear = f.r.connection.clear('stop'); finish = f.r.connection.finishInterrupt('stop').then(() => { finished = true; });
  } } });
  await f.commit('input'); await clear; await flush();
  assert.equal(finished, false); assert.equal((await f.store.journal.read()).providerState.response.invoked, true);
  await f.created('input'); await f.done('r', 'cancelled'); await finish;
  assert.equal(creates, 1); assert.equal((await f.store.journal.read()).providerState.interruptPlan, null);
  await f.r.connection.close();
});
