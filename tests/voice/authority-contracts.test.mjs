import './fixtures/source-loader.mjs';
import './fixtures/offline.mjs';
import assert from 'node:assert/strict';
import { regressionTest } from './fixtures/realtime-regression-register.mjs';
const test = regressionTest(import.meta.url);
import { completeTool } from './fixtures/tool.mjs';
const { makeRealtimeFixture } = await import('./fixtures/realtime.mjs');
const { createVoiceToolBridge, VoiceAdmissionError } = await import('@operatorworks/switchboard/voice');
const { createRealtimeConnection } = await import('@operatorworks/switchboard/voice/openai-realtime');
const args = { requestRef: 'grant', agentId: 'agent', request: 'work' };
const call = { epoch: 1, responseId: 'response', callId: 'call', name: 'run_agent', status: 'completed', arguments: JSON.stringify(args) };
const grant = { requestRef: 'grant', turn: 'input', responseRef: 'response:1:input', epoch: 1, targets: ['agent'] };
function bridgeFor(journal, execute = async () => ({ status: 'completed', effect: 'complete', result: 'done' }), fence = 1) {
  return createVoiceToolBridge({ journal, fence, authorize: id => id === 'agent', execute, wait: work => work });
}
function clone(object) { return Object.freeze(Object.defineProperties({}, Object.getOwnPropertyDescriptors(object))); }
async function ready(f, bridge) { await f.commit('input'); await bridge.grant(grant); await f.created('input', 'response'); }
function hold() { let release; const promise = new Promise(resolve => { release = resolve; }); return { promise, release }; }

test('scoped grant rejects missing, cloned and cross-journal authority before a transaction', async () => {
  let bridge; let scopeSeen; let transactions = 0;
  const f = makeRealtimeFixture({ prepareResponse: async (_turn, _ref, scope) => {
    scopeSeen = scope;
    const original = f.store.journal.transactGuarded;
    f.store.journal.transactGuarded = (...values) => { transactions++; return original(...values); };
    const forged = { responseRef: scope.responseRef, attemptId: scope.attemptId, assertActive() {} };
    await assert.rejects(bridge.grant(grant, forged), /Missing live/);
    await assert.rejects(bridge.grant(grant, clone(scope)), VoiceAdmissionError);
    const other = bridgeFor({ ...f.store.journal });
    await assert.rejects(other.grant(grant, scope), /binding mismatch/);
    await assert.rejects(bridgeFor(f.store.journal, undefined, 2).grant(grant, scope), /binding mismatch/);
    assert.equal(transactions, 0);
    await bridge.grant(grant, scope); assert.equal(transactions, 1);
  } });
  bridge = bridgeFor(f.store.journal); await f.commit('input');
  assert.match(scopeSeen.attemptId, /^attempt:/);
  assert.throws(() => scopeSeen.assertActive(), VoiceAdmissionError);
  assert.equal((await f.store.journal.read()).operations['grant:grant'].status, 'accepted');
});

for (const point of ['before-reduction', 'after-reduction']) test(`guarded scope rejects elapsed expiry ${point} without timer delivery or state/envelopes`, async () => {
  let elapsed = 0; let bridge; let refused;
  const f = makeRealtimeFixture({ clock: { now: () => elapsed, utc: () => 1000 }, prepareResponse: async (_turn, _ref, scope) => {
    const original = f.store.journal.transactGuarded;
    f.store.journal.transactGuarded = (fence, reduce, admit) => {
      if (point === 'before-reduction') elapsed = 2000;
      return original(fence, current => { const candidate = reduce(current); elapsed = 2000; return candidate; }, admit);
    };
    await assert.rejects(bridge.grant(grant, scope), error => { refused = error; return error instanceof VoiceAdmissionError; });
  } });
  bridge = bridgeFor(f.store.journal); await assert.rejects(f.commit('input'));
  assert(refused); const current = await f.store.journal.read();
  assert.equal(current.operations['grant:grant'], undefined);
  assert.equal((await f.store.journal.replay(0, 100)).envelopes.some(e => e.event.value?.publicPayload?.requestRef === 'grant'), false);
  assert.equal(f.sent.length, 0);
  // A known admission refusal leaves the store usable.
  await f.store.journal.transact(1, state => ({ state, events: [], value: null }));
});

test('terminal tool callback requires exact live capability and strips it before JSON copying', async () => {
  let bridge; let executions = 0; let result; let saved;
  const f = makeRealtimeFixture({ onTool: async input => {
    saved = input;
    assert.equal((await f.store.journal.read()).operations['response:1:input'].result.status, 'completed');
    const without = { ...input }; delete without.eligibility;
    await assert.rejects(bridge.invoke(without), /Missing live/);
    await assert.rejects(bridge.invoke({ ...input, eligibility: {} }), /Missing live/);
    await assert.rejects(bridge.invoke({ ...input, eligibility: clone(input.eligibility) }), VoiceAdmissionError);
    await assert.rejects(bridgeFor({ ...f.store.journal }).invoke(input), /binding mismatch/);
    await assert.rejects(bridge.invoke({ ...input, callId: 'other' }), /Changed tool/);
    result = await bridge.invoke(input);
    await assert.rejects(bridge.invoke(input), VoiceAdmissionError);
  } });
  bridge = bridgeFor(f.store.journal, async () => { executions++; return { status: 'completed', effect: 'complete', result: 'done' }; });
  await ready(f, bridge); await completeTool(f.r, call);
  assert.equal(executions, 1); assert.equal(result.effect, 'complete');
  const serialized = await f.store.export(); assert(!serialized.includes('eligibility":{')); assert(!serialized.includes('binding'));
  await assert.rejects(bridge.invoke(saved), VoiceAdmissionError);
  // Inspection remains authorized by the consumed grant even after the provider epoch changes.
  await f.store.journal.transact(1, state => { state.providerEpoch = 2; return { state, events: [], value: null }; });
  const inspected = await bridge.invoke({ ...call, callId: 'inspection', arguments: JSON.stringify({ ...args, operationRef: result.id }) });
  assert.equal(inspected.id, result.id); assert.equal(executions, 1);
});

test('late callback loses no-execution even before its timer notification is delivered', async () => {
  let bridge; let executions = 0; let rejected = false; let f;
  f = makeRealtimeFixture({ onTool: async input => {
    f.advance(2000);
    await assert.rejects(bridge.invoke(input), VoiceAdmissionError); rejected = true;
    throw new Error('expired callback');
  } });
  bridge = bridgeFor(f.store.journal, async () => { executions++; return { status: 'completed', effect: 'complete', result: null }; });
  await ready(f, bridge); await completeTool(f.r, call);
  assert(rejected); assert.equal(executions, 0);
  assert.equal((await f.store.journal.read()).operations['call:1:call'].result.disposition, 'no-execution');
});

test('a new adapter incarnation invalidates a live tool at guarded commit before native work', async () => {
  let bridge; let executions = 0; let rejected = false;
  const f = makeRealtimeFixture({ onTool: async input => {
    const replacement = createRealtimeConnection({ hostClock: { now: () => 0 }, clock: { now: () => 0, utc: () => 0 },
      journal: f.store.journal, fence: 1, epoch: 1, transport: { bufferedAmount: 0, send() {}, close() {} },
      settings: { model: 'gpt-realtime-2.1', voice: 'marin', maxOutputTokens: 256 }, mode: 'relay', maxAudioBytes: 1440000,
      admitInput: async () => 'accepted', onAudio() {}, onCaption() {}, onGap() {}, onTool: async () => {}, stopRenderer() {} });
    await replacement.connection.attach();
    await assert.rejects(bridge.invoke(input), VoiceAdmissionError); rejected = true;
  } });
  bridge = bridgeFor(f.store.journal, async () => { executions++; return { status: 'completed', effect: 'complete', result: null }; });
  await ready(f, bridge); await completeTool(f.r, call);
  assert(rejected); assert.equal(executions, 0); assert.equal((await f.store.journal.read()).operations['task:grant'], undefined);
});

test('tool writer releases journal ownership before waiting for native completion', async () => {
  const entered = hold(); const held = hold(); let bridge; let result;
  const f = makeRealtimeFixture({ onTool: async input => { result = await bridge.invoke(input); } });
  bridge = bridgeFor(f.store.journal, async () => { entered.release(); await held.promise; return { status: 'completed', effect: 'complete', result: null }; });
  await ready(f, bridge); const done = completeTool(f.r, call); await entered.promise;
  await f.store.journal.transact(1, state => { state.controlVersion++; return { state, events: [], value: null }; });
  held.release(); await done; assert.equal(result.effect, 'complete');
});

test('elapsed expiry at native writer entry records known no-effect without executing', async () => {
  let bridge; let executed = 0; let result;
  const f = makeRealtimeFixture({ onTool: async input => {
    const original = f.store.journal.withFence;
    f.store.journal.withFence = (fence, write) => original(fence, current => { f.advance(2000); return write(current); });
    result = await bridge.invoke(input);
  } });
  bridge = bridgeFor(f.store.journal, async () => { executed++; return { status: 'completed', effect: 'complete', result: null }; });
  await ready(f, bridge); await completeTool(f.r, call);
  assert.equal(executed, 0); assert.equal(result.status, 'rejected'); assert.equal(result.effect, 'none');
  assert.deepEqual((await f.store.journal.read()).pendingTasks, []);
});

test('native callback admission-shaped failures remain unknown after physical entry', async () => {
  let bridge; let result; let executed = 0;
  const f = makeRealtimeFixture({ onTool: async input => { result = await bridge.invoke(input); } });
  bridge = bridgeFor(f.store.journal, async () => { executed++; throw new VoiceAdmissionError('native outcome ambiguous'); });
  await ready(f, bridge); await completeTool(f.r, call);
  assert.equal(executed, 1); assert.equal(result.status, 'outcome-unknown'); assert.equal(result.effect, 'unknown');
});

test('native rethrow of an earlier capability refusal cannot claim no-effect after invocation', async () => {
  let bridge; let result; let earlierRefusal; let executed = 0;
  const f = makeRealtimeFixture({ onTool: async input => {
    try { await bridge.invoke({ ...input, eligibility: clone(input.eligibility) }); } catch (error) { earlierRefusal = error; }
    assert(earlierRefusal instanceof VoiceAdmissionError);
    result = await bridge.invoke(input);
  } });
  bridge = bridgeFor(f.store.journal, async () => { executed++; throw earlierRefusal; });
  await ready(f, bridge); await completeTool(f.r, call);
  assert.equal(executed, 1); assert.equal(result.status, 'outcome-unknown'); assert.equal(result.effect, 'unknown');
});

test('typed scoped submissions launch after the stack and release the ordered slot after refusal', async () => {
  let bridge; let scopeSeen; let reductionCalls = 0; let firstEntered;
  const entered = new Promise(resolve => { firstEntered = resolve; }); const held = hold();
  const f = makeRealtimeFixture({ prepareResponse: async (_turn, _ref, scope) => {
    scopeSeen = scope;
    const original = f.store.journal.transactGuarded;
    let first = true;
    f.store.journal.transactGuarded = async (...input) => {
      reductionCalls++;
      if (first) { first = false; firstEntered(); await held.promise; throw new VoiceAdmissionError('known refusal'); }
      return original(...input);
    };
    const refused = bridge.grant({ ...grant, requestRef: 'refused' }, scope);
    const accepted = bridge.grant(grant, scope);
    assert.equal(reductionCalls, 0, 'a submission must not start journal work on this stack');
    await entered; assert.equal(reductionCalls, 1, 'only one ordered transaction may be outstanding');
    scope.assertActive(); // An outstanding transaction does not block synchronous decisions.
    const rejection = assert.rejects(refused, VoiceAdmissionError); held.release(); await rejection; await accepted;
    assert.equal(reductionCalls, 2);
  } });
  bridge = bridgeFor(f.store.journal); await f.commit('input');
  assert.equal((await f.store.journal.read()).operations['grant:refused'], undefined);
  assert.equal((await f.store.journal.read()).operations['grant:grant'].status, 'accepted');
  assert.throws(() => scopeSeen.assertActive(), VoiceAdmissionError); assert.deepEqual(f.gaps, []);
});

for (const failure of ['storage', 'lease-lost']) test(`scoped ${failure} failure closes positive authority and reports its distinct outcome`, async () => {
  let bridge; let closed = 0;
  const f = makeRealtimeFixture({ transport: { bufferedAmount: 0, send() { assert.fail('positive provider work after journal failure'); }, close() { closed++; } },
    prepareResponse: async (_turn, _ref, scope) => {
      if (failure === 'storage') f.store.failNext('before-commit');
      else await f.store.acquire();
      await bridge.grant(grant, scope);
    } });
  bridge = bridgeFor(f.store.journal); await assert.rejects(f.commit('input'));
  assert.equal(closed, 1); assert(f.gaps.includes(`journal-${failure}-requires-reconciliation`));
  assert.equal((await f.store.journal.read()).operations['grant:grant'], undefined);
  await assert.rejects(f.r.connection.capture(new Uint8Array(2))); assert.equal(closed, 1);
});
