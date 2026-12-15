import { addPlayback } from './fixtures/tool.mjs';
import './fixtures/source-loader.mjs';
import './fixtures/offline.mjs';
import assert from 'node:assert/strict';
import { regressionTest } from './fixtures/realtime-regression-register.mjs';
const test = regressionTest(import.meta.url);
import { makeSessionFixture } from './fixtures/session.mjs';
const { createVoiceHostClock } = await import('@operatorworks/switchboard/voice');
const api = await import('@operatorworks/switchboard/voice');
const kit = await import('@operatorworks/switchboard/testkit');
const rt = await import('@operatorworks/switchboard/voice/openai-realtime');
const dg = await import('@operatorworks/switchboard/voice/deepgram');
const agui = await import('@operatorworks/switchboard/agui');
const media = { rendererId: 'sink', rendererLease: 1, mediaEpoch: 1, renderRate: 24000 };
const generation = { ...media, id: 'g', issued: 24, sourceSamples: 24, providerRate: 24000, offset: 0, status: 'playing', retiredAt: null, uncertain: false, providerItem: 'item', contentIndex: 0 };
const flush = () => new Promise(resolve => setImmediate(resolve));
function realtime(extra = {}) {
  const f = makeSessionFixture(api, kit); const sent = []; const gaps = []; let time = 1000;
  const transport = { bufferedAmount: 0, send: async raw => { sent.push(JSON.parse(raw)); }, close: async () => {} };
  const clock = { now: () => time, utc: () => time };
  const r = rt.createRealtimeConnection({ hostClock: createVoiceHostClock(clock), transport, clock, journal: f.store.journal, fence: 1, epoch: 1, mode: 'relay', settings: { model: 'gpt-realtime-2.1', voice: 'marin', maxOutputTokens: 256 }, maxAudioBytes: 1440000, admitInput: async () => 'accepted', onAudio() {}, onCaption() {}, onTool: async () => {}, onGap: g => gaps.push(g), stopRenderer() {}, ...extra });
  return { ...f, r, sent, gaps, transport, advance: n => { time += n; }, commit: item_id => r.receive({ type: 'input_audio_buffer.committed', item_id }) };
}
test('documented versioned orchestration source wraps and replays the public CUSTOM payload', async () => {
  const f = makeSessionFixture(api, kit); await f.session.open();
  const rows = (await f.store.journal.replay(0, 20)).envelopes;
  const projection = agui.createVoiceProjection({ threadId: 'thread', runId: 'run', sourceKey: 'operatorworks.voice@1', bounds: { maxEntities: 256, maxPayloadBytes: 100000, maxJsonDepth: 32, maxJsonNodes: 10000 } }).value;
  projection.accept({ kind: 'run-started' });
  const row = rows[0];
  assert.equal(agui.voiceEnvelope(1, 'operatorworks.voice@1', 'run', row.event).sourceKey, 'operatorworks.voice@1');
  const payload = row.event.value.publicPayload;
  assert(payload && typeof payload.connection === 'string');
  const mapped = projection.accept({ kind: 'voice', name: row.event.name, data: payload });
  assert.deepEqual(mapped.events[0].value, row.event.value);
});
test('closed sessions require manual resume on every opening path', async () => {
  const f = makeSessionFixture(api, kit); await f.session.open(); await f.session.close();
  await assert.rejects(f.session.open()); assert.equal(f.connections(), 1);
  await f.session.resume('manual'); assert.equal(f.connections(), 2);
});
test('journal failure prevents extending a playback authorization', async () => {
  const f = makeSessionFixture(api, kit); await f.session.open(); await f.session.attachMedia(media); await f.session.issuePlayback(generation);
  f.store.failNext('before-commit'); await assert.rejects(f.session.settleTurn('missing'));
  await assert.rejects(f.session.advancePlayback('g', 24, 24)); assert.equal((await f.store.journal.read()).generations.g.issued, 24);
});
test('turn text budget counts UTF-8 and allows the exact configured limit', async () => {
  const small = makeSessionFixture(api, kit, { budgets: { textBytes: 4 } }); await small.session.open();
  await assert.rejects(small.session.acceptTurn({ id: 'wide', text: '界界', source: { kind: 'manual' } }));
  const f = makeSessionFixture(api, kit); await f.session.open();
  assert.equal(await f.session.acceptTurn({ id: 'exact', text: 'x'.repeat(100000), source: { kind: 'manual' } }), 'accepted');
  const large = makeSessionFixture(api, kit, { budgets: { textBytes: 120000 } }); await large.session.open();
  assert.equal(await large.session.acceptTurn({ id: 'large', text: 'x'.repeat(120000), source: { kind: 'manual' } }), 'accepted');
});
test('capture takes ownership of Node Buffers before asynchronous admission', async () => {
  const f = makeSessionFixture(api, kit); let received; f.provider.capture = async pcm => { received = [...pcm]; };
  await f.session.open(); await f.session.attachMedia(media);
  const pcm = Buffer.from([1, 2]); const captured = f.session.capture(pcm, { fence: 1, ...media }); pcm.fill(7);
  assert.equal(await captured, true); assert.deepEqual(received, [1, 2]);
});
test('queued and decoded PCM is independent of the submitted Buffer', () => {
  const pcm = Buffer.from([1, 2]); const q = new api.AudioQueue(16000, 500, 16000); q.push(pcm); pcm.fill(7); assert.deepEqual([...q.shift()], [1, 2]);
  const expected = { rate: 16000, direction: 'capture', fence: 1, mediaEpoch: 1 };
  const bytes = Buffer.from(api.encodeVoiceFrame({ ...expected, version: 1, stream: 's', sequence: 0, generation: 'g', channels: 1, samples: 1, start: 0, domain: 'device-capture' }, Buffer.from([1, 2])));
  const decoded = api.decodeVoiceFrame(bytes, expected); bytes.fill(7); assert.deepEqual([...decoded.pcm], [1, 2]);
});
test('direct STT takes ownership before queue entry and empty Nova finals do not poison replay ranges', async () => {
  const turns = []; const blocks = [];
  const stt = dg.createDeepgramStt({ mode: 'nova-3', epoch: 2, captureStartSample: 0, confirmedRanges: [{ startSample: 0, endSample: 160 }], now: () => 0, transport: { bufferedAmount: 0, send: async pcm => blocks.push([...pcm]), close: async () => {} }, onPartial() {}, onSpeechStart() {}, onTurn: t => turns.push(t), onGap() {} });
  const pcm = Buffer.alloc(640, 1); const capture = stt.capture(pcm); pcm.fill(7); await capture; assert.equal(blocks[0][0], 1);
  const result = (start, duration, text, speech_final) => ({ type: 'Results', start, duration, is_final: true, speech_final, channel: { alternatives: [{ transcript: text }] } });
  stt.receive(result(0, 0.01, '', false)); stt.receive(result(0.01, 0.01, 'new speech', true));
  assert.equal(turns.length, 1); assert.equal(turns[0].startSample, 160);
});
test('public interruption waits for real truncation evidence without blocking receive or the next turn', async () => {
  const f = realtime(); Object.assign(f.provider, f.r.connection);
  await f.session.open(); await f.session.attachMedia(media); await f.session.issuePlayback(generation);
  await f.commit('a'); await f.r.receive({ type: 'response.created', response: { id: 'r', metadata: { input_ref: 'a' } } }); await f.commit('b');
  const version = (await f.store.journal.read()).controlVersion;
  const interrupt = f.session.command({ kind: 'interrupt-speech', operationId: 'stop', fence: 1, version });
  await flush(); assert(f.sent.some(e => e.type === 'conversation.item.truncate'));
  await f.r.receive({ type: 'response.done', response: { id: 'r', status: 'cancelled' } });
  await f.r.receive({ type: 'conversation.item.truncated', item_id: 'item', content_index: 0, audio_end_ms: 0 });
  assert.equal((await interrupt).status, 'accepted'); const s = await f.store.journal.read();
  assert.notEqual(s.generations.g.retiredAt, null); assert.equal(s.speaking, false); assert.equal(s.providerState.interruptPlan !== null, false);
  assert.equal(f.sent.filter(e => e.type === 'response.create').length, 2);
});
test('observed response terminal survives a failed no-execution output', async () => {
  const f = realtime(); await f.commit('a'); await f.r.receive({ type: 'response.created', response: { id: 'r', metadata: { input_ref: 'a' } } });
  const item = { type: 'function_call', call_id: 'c', name: 'run_agent', status: 'completed', arguments: '{}' };
  await f.r.receive({ type: 'response.output_item.done', response_id: 'r', item });
  const send = f.transport.send; f.transport.send = async raw => { if (JSON.parse(raw).item?.type === 'function_call_output') throw new Error('synthetic write failure'); await send(raw); };
  await f.r.receive({ type: 'response.done', response: { id: 'r', status: 'cancelled', output: [item] } });
  await f.commit('b'); assert.equal(f.sent.filter(e => e.type === 'response.create').length, 2);
  assert.equal((await f.store.journal.read()).operations['delivery:1:c'].effect, 'unknown');
});
test('stalled response preparation expires and its late resolution never sends a response', async () => {
  let release; const held = new Promise(r => { release = r; }); const timers = new Set();
  const f = realtime({ prepareResponse: () => held, clock: { now: () => 1000, utc: () => 1000, schedule: (_ms, cb) => { timers.add(cb); return () => timers.delete(cb); } } });
  const work = f.commit('a'); await flush(); assert(timers.size > 0); for (const cb of [...timers]) cb();
  await assert.rejects(work); assert.equal((await f.store.journal.read()).operations['response:1:a'].effect, 'none'); await f.r.tick(); release(); await flush(); assert.equal(f.sent.filter(e => e.type === 'response.create').length, 0);
});
test('deletion deadline survives a different process monotonic clock', async () => {
  let utc = 10000; const f = realtime({ admitInput: async () => 'overflow', clock: { now: () => 1, utc: () => utc } });
  await f.commit('rejected'); await f.r.tick(); assert(!f.gaps.includes('input-delete-unconfirmed-replace-epoch'));
  utc += 2001; await f.r.tick(); assert(f.gaps.includes('input-delete-unconfirmed-replace-epoch'));
});
test('server VAD does not advertise manual commit and unrelated commit errors preserve response state', async () => {
  const f = realtime(); assert.equal(f.r.connection.capabilities.commitInput.available, false);
  await f.commit('a'); await f.r.receive({ type: 'error', error: { code: 'input_audio_buffer_commit_empty' } });
  assert.equal((await f.store.journal.read()).providerState.phase, 'creating');
  await assert.rejects(f.r.connection.commitInput());
});
test('function-output acknowledgements reject malformed call identifiers without journal changes', async () => {
  for (const call_id of [17, {}, 'bad identifier', '__proto__', '']) {
    const f = realtime(); await f.r.connection.attach(); const before = (await f.store.journal.read()).sequence;
    await assert.rejects(f.r.receive({ type: 'conversation.item.added', item: { type: 'function_call_output', call_id } }));
    assert.equal((await f.store.journal.read()).sequence, before);
  }
});
test('shipped session configuration enables user input transcription', () => {
  const update = rt.realtimeSessionUpdate({ model: 'gpt-realtime-2.1', voice: 'marin', maxOutputTokens: 256 });
  assert.equal(update.session.audio.input.transcription.model, 'gpt-4o-mini-transcribe');
});

test('Aura output PCM remains owned when a transport reuses its Buffer', () => {
  let received;
  const aura = dg.createAuraSink({ transport: { bufferedAmount: 0, send: async () => {}, close: async () => {} }, now: () => 0, limits: dg.auraDocumentedLimits, onAudio: pcm => { received = pcm; }, onPressure() {}, onProcessing() {} });
  aura.beginGroup('output'); const pcm = Buffer.from([1, 2]); aura.receive(pcm, 1); pcm.fill(7);
  assert.deepEqual([...received], [1, 2]);
});
test('missing truncate acknowledgement times out with the interruption barrier retained', async () => {
  const timers = new Set(); const f = realtime({ clock: { now: () => 1000, utc: () => 1000, schedule: (_ms, cb) => { timers.add(cb); return () => timers.delete(cb); } } });
  await addPlayback(f.store.journal);
  await f.r.connection.clear('stop'); await f.r.connection.truncate('item', 0, 0);
  const finish = f.r.connection.finishInterrupt('stop'); await flush();
  const rejected = assert.rejects(finish); for (const cb of [...timers]) cb(); await rejected;
  assert.equal((await f.store.journal.read()).providerState.interruptPlan !== null, true);
  assert.equal((await f.store.journal.read()).operations['truncate:1:item:0'].effect, 'unknown');
});
