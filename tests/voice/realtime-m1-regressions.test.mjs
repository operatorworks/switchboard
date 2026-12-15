import './fixtures/source-loader.mjs';
import './fixtures/offline.mjs';
import assert from 'node:assert/strict';
import { regressionTest } from './fixtures/realtime-regression-register.mjs';
const test = regressionTest(import.meta.url);
const { makeRealtimeFixture } = await import('./fixtures/realtime.mjs');
const { createDeepgramStt } = await import('@operatorworks/switchboard/voice/deepgram');
const { VoiceAdmissionError, VoiceLeaseLostError } = await import('@operatorworks/switchboard/voice');
function stt(send, onGap = () => {}, mode = 'nova-3') {
  return createDeepgramStt({ captureStartSample: 0, confirmedRanges: [], mode, epoch: 1,
    transport: { bufferedAmount: 0, send, close() {} }, now: () => 0,
    onPartial() {}, onTurn() {}, onSpeechStart() {}, onGap });
}
test('STT errors after physical send entry fence cadence tails and finalization commands', async t => {
  for (const mode of ['nova-3', 'flux']) for (const stage of ['cadence', 'tail', 'command']) for (const ErrorClass of [VoiceAdmissionError, VoiceLeaseLostError]) for (const asynchronous of [false, true]) {
    await t.test(`${mode} ${stage} ${ErrorClass.name} ${asynchronous}`, async () => {
      let sends = 0; const gaps = [];
      const actor = stt(() => { sends++; const error = new ErrorClass('transport failed after entry'); if (asynchronous) return Promise.reject(error); throw error; }, reason => gaps.push(reason), mode);
      const cadence = mode === 'flux' ? 2560 : 640;
      if (stage === 'tail') await actor.capture(new Uint8Array(100));
      await assert.rejects(stage === 'cadence' ? actor.capture(new Uint8Array(cadence)) : actor.finalize(), /outcome unknown/);
      assert.deepEqual(gaps, [stage === 'cadence' ? 'capture-write-unknown' : 'finalization-uncertain']);
      await assert.rejects(actor.capture(new Uint8Array(cadence)), /epoch/);
      await assert.rejects(actor.finalize(), /epoch/); assert.equal(sends, 1);
    });
  }
});
test('STT pre-entry refusal preserves retry while tail lease loss rejects finalization', async t => {
  for (const stage of ['cadence', 'tail']) for (const ErrorClass of [VoiceAdmissionError, VoiceLeaseLostError]) {
    await t.test(`${stage} ${ErrorClass.name}`, async () => {
      let sends = 0; const gaps = []; const actor = stt(() => { sends++; }, reason => gaps.push(reason));
      const admission = () => true; admission.enter = () => { throw new ErrorClass('refused before entry'); };
      if (stage === 'cadence') await assert.rejects(actor.capture(new Uint8Array(640), admission), ErrorClass);
      else { await actor.capture(new Uint8Array(100), admission); if (ErrorClass === VoiceLeaseLostError) await assert.rejects(actor.finalize(), ErrorClass); else await actor.finalize(); }
      assert.equal(sends, 0); assert.deepEqual(gaps, []);
      await actor.capture(new Uint8Array(640)); assert.equal(sends, 1);
    });
  }
});
test('unsupported realtime events remain inert after attach during storage failure', async () => {
  const f = makeRealtimeFixture();
  try {
    await f.r.connection.attach(); const attached = await f.store.journal.read();
    f.store.failNext('before-commit'); await f.r.receive({ type: 'future.provider.event' });
    assert.deepEqual(await f.store.journal.read(), attached); assert.deepEqual(f.gaps, []);
    f.store.failNext('after-commit'); // Valid input still exercises persistence and readback.
    await f.commit('a'); assert(f.sent.some(frame => frame.type === 'response.create'));
  } finally { await f.r.connection.close(); }
});

test('unsupported realtime events do not initialize a provider lane', async () => {
  const f = makeRealtimeFixture();
  try { const initial = await f.store.journal.read(); await f.r.receive({ type: 'rate_limits.updated', rate_limits: [] }); assert.deepEqual(await f.store.journal.read(), initial); } finally { await f.r.connection.close(); }
});

test('cascade commitInput reports lease takeover while flushing a buffered session tail', async () => {
  const api = await import('@operatorworks/switchboard/voice');
  const kit = await import('@operatorworks/switchboard/testkit');
  const { makeSessionFixture } = await import('./fixtures/session.mjs');
  const { createDeepgramCascade } = await import('@operatorworks/switchboard/voice/deepgram');
  const f = makeSessionFixture(api, kit); const sent = [];
  const cascade = createDeepgramCascade({ mode: 'nova-3', epoch: 1, captureStartSample: 0, confirmedRanges: [], now: () => 0,
    onAudio() {}, onPartial() {}, onTurn() {}, onSpeechStart() {}, onGap() {}, replaceTts: async () => {},
    tts: { bufferedAmount: 0, send() {}, close() {} }, stt: { bufferedAmount: 0, send(frame) { sent.push(frame); }, close() {} } });
  f.provider.capture = cascade.connection.capture;
  const media = { rendererId: 'renderer', rendererLease: 1, mediaEpoch: 1, renderRate: 24000 };
  await f.session.open(); await f.session.attachMedia(media);
  assert.equal(await f.session.capture(new Uint8Array(100), { ...media, fence: 1 }), true);
  await f.store.acquire();
  await assert.rejects(cascade.connection.commitInput(), VoiceLeaseLostError);
  assert.equal(sent.length, 0);
});
