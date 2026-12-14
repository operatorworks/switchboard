import './fixtures/source-loader.mjs';
import './fixtures/offline.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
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
  await f.r.connection.finishInterrupt('first'); await f.done('r', 'cancelled');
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
