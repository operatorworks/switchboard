import './fixtures/source-loader.mjs';
import './fixtures/offline.mjs';
import assert from 'node:assert/strict';
import { regressionTest } from './fixtures/realtime-regression-register.mjs';
const test = regressionTest(import.meta.url);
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

test('session connect shares its original host anchor with Realtime through wall correction and reconnect', async () => {
  const { createVoiceSession } = await import('@operatorworks/switchboard/voice');
  const { createRealtimeConnection, replaceRealtimeEpoch } = await import('@operatorworks/switchboard/voice/openai-realtime');
  let wall = 1000; let elapsed = 0; let firstClock; let connects = 0; let adapter;
  const clock = { utc: () => wall, now: () => elapsed };
  const store = createVoiceTestJournal(initialVoiceState(descriptor, 1, hostTimestamp(wall)));
  const session = createVoiceSession({ descriptor, fence: 1, journal: store.journal, clock, captureRate: 24000,
    budgets: { currency: 1, usage: 1000, journalBytes: 1000000, retentionMs: 60000, captureMs: 500, clientAudioMs: 2000, hostAudioMs: 30000, textBytes: 100000 },
    aecQualified: true, stopRenderer() {}, reconcile: async () => true,
    strategy: { kind: 'speech-to-speech', model: 'gpt-realtime-2.1', voice: 'marin', connect: async context => {
      connects++; assert.equal(context.fence, 1); assert.equal(context.providerEpoch, connects);
      if (firstClock) assert.equal(context.hostClock, firstClock); else firstClock = context.hostClock;
      if (connects === 1) wall = 41000;
      else await replaceRealtimeEpoch(store.journal, 1, { epoch: context.providerEpoch, oldConversationRetired: true });
      adapter = createRealtimeConnection({ journal: store.journal, fence: context.fence, epoch: context.providerEpoch,
        hostClock: context.hostClock, clock, transport: { bufferedAmount: 0, send() {}, close() {} },
        settings: { model: 'gpt-realtime-2.1', voice: 'marin', maxOutputTokens: 256 }, mode: 'relay', maxAudioBytes: 1440000,
        admitInput: async () => 'accepted', onAudio() {}, onCaption() {}, onGap() {}, onTool: async () => {}, stopRenderer() {} });
      wall = 1000; return adapter.connection;
    } } });
  await session.open(); elapsed = 100;
  await adapter.receive({ type: 'input_audio_buffer.committed', item_id: 'input' });
  let current = await store.journal.read();
  assert.equal(current.lastActivityAt, 1100); assert.equal(current.lastHostTime, 1100);
  await session.transportLost(1); elapsed = 200; await session.resume('automatic');
  current = await store.journal.read();
  assert.equal(connects, 2); assert.equal(current.connection, 'ready'); assert.equal(current.lastHostTime, 1200);
  await session.close();
});

test('Realtime retirement uses the shared host clock and expires late ACK retention', async () => {
  const { createVoiceSession } = await import('@operatorworks/switchboard/voice');
  const { createRealtimeConnection } = await import('@operatorworks/switchboard/voice/openai-realtime');
  let wall = 1000; let elapsed = 0; let adapter;
  const clock = { utc: () => wall, now: () => elapsed };
  const store = createVoiceTestJournal(initialVoiceState(descriptor, 1, hostTimestamp(wall)));
  const session = createVoiceSession({ descriptor, fence: 1, journal: store.journal, clock, captureRate: 24000,
    budgets: { currency: 1, usage: 1000, journalBytes: 1000000, retentionMs: 60000, captureMs: 500, clientAudioMs: 2000, hostAudioMs: 30000, textBytes: 100000 },
    aecQualified: true, stopRenderer() {}, reconcile: async () => true,
    strategy: { kind: 'speech-to-speech', model: 'gpt-realtime-2.1', voice: 'marin', connect: async context => {
      wall = 41000;
      adapter = createRealtimeConnection({ journal: store.journal, fence: context.fence, epoch: context.providerEpoch,
        hostClock: context.hostClock, clock, transport: { bufferedAmount: 0, send() {}, close() {} },
        settings: { model: 'gpt-realtime-2.1', voice: 'marin', maxOutputTokens: 256 }, mode: 'relay', maxAudioBytes: 1440000,
        admitInput: async () => 'accepted', onAudio() {}, onCaption() {}, onGap() {}, onTool: async () => {}, stopRenderer() {} });
      wall = 1000; return adapter.connection;
    } } });
  await session.open();
  const media = { rendererId: 'sink', rendererLease: 1, mediaEpoch: 1, renderRate: 24000 };
  await session.attachMedia(media);
  await session.issuePlayback({ ...media, id: 'generation', issued: 24, offset: 0, status: 'playing', retiredAt: null, uncertain: false, providerItem: null, contentIndex: 0, providerRate: 24000, sourceSamples: 24 });
  elapsed = 100; await adapter.connection.clear('stop'); await adapter.connection.finishInterrupt('stop');
  assert.equal((await store.journal.read()).generations.generation.retiredAt, 1100);
  elapsed = 30101;
  await assert.rejects(session.played({ ...media, generation: 'generation', offset: 24, status: 'drained', evidence: 'sample-rendered', clockDomain: 'render', timestamp: elapsed }), /identity or range/);
  assert.equal((await store.journal.read()).generations.generation.offset, 0);
  await session.close();
});
