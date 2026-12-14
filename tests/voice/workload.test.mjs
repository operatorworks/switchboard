import './fixtures/source-loader.mjs';
import './fixtures/offline.mjs';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { regressionTest } from './fixtures/realtime-regression-register.mjs';
const test = regressionTest(import.meta.url);
const { initialVoiceState, voiceTelemetry, voiceStageLatency } = await import('@operatorworks/switchboard/voice');
const { createVoiceTestJournal, syntheticPcm } = await import('@operatorworks/switchboard/testkit');
const descriptor = { sessionId: 'synthetic', conversationId: 'conversation', principal: 'principal', scope: 'scope', authorityRepo: 'host', ownerInstance: 'owner' };
test('45 minute ACK workload stays under journal cap with atomic mid-stream compaction', async () => {
  const initial = initialVoiceState(descriptor, 1, 0);
  initial.materialized = { openSources: { native: { messageId: 'stable', textHighWater: 7, open: true } }, unrelated: 'retained' };
  initial.generations.g = { id: 'g', rendererId: 'r', rendererLease: 1, mediaEpoch: 1, renderRate: 24000, issued: 64800000, sourceSamples: 64800000, providerRate: 24000, offset: 0, status: 'playing', retiredAt: null, uncertain: false, providerItem: 'item', contentIndex: 0 };
  const store = createVoiceTestJournal(initial, 100000);
  for (let tick = 1; tick <= 27000; tick++) {
    await store.journal.mergePlayedAck(1, { rendererId: 'r', rendererLease: 1, mediaEpoch: 1, renderRate: 24000, generation: 'g', offset: tick * 2400, status: tick === 27000 ? 'drained' : 'playing', evidence: 'sample-rendered', clockDomain: 'renderer', timestamp: tick * 100 }, tick * 100);
    if (tick % 100 === 0) await store.compact();
  }
  const replay = await store.journal.replay(0, 100); assert.equal(replay.snapshot.playback.g.offset, 64800000);
  assert.deepEqual(replay.snapshot.materialized, initial.materialized); assert((await store.export()).length < 100000);
});
test('synthetic signal hashes are stable and carry no recorded speech', () => {
  const manifest = JSON.parse(readFileSync(new URL('./fixtures/signals.json', import.meta.url), 'utf8'));
  assert.notEqual(manifest.sha256.echo, manifest.sha256['two-tone']);
  for (const [kind, hash] of Object.entries(manifest.sha256)) assert.equal(createHash('sha256').update(syntheticPcm(kind, 24000, 2400)).digest('hex'), hash);
});
test('telemetry rejects content and latency preserves clock uncertainty', () => {
  const row = { sessionId: 'session', turnId: null, generationId: null, providerEpoch: 1, clockDomain: 'host', evidence: 'fixture-qualified' };
  assert.equal(voiceTelemetry({ ...row, unit: 'tts-characters', value: 12 }).value, 12);
  for (const key of ['transcript', 'audio', 'credential', 'apiKey']) assert.throws(() => voiceTelemetry({ ...row, [key]: 'private' }));
  const start = { stage: 'first-text', timestamp: 1, clockDomain: 'host', uncertaintyMs: 2 };
  assert.equal(voiceStageLatency(start, { ...start, timestamp: 10, clockDomain: 'renderer' }), null);
  assert.deepEqual(voiceStageLatency(start, { ...start, timestamp: 11 }), { milliseconds: 10, uncertaintyMs: 4 });
});
