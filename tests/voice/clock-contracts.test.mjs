import './fixtures/source-loader.mjs';
import './fixtures/offline.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
const { createVoiceHostClock, hostTimestamp, initialVoiceState } = await import('@operatorworks/switchboard/voice');
const { createVoiceTestJournal } = await import('@operatorworks/switchboard/testkit');
const { makeRealtimeFixture } = await import('./fixtures/realtime.mjs');
const descriptor = { sessionId: 'session', conversationId: 'conversation', principal: 'principal', scope: 'scope', authorityRepo: 'host', ownerInstance: 'owner' };
test('shared host anchor ignores a prior provider wall step and validates timestamps', () => {
  let utc = 100; let elapsed = 0;
  const clock = createVoiceHostClock({ utc: () => utc, now: () => elapsed });
  elapsed = 40; assert.equal(clock.now(), 140);
  utc = 10000; assert.equal(clock.now(), 10000);
  utc = 100; elapsed = 50; assert.equal(clock.now(), 150);
  assert.throws(() => hostTimestamp(NaN)); assert.throws(() => hostTimestamp(-1));
});
test('guarded journal refuses a held candidate without committing state or envelopes', async () => {
  const store = createVoiceTestJournal(initialVoiceState(descriptor, 1, hostTimestamp(0)));
  let release; const held = new Promise(resolve => { release = resolve; }); let expired = false; let guards = 0;
  const original = store.journal.transactGuarded;
  store.journal.transactGuarded = async (fence, reduce, admit) => { await held; return original(fence, reduce, admit); };
  const pending = store.journal.transactGuarded(1, state => {
    state.acceptedTurns.input = 'test';
    return { state, events: [{ kind: 'voice.input', data: { item: 'input' } }], value: null };
  }, () => { guards++; if (expired) throw new Error('expired'); });
  expired = true; release(); await assert.rejects(pending, /expired/);
  assert.equal(guards, 1); assert.deepEqual((await store.journal.read()).acceptedTurns, {});
  assert.deepEqual((await store.journal.replay(0, 10)).envelopes, []);
  await store.journal.transact(1, state => ({ state, events: [], value: null }));
});
test('current-state writer entry releases lock before completion and follows ownership', async () => {
  const store = createVoiceTestJournal(initialVoiceState(descriptor, 1, hostTimestamp(0)));
  let release; let entered; const ready = new Promise(resolve => { entered = resolve; });
  const held = new Promise(resolve => { release = resolve; });
  const writing = store.journal.withFence(1, current => { assert.equal(current.providerEpoch, 1); entered(); return held; });
  await ready; assert.equal(await store.acquire(), 2); release(); await writing;
  await assert.rejects(store.journal.withFence(1, () => assert.fail('stale writer ran')));
});
test('Realtime qualifies guard and current-state writer even without preparation', async () => {
  const missingGuard = makeRealtimeFixture(); delete missingGuard.store.journal.transactGuarded;
  await assert.rejects(missingGuard.r.connection.attach(), /guarded/); assert.equal(missingGuard.sent.length, 0);
  const missingState = makeRealtimeFixture(); const original = missingState.store.journal.withFence;
  missingState.store.journal.withFence = (fence, write) => original(fence, () => write());
  await assert.rejects(missingState.r.connection.attach(), /current-state/); assert.equal(missingState.sent.length, 0);
});
