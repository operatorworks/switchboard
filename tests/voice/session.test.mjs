import './fixtures/source-loader.mjs';
import './fixtures/offline.mjs';
import assert from 'node:assert/strict';
import { regressionTest } from './fixtures/realtime-regression-register.mjs';
const test = regressionTest(import.meta.url);
const { createVoiceSession, initialVoiceState, mergePlayedAck, providerCutoff, encodeVoiceFrame, decodeVoiceFrame, AudioQueue, voiceRecoveryDelay } = await import('@operatorworks/switchboard/voice');
const { createVoiceTestJournal, syntheticPcm } = await import('@operatorworks/switchboard/testkit');
const descriptor = { sessionId: 'synthetic-session', conversationId: 'conversation', principal: 'principal', scope: 'scope', authorityRepo: 'host', ownerInstance: 'owner' };
export function fixture() {
  let time = 1000; let writes = 0; let stopped = 0;
  const store = createVoiceTestJournal(initialVoiceState(descriptor, 1, time));
  const cap = { available: true, evidence: 'fixture-qualified' };
  const provider = { capabilities: { commitInput: cap, cancel: cap, clear: cap, truncate: cap, reattach: cap, playback: 'sample-rendered' },
    attach: async () => {}, capture: async () => { writes++; }, commitInput: async () => { writes++; }, cancel: async () => {}, clear: async () => { writes++; }, truncate: async () => {}, close: async () => {} };
  const session = createVoiceSession({ descriptor, fence: 1, journal: store.journal, strategy: { kind: 'cascade', model: 'synthetic', voice: 'synthetic', connect: async () => provider },
    captureRate: 16000, budgets: { currency: 1, usage: 1000, journalBytes: 1000000, retentionMs: 60000, captureMs: 500, clientAudioMs: 2000, hostAudioMs: 30000, textBytes: 100000 },
    clock: { now: () => time, utc: () => time }, aecQualified: false, stopRenderer: () => { stopped++; }, reconcile: async () => true });
  return { store, session, advance: n => { time += n; }, writes: () => writes, stopped: () => stopped };
}
const media = { rendererId: 'sink', rendererLease: 1, mediaEpoch: 1, renderRate: 48000 };
const generation = { ...media, id: 'generation', issued: 96000, sourceSamples: 48000, providerRate: 24000, offset: 0, status: 'playing', retiredAt: null, uncertain: false, providerItem: 'item', contentIndex: 0 };
const ack = (offset, status = 'playing') => ({ ...media, generation: 'generation', offset, status, evidence: 'sample-rendered', clockDomain: 'sink-clock', timestamp: 1000 });
test('ACKs survive unrelated revisions, interruption and terminal races', async () => {
  const f = fixture(); await f.session.open(); await f.session.attachMedia(media); await f.session.issuePlayback(generation);
  await f.session.played(ack(48000));
  const s = await f.store.journal.read();
  const command = { kind: 'interrupt-speech', operationId: 'stop', fence: 1, version: s.controlVersion };
  await f.session.command(command); await f.session.command(command); assert.equal(f.writes(), 1);
  await f.session.played(ack(72000, 'stopped'));
  await f.session.played(ack(60000));
  const g = (await f.store.journal.read()).generations.generation;
  assert.equal(g.offset, 72000); assert.equal(g.status, 'stopped'); assert.equal(providerCutoff(g), 1500);
  await assert.rejects(f.session.played(ack(96001)));
  await assert.rejects(f.session.played(ack(-1)));
  await assert.rejects(f.session.played(ack(1.2)));
  await assert.rejects(f.session.played({ ...ack(72000), rendererId: 'other' }));
  assert.equal((await f.store.journal.read()).generations.generation.offset, 72000);
});
test('lost commit notification and reconstruction never resend an unknown effect', async () => {
  const f = fixture(); await f.session.open(); const s = await f.store.journal.read();
  const c = { kind: 'commit-input', operationId: 'input', fence: 1, version: s.controlVersion };
  f.store.failNext('after-commit'); await assert.rejects(f.session.command(c)); assert.equal(f.writes(), 0);
  const recovered = JSON.parse(await f.store.export()).state; assert.equal(recovered.operations['control:input'].status, 'intent');
  await f.session.command(c); assert.equal(f.writes(), 0);
  await assert.rejects(f.session.command({ ...c, kind: 'interrupt-speech' }));
});
test('fenced host cannot commit, ACK faults preserve prior evidence, compaction replays committed snapshot', async () => {
  const f = fixture(); await f.session.open(); await f.session.attachMedia(media); await f.session.issuePlayback(generation);
  f.store.failNext('ack'); await assert.rejects(f.session.played(ack(1000)));
  assert.equal((await f.store.journal.read()).generations.generation.offset, 0);
  await f.session.played(ack(1000)); await f.store.compact();
  const replay = await f.session.observe(0); assert.equal(replay.snapshot.playback.generation.offset, 1000);
  await f.store.acquire(); await assert.rejects(f.session.played(ack(2000)));
});
test('silent microphone expires idle; finish preserves accepted work; lane overflows visibly', async () => {
  const f = fixture(); await f.session.open(); await f.session.attachMedia(media);
  assert.equal(await f.session.acceptTurn({ id: 'one', text: 'hello', source: { kind: 'manual' } }), 'accepted');
  assert.equal(await f.session.acceptTurn({ id: 'one', text: 'hello', source: { kind: 'manual' } }), 'duplicate');
  assert.equal(await f.session.acceptTurn({ id: 'two', text: 'world', source: { kind: 'manual' } }), 'accepted');
  assert.equal(await f.session.acceptTurn({ id: 'three', text: 'overflow', source: { kind: 'manual' } }), 'overflow');
  f.advance(300001); await f.session.tick();
  const s = await f.store.journal.read(); assert.equal(s.connection, 'closed'); assert.deepEqual(s.pending, ['one', 'two']);
});
test('half duplex blocks provider capture during output and stale frames reject', async () => {
  const f = fixture(); await f.session.open(); await f.session.attachMedia(media); await f.session.issuePlayback(generation);
  assert.equal(await f.session.capture(syntheticPcm('silence', 16000, 320), { fence: 1, rendererId: 'renderer', rendererLease: 1, mediaEpoch: 1 }), false); assert.equal(f.writes(), 0);
  const header = { version: 1, direction: 'capture', stream: 'stream', fence: 1, mediaEpoch: 1, sequence: 0, generation: 'input', rate: 16000, channels: 1, samples: 320, start: 0, domain: 'provider-input' };
  const encoded = encodeVoiceFrame(header, syntheticPcm('impulse', 16000, 320));
  assert.equal(decodeVoiceFrame(encoded, header).pcm.length, 640);
  assert.throws(() => decodeVoiceFrame(encoded, { ...header, mediaEpoch: 2 }));
  assert.throws(() => encodeVoiceFrame({ ...header, samples: 321 }, new Uint8Array(640)));
  assert.throws(() => decodeVoiceFrame(new Uint8Array([255, 255, 255, 255]), header));
});
test('30 second host pacing remains separate from 2 second client ceiling', () => {
  const host = new AudioQueue(24000, 30000, 1440000); const client = new AudioQueue(24000, 2000, 96000);
  assert(host.push(syntheticPcm('ramp', 24000, 720000))); assert.equal(host.push(new Uint8Array(2)), false);
  let rendered = 0;
  while (host.bytes) { const chunk = host.shift(48000); assert(client.push(chunk)); assert(client.bytes <= 96000); rendered += client.shift().length / 2; }
  assert.equal(rendered, 720000);
  assert.equal(client.push(new Uint8Array(2), 96000), false);
});
test('recovery has finite jitterable attempts', () => {
  const delays = Array.from({ length: 8 }, (_, attempt) => voiceRecoveryDelay(attempt, 0.5));
  assert(delays.every(delay => delay > 0)); assert.equal(voiceRecoveryDelay(8, 0.5), null);
  assert(voiceRecoveryDelay(0, 0) < voiceRecoveryDelay(0, 1));
});
test('unsafe hearing and over-issued implementations are caught by the oracle', () => {
  const state = initialVoiceState(descriptor, 1, 0); state.generations.generation = generation;
  assert.throws(() => mergePlayedAck(state, ack(96001), 0));
  assert.equal(state.generations.generation.offset, 0, 'send does not mean hearing');
});
