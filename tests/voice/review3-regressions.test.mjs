import './fixtures/source-loader.mjs';
import './fixtures/offline.mjs';
import assert from 'node:assert/strict';
import { regressionTest } from './fixtures/realtime-regression-register.mjs';
const test = regressionTest(import.meta.url);
const { createVoiceHostClock } = await import('@operatorworks/switchboard/voice');
const { makeRealtimeFixture } = await import('./fixtures/realtime.mjs');
const { createRealtimeConnection } = await import('@operatorworks/switchboard/voice/openai-realtime');
const flush = () => new Promise(resolve => setImmediate(resolve));
const settings = { model: 'gpt-realtime-2.1', voice: 'marin', maxOutputTokens: 256 };
function timers() {
  const callbacks = new Set();
  return { schedule: (_ms, cb) => { callbacks.add(cb); return () => callbacks.delete(cb); }, first: () => [...callbacks][0]() };
}
test('restart during preparation exposes a bounded unknown response', async () => {
  const timer = timers(); const f = makeRealtimeFixture({ schedule: timer.schedule, prepareResponse: () => new Promise(() => {}) });
  const work = f.commit('a'); const failed = assert.rejects(work); await flush();
  let time = 60000;
  const recovered = createRealtimeConnection({ hostClock: createVoiceHostClock({ now: () => time, utc: () => time }), transport: f.transport, settings, mode: 'relay', epoch: 1, journal: f.store.journal, fence: 1, clock: { now: () => time, utc: () => time }, maxAudioBytes: 1440000, admitInput: async () => 'accepted', onAudio() {}, onCaption() {}, onTool: async () => {}, onGap: gap => f.gaps.push(gap), stopRenderer() {} });
  await recovered.tick(); assert(f.gaps.includes('response-create-unknown'));
  assert.equal((await f.store.journal.read()).providerState.reconciliation.kind, 'required');
  // Finish the abandoned callback's local deadline only after inspecting recovered state.
  timer.first(); await failed; time++;
});
test('creation acknowledgement window begins at fenced transport admission', async () => {
  const f = makeRealtimeFixture(); let release; const held = new Promise(r => { release = r; });
  const original = f.store.journal.withFence;
  await f.r.connection.attach();
  f.sent.length = 0;
  f.store.journal.withFence = async (...args) => { await held; return original(...args); };
  const work = f.commit('a'); await flush(); f.advance(1950); release(); await work;
  f.advance(75); await f.r.tick(); assert.deepEqual(f.gaps, []);
  f.advance(1926); await f.r.tick(); assert(f.gaps.includes('response-create-unknown'));
});
test('preparation lifetime uses elapsed time across a forward wall step', async () => {
  let wall = 1000; let mono = 0;
  const f = makeRealtimeFixture({ clock: { utc: () => wall, now: () => mono }, prepareResponse: async () => { wall += 3000; mono += 10; } });
  await f.commit('a'); assert.equal(f.sent.filter(e => e.type === 'response.create').length, 1); assert.deepEqual(f.gaps, []);
});
test('provider deadline estimate does not contaminate host timestamps after wall correction', async () => {
  let wall = 1000; let mono = 0;
  const f = makeRealtimeFixture({ clock: { utc: () => wall, now: () => mono } });
  wall = 41000; await f.r.tick(); wall = 1000; mono = 41000; wall = 42000; await f.r.tick();
  assert.equal((await f.store.journal.read()).lastHostTime, 42000);
});
test('interrupt during preparation preserves the accepted turn until completion', async () => {
  let release; const held = new Promise(r => { release = r; }); let preparations = 0;
  const f = makeRealtimeFixture({ prepareResponse: async () => { preparations++; if (preparations === 1) await held; } });
  const work = f.commit('a'); await flush(); const clear = f.r.connection.clear('stop'); await flush(); release(); await work; await clear;
  assert.equal(f.sent.filter(e => e.type === 'response.create').length, 0);
  await f.r.connection.finishInterrupt('stop');
  assert.equal(f.sent.filter(e => e.type === 'response.create').length, 1);
  assert.equal((await f.store.journal.read()).providerState.response.response.ref, 'a');
});
test('old interrupt completion cannot retire the next playback before its truncate', async () => {
  const timer = timers(); const f = makeRealtimeFixture({ schedule: timer.schedule });
  await f.r.connection.clear('first'); await f.r.connection.finishInterrupt('first');
  const g = { id: 'g', rendererId: 'sink', rendererLease: 1, mediaEpoch: 1, renderRate: 24000, issued: 24, sourceSamples: 24, providerRate: 24000, offset: 0, status: 'playing', retiredAt: null, uncertain: false, providerItem: 'item', contentIndex: 0 };
  await f.store.journal.transact(1, s => { s.generations.g = g; return { state: s, events: [], value: null }; });
  await f.r.connection.clear('second'); await f.commit('b');
  await f.r.connection.finishInterrupt('first');
  assert.equal((await f.store.journal.read()).generations.g.retiredAt, null); assert.equal(f.sent.length, 0);
  const finish = f.r.connection.finishInterrupt('second'); await flush();
  assert.equal((await f.store.journal.read()).providerState.interruptPlan !== null, true);
  await f.r.connection.truncate('item', 0, 0);
  await f.r.receive({ type: 'conversation.item.truncated', item_id: 'item', content_index: 0, audio_end_ms: 0 }); await finish;
  assert.notEqual((await f.store.journal.read()).generations.g.retiredAt, null);
  assert.equal(f.sent.filter(e => e.type === 'response.create').length, 1);
});
test('interrupt preserves prepared grants without repeating host preparation', async () => {
  const { createVoiceToolBridge } = await import('@operatorworks/switchboard/voice');
  let release; const held = new Promise(r => { release = r; }); let preparations = 0; let bridge; let f;
  f = makeRealtimeFixture({ prepareResponse: async (turn, responseRef, scope) => {
    preparations++;
    await bridge.grant({ requestRef: 'grant', turn, responseRef, epoch: 1, targets: ['agent'] }, scope);
    await f.r.insertGrantContext('grant', 'delegation context', scope); await held;
  } });
  bridge = createVoiceToolBridge({ journal: f.store.journal, fence: 1, authorize: () => true, wait: p => p, execute: async () => ({ status: 'completed', effect: 'complete', result: null }) });
  const work = f.commit('a'); await flush(); const clear = f.r.connection.clear('stop'); release(); await work; await clear;
  await f.r.connection.finishInterrupt('stop');
  assert.equal(preparations, 1); assert.equal((await f.store.journal.read()).operations['grant:grant'].result.revoked, false);
  assert.equal(f.sent.filter(e => e.type === 'response.create').length, 1);
});
test('expired uninvoked creation is rejected with no effect and cannot send after another response starts', async () => {
  const timer = timers(); const f = makeRealtimeFixture({ schedule: timer.schedule });
  let release; const held = new Promise(r => { release = r; }); let first = true;
  const original = f.store.journal.withFence;
  await f.r.connection.attach();
  f.sent.length = 0;
  f.store.journal.withFence = async (...args) => { if (first) { first = false; await held; } return original(...args); };
  const work = f.commit('a'); const failed = assert.rejects(work); await flush(); timer.first(); await failed;
  const receipt = (await f.store.journal.read()).operations['response:1:a']; assert.equal(receipt.status, 'rejected'); assert.equal(receipt.effect, 'none');
  await f.commit('b');
  release(); await flush();
  assert.deepEqual(f.sent.filter(e => e.type === 'response.create').map(e => e.response.metadata.input_ref), ['b']);
});
test('scoped transport admits context immediately while its promise reports delayed completion', async () => {
  const timer = timers(); let release; const held = new Promise(r => { release = r; }); let bridge; let f;
  const admitted = [];
  f = makeRealtimeFixture({ schedule: timer.schedule, transport: { bufferedAmount: 0, close() {}, send(raw) {
    const event = JSON.parse(raw); admitted.push(event);
    return event.item?.id === 'grant-grant' ? held : undefined;
  } }, prepareResponse: async (turn, responseRef, scope) => {
    await bridge.grant({ requestRef: 'grant', turn, responseRef, epoch: 1, targets: ['agent'] }, scope);
    await f.r.insertGrantContext('grant', 'delegation context', scope);
  } });
  const { createVoiceToolBridge } = await import('@operatorworks/switchboard/voice');
  bridge = createVoiceToolBridge({ journal: f.store.journal, fence: 1, authorize: () => true, wait: p => p, execute: async () => ({ status: 'completed', effect: 'complete', result: null }) });
  const work = f.commit('a'); const failed = assert.rejects(work); await flush(); assert.equal(admitted.length, 1);
  timer.first(); await failed;
  // Completion of the already admitted context cannot cause another write.
  release(); await flush(); assert.equal(admitted.length, 1);
});
test('failed post-preparation journal commit surfaces bounded reconciliation', async () => {
  let f;
  f = makeRealtimeFixture({ prepareResponse: async () => { f.store.failNext('before-commit'); } });
  await assert.rejects(f.commit('a'));
  assert(f.gaps.includes('response-create-unknown'));
  assert.equal((await f.store.journal.read()).providerState.reconciliation.kind, 'required');
  assert.equal(f.sent.length, 0);
});
test('interrupt at queued writer entry defers creation until that interrupt completes', async () => {
  const f = makeRealtimeFixture(); let release; const held = new Promise(r => { release = r; }); let first = true;
  const original = f.store.journal.withFence;
  await f.r.connection.attach();
  f.sent.length = 0;
  f.store.journal.withFence = async (...args) => { if (first) { first = false; await held; } return original(...args); };
  const work = f.commit('a'); await flush(); const clear = f.r.connection.clear('stop'); release(); await work; await clear;
  assert.equal(f.sent.length, 0); await f.r.connection.finishInterrupt('stop');
  assert.deepEqual(f.sent.map(e => e.response.metadata.input_ref), ['a']);
});
