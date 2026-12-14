import './fixtures/source-loader.mjs';
import './fixtures/offline.mjs';
import assert from 'node:assert/strict';
import { regressionTest } from './fixtures/realtime-regression-register.mjs';
const test = regressionTest(import.meta.url);
import { addPlayback } from './fixtures/tool.mjs';
import { makeSessionFixture } from './fixtures/session.mjs';
const api = await import('@operatorworks/switchboard/voice');
const kit = await import('@operatorworks/switchboard/testkit');
const rt = await import('@operatorworks/switchboard/voice/openai-realtime');
const { makeRealtimeFixture } = await import('./fixtures/realtime.mjs');
const entry = import.meta.resolve('@operatorworks/switchboard/voice/openai-realtime');
const { readRealtimeSnapshot, freshRealtimeSnapshot, writeRealtimeSnapshot } = await import(new URL(`./state.${entry.endsWith('.ts') ? 'ts' : 'js'}`, entry));
const flush = () => new Promise(resolve => setImmediate(resolve));
const media = { rendererId: 'sink', rendererLease: 1, mediaEpoch: 1, renderRate: 24000 };
const grant = { requestRef: 'grant', turn: 'input', responseRef: 'response:1:input', epoch: 1, targets: ['agent'] };
function bridgeFor(journal) { return api.createVoiceToolBridge({ journal, fence: 1, authorize: () => true, wait: work => work,
  execute: async () => ({ status: 'completed', effect: 'complete', result: 'done' }) }); }

test('schema 2 validates phase, epoch, membership and finite provider times without hydrating authority', () => {
  const fresh = freshRealtimeSnapshot(1, 'incarnation');
  for (const change of [{ schema: 1 }, { epoch: 2 }, { revision: -1 }, { providerDeadline: NaN }, { providerDeadline: Infinity },
    { phase: 'active' }, { phase: 'interrupting' }, { phase: 'unknown' }, { protocol: { ...fresh.protocol, deletions: { item: -1 } } }]) {
    assert.throws(() => readRealtimeSnapshot({ ...fresh, ...change }, 1));
  }
  const snapshot = { ...fresh, phase: 'preparing', response: { response: { ref: 'input', origin: 'input' }, responseId: null, invoked: false, terminal: null },
    expiresAt: 100, capabilities: [{ id: 'old' }], prepared: true, resolvers: [] };
  const decoded = readRealtimeSnapshot(snapshot, 1);
  assert.equal(decoded.phase, 'preparing');
  const durable = writeRealtimeSnapshot(decoded);
  for (const key of ['expiresAt', 'capabilities', 'prepared', 'resolvers']) assert.equal(Object.hasOwn(durable, key), false);
  assert.equal(typeof durable.epoch, 'number'); assert.equal(durable.schema, 2);
});

test('schema 1 attachment fails without transport writes or preparation and preserves unrelated receipts', async () => {
  let prepared = 0; const f = makeRealtimeFixture({ prepareResponse: async () => { prepared++; } });
  await f.store.journal.transact(1, state => {
    state.providerState = { schema: 1, epoch: 1 };
    state.operations.task = { id: 'task', payload: '{}', result: 'evidence', status: 'accepted', effect: 'complete', delivery: 'unknown' };
    return { state, events: [], value: null };
  });
  const before = await f.store.export(); await assert.rejects(f.r.connection.attach(), /retire conversation.*fresh logical session/);
  assert.equal(await f.store.export(), before); assert.equal(f.sent.length, 0); assert.equal(prepared, 0);
});

test('provider decoder owns known frames and rejects malformed fields before journal mutation', async () => {
  const event = { type: 'response.created', response: { id: 'response', metadata: { input_ref: 'input' } } };
  const decoded = rt.realtimeEvent(event); event.response.id = 'changed'; event.response.metadata.input_ref = 'changed';
  assert.equal(decoded.response.id, 'response'); assert.equal(decoded.response.metadata.input_ref, 'input');
  assert.deepEqual(rt.realtimeEvent({ type: 'future.provider.event', response: { id: 'irrelevant' } }), { type: 'unknown', providerType: 'future.provider.event' });
  const f = makeRealtimeFixture(); const before = await f.store.export();
  for (const invalid of [[], { type: 'response.created', response: { id: '' } }, { type: 'response.done', response: { id: 'response', status: 'active' } },
    { type: 'response.output_audio.delta', response_id: 'response', item_id: 'item', content_index: 0, delta: 'AA==' },
    { type: 'response.output_audio.delta', response_id: 'response', item_id: 'item', content_index: 0, delta: '**' },
    { type: 'conversation.item.truncated', item_id: 'item', content_index: -1 },
    { type: 'response.output_item.done', response_id: 'response', item: { type: 'function_call', call_id: 'call', name: 'run_agent', arguments: '{}', status: 'invalid' } }]) {
    await assert.rejects(f.r.receive(invalid)); assert.equal(await f.store.export(), before);
  }
});

test('one immutable interrupt plan deduplicates targets and requires every planned receipt', async () => {
  const f = makeRealtimeFixture(); await addPlayback(f.store.journal);
  await f.store.journal.transact(1, state => {
    state.generations.same = { ...state.generations.g, id: 'same' };
    state.generations.other = { ...state.generations.g, id: 'other', providerItem: 'other-item' };
    state.generations.drained = { ...state.generations.g, id: 'drained', offset: 48000, status: 'drained' };
    return { state, events: [], value: null };
  });
  const plan = await f.r.connection.clear('stop');
  assert(Object.isFrozen(plan)); assert(Object.isFrozen(plan.targets)); assert(Object.isFrozen(plan.targets[0].generationIds));
  assert.deepEqual(plan.targets.map(t => [t.item, t.generationIds]), [['item', ['g', 'same']], ['other-item', ['other']]]);
  assert.deepEqual(plan.retirementIds, ['g', 'same', 'other', 'drained']);
  await assert.rejects(f.r.connection.truncate('out-of-plan', 0, 0), /outside.*plan/);
  await f.r.connection.truncate('item', 0, 0);
  await assert.rejects(f.r.connection.truncate('item', 0, 1), /changed/);
  let finished = false; const finish = f.r.connection.finishInterrupt('stop').then(() => { finished = true; });
  await f.r.receive({ type: 'conversation.item.truncated', item_id: 'item', content_index: 0, audio_end_ms: 0 }); await flush(); assert.equal(finished, false);
  await f.r.connection.truncate('other-item', 0, 0);
  await f.r.receive({ type: 'conversation.item.truncated', item_id: 'other-item', content_index: 0, audio_end_ms: 0 }); await finish;
  assert.equal(f.sent.filter(e => e.type === 'conversation.item.truncate').length, 2);
  assert(Object.values((await f.store.journal.read()).generations).every(g => g.retiredAt !== null));
});

test('drained playback retires from the captured plan without a truncate', async () => {
  const f = makeRealtimeFixture(); await addPlayback(f.store.journal, { offset: 48000, status: 'drained' });
  const plan = await f.r.connection.clear('stop'); assert.deepEqual(plan.targets, []);
  await f.r.connection.finishInterrupt('stop'); assert.notEqual((await f.store.journal.read()).generations.g.retiredAt, null);
  assert.equal(f.sent.length, 0);
});

test('session uses returned target membership, latest ACK and captured retirement for void and plan providers', async () => {
  for (const returnsPlan of [false, true]) {
    const f = makeSessionFixture(api, kit); await f.session.open(); await f.session.attachMedia(media); await addPlayback(f.store.journal);
    const original = f.provider.clear;
    f.provider.clear = async id => {
      await original(id);
      await f.store.journal.transact(1, state => {
        state.generations.g.offset = 24000;
        state.generations.next = { ...state.generations.g, id: 'next', offset: 0, providerItem: 'next-item' };
        return { state, events: [], value: null };
      });
      if (returnsPlan) return Object.freeze({ interruptionId: id, providerEpoch: 1, retirementIds: ['g'], targets: [{ generationIds: ['g'], item: 'item', contentIndex: 0 }] });
    };
    if (returnsPlan) f.provider.finishInterrupt = async () => { await f.store.journal.transact(1, state => { state.generations.g.retiredAt = 1000; return { state, events: [], value: null }; }); };
    const state = await f.store.journal.read();
    const result = await f.session.command({ kind: 'interrupt-speech', operationId: 'stop', fence: 1, version: state.controlVersion });
    assert.equal(result.status, 'accepted'); assert.deepEqual(f.truncations, [['item', 0, 1000]]);
    const current = await f.store.journal.read(); assert.notEqual(current.generations.g.retiredAt, null); assert.equal(current.generations.next.retiredAt, null);
  }
});

test('offline epoch advancement invalidates grants and prepares the retained input anew', async () => {
  let preparations = 0; let bridge;
  const f = makeRealtimeFixture({ prepareResponse: async () => { preparations++; } }); await f.commit('input');
  bridge = bridgeFor(f.store.journal); await bridge.grant(grant); await f.commit('waiting');
  await f.store.journal.transact(1, state => { state.providerEpoch = 2; return { state, events: [], value: null }; });
  await rt.replaceRealtimeEpoch(f.store.journal, 1, { epoch: 2, oldConversationRetired: true });
  const current = await f.store.journal.read(); assert.equal(current.providerEpoch, 2); assert.equal(current.providerState.schema, 2);
  assert.equal(current.operations['grant:grant'].result.revoked, true); assert.equal(current.providerState.waiting.ref, 'waiting');
  assert.equal(current.operations['response:1:input'].status, 'outcome-unknown'); assert.equal(preparations, 1);
});

test('guarded journal and fenced writer expose immutable current snapshots', async () => {
  const f = makeRealtimeFixture();
  await f.store.journal.transactGuarded(1, state => ({ state, events: [], value: null }), (current, candidate) => {
    assert.throws(() => { current.descriptor.ownerInstance = 'changed'; }, TypeError);
    assert.throws(() => { candidate.pendingTasks.push('invented'); }, TypeError);
  });
  await f.store.journal.withFence(1, current => { assert.throws(() => { current.acceptedTurns.invented = 'changed'; }, TypeError); });
  assert.deepEqual((await f.store.journal.read()).acceptedTurns, {});
});

for (const kind of ['grant', 'context', 'tool']) test(`lost ${kind} commit notification reads its existing receipt without duplicate effects`, async () => {
  let bridge; let executed = 0; let f;
  f = makeRealtimeFixture({ prepareResponse: async (_turn, _response, scope) => {
    if (kind === 'grant') f.store.failNext('after-commit');
    await bridge.grant(grant, scope);
    if (kind === 'context') { f.store.failNext('after-commit'); await f.r.insertGrantContext('grant', 'bounded context', scope); }
  }, onTool: async call => {
    if (kind === 'tool') f.store.failNext('after-commit');
    const result = await bridge.invoke(call); assert.equal(result.effect, 'complete');
  } });
  bridge = api.createVoiceToolBridge({ journal: f.store.journal, fence: 1, authorize: () => true, wait: work => work,
    execute: async () => { executed++; return { status: 'completed', effect: 'complete', result: 'done' }; } });
  await f.commit('input'); await f.created('input');
  const item = { type: 'function_call', call_id: 'call', name: 'run_agent', status: 'completed', arguments: JSON.stringify({ requestRef: 'grant', agentId: 'agent', request: 'work' }) };
  await f.r.receive({ type: 'response.output_item.done', response_id: 'r', item }); await f.done('r', 'completed', [item]);
  assert.equal(executed, 1); assert.deepEqual(f.gaps, []);
  assert.equal(f.sent.filter(e => e.item?.id === 'grant-grant').length, kind === 'context' ? 1 : 0);
});
