// Deliberately not *.test.mjs: npm test never runs paid provider calls.
import test from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import WebSocket from 'ws';
import { createDeepgramCascade, deepgramUrls, createAuraSink, auraDocumentedLimits } from '../../dist/voice/deepgram/index.js';
import { createRealtimeConnection } from '../../dist/voice/openai-realtime/index.js';
import { createAgentDriver, createVoiceToolBridge, initialVoiceState } from '../../dist/voice/index.js';
import { createVoiceTestJournal } from '../../dist/testkit/index.js';

const enabled = process.env.SWITCHBOARD_LIVE_VOICE === '1';
const now = () => performance.now();
const ms = n => Math.round(n);
const capabilities = { incrementalText: 'token', effectVisibility: 'opaque', speechInterruptSafety: 'unsafe', evidence: 'fixture-qualified', restore: false, hostInteractions: false };
const input = text => ({ operationId: 'live-op', text, signal: new AbortController().signal, recordIntent: async () => {}, onObservation() {}, onText() {} });

// Only local codes and numeric metrics leave this harness. Never serialize errors,
// frames, headers, socket objects, URLs, transcripts or provider error messages.
async function probe(t, key, work) {
  if (!process.env[key]) { t.skip(`${key} missing`); return; }
  const sockets = [];
  let failure = null;
  let stage = 'connect';
  const metrics = {};
  const fail = code => { failure ??= code; };
  const check = async predicate => {
    const until = now() + 15000;
    while (!predicate()) {
      if (failure) throw new Error('live failure');
      if (now() >= until) { fail('timeout'); throw new Error('live timeout'); }
      await delay(10);
    }
    if (failure) throw new Error('live failure');
  };
  async function connect(url, authorization) {
    const ws = new WebSocket(url, { headers: { Authorization: authorization }, handshakeTimeout: 10000, maxPayload: 2 ** 20 });
    sockets.push(ws);
    ws.on('message', (data, binary) => {
      if (binary) return;
      try {
        const frame = JSON.parse(data.toString());
        if (frame.type === 'error' || frame.type === 'Error') {
          const code = frame.error?.code;
          const known = ['model_not_found', 'invalid_api_key', 'insufficient_quota', 'invalid_request_error', 'unknown_parameter', 'invalid_value', 'unsupported_value'];
          metrics.providerError = known.includes(code) ? code : 'other';
          fail('provider-error');
        }
      } catch { fail('invalid-json'); }
    });
    ws.on('error', () => fail('socket-error'));
    ws.on('unexpected-response', (_req, res) => { fail(`http-${res.statusCode}`); res.resume(); ws.terminate(); });
    ws.on('close', code => { if (!ws.intentionalClose) { metrics.closeCode = code; fail('socket-closed'); } });
    await check(() => ws.readyState === WebSocket.OPEN);
    return ws;
  }
  function transport(ws) {
    return { get bufferedAmount() { return ws.bufferedAmount; }, send(data) {
      return new Promise((resolve, reject) => ws.send(data, error => error ? reject(new Error('send failed')) : resolve()));
    }, close() { ws.intentionalClose = true; ws.close(); } };
  }
  // Catch callback failures locally: node:test must never print a provider payload
  // embedded in an assertion or a WebSocket exception.
  function receive(ws, handler) {
    ws.on('message', (data, binary) => {
      try {
        const frame = binary ? new Uint8Array(data) : JSON.parse(data.toString());
        if (!binary && (frame.type === 'error' || frame.type === 'Error')) { fail('provider-error'); return; }
        Promise.resolve(handler(frame)).catch(() => fail('adapter-receive'));
      } catch { fail('frame-receive'); }
    });
  }
  const deadline = setTimeout(() => { fail('total-deadline'); for (const ws of sockets) { ws.intentionalClose = true; ws.terminate(); } }, 60000);
  try {
    await work({ connect, transport, receive, check, fail, metrics, stage: value => { stage = value; } });
    if (failure) throw new Error('live failure');
    console.log(JSON.stringify({ strategy: t.name, result: 'pass', ...metrics }));
  } catch {
    console.log(JSON.stringify({ strategy: t.name, result: 'fail', stage, reason: failure ?? 'assertion-or-adapter', ...metrics }));
    throw new Error(`Live voice qualification failed at ${stage}; see redacted metrics.`);
  } finally {
    clearTimeout(deadline);
    for (const ws of sockets) { ws.intentionalClose = true; ws.terminate(); }
  }
}

test('cascade', { skip: !enabled, timeout: 65000 }, t => probe(t, 'DEEPGRAM_API_KEY', async h => {
  const urls = deepgramUrls({ mode: 'nova-3', voice: 'aura-2-thalia-en' });
  const auth = `Token ${process.env.DEEPGRAM_API_KEY}`;
  h.stage('input-aura');
  const sourceWs = await h.connect(urls.tts, auth);
  const source = []; let sourceDone = false; let sourceBytes = 0;
  const sourceAura = createAuraSink({ transport: h.transport(sourceWs), now, limits: auraDocumentedLimits,
    onAudio: pcm => { sourceBytes += pcm.length; assert(sourceBytes <= 24000 * 2 * 6); source.push(Buffer.from(pcm)); }, onProcessing() {}, onPressure: () => h.fail('source-aura-pressure') });
  h.receive(sourceWs, frame => { sourceAura.receive(frame, 1); if (frame.type === 'Flushed') sourceDone = true; });
  const sourceSink = sourceAura.beginGroup('source');
  const text = 'Hello, switchboard. Please say ready.';
  await sourceSink.submitClause({ messageId: 'source', revision: 0, start: 0, end: text.length, text });
  await sourceSink.finish(); await h.check(() => sourceDone);
  assert(sourceBytes > 0); h.transport(sourceWs).close();
  // Tiny in-memory 24 -> 16 kHz linear interpolation for speech recognition only.
  const pcm24 = Buffer.concat(source); const pcm16 = Buffer.alloc(Math.floor(pcm24.length / 2 * 2 / 3) * 2);
  for (let i = 0; i < pcm16.length / 2; i++) {
    const p = i * 1.5; const a = Math.floor(p); const b = Math.min(a + 1, pcm24.length / 2 - 1);
    pcm16.writeInt16LE(Math.round(pcm24.readInt16LE(a * 2) * (1 - (p - a)) + pcm24.readInt16LE(b * 2) * (p - a)), i * 2);
  }
  h.metrics.inputAudioMs = ms(pcm16.length / 32);
  h.stage('streaming-stt');
  const sttWs = await h.connect(urls.stt, auth); const ttsWs = await h.connect(urls.tts, auth);
  let turn; let finalAt; let firstAudio; let firstText; let agentDone = false; let chunks = 0; let bytes = 0;
  let endCapture; let clearSent = false; let cleared = false;
  const ttsTransport = h.transport(ttsWs);
  const cascade = createDeepgramCascade({ captureStartSample: 0, confirmedRanges: [], mode: 'nova-3', epoch: 1, now,
    stt: h.transport(sttWs), tts: { get bufferedAmount() { return ttsTransport.bufferedAmount; }, close: ttsTransport.close, send: data => { if (typeof data === 'string' && JSON.parse(data).type === 'Clear') clearSent = true; return ttsTransport.send(data); } },
    replaceTts: async () => { throw new Error('No retries in live qualification'); },
    onAudio: pcm => { firstAudio ??= now(); assert.equal(agentDone, false); chunks++; bytes += pcm.length; cascade.aura.drained(pcm.length, 1); },
    onTurn: value => { turn = value; finalAt = now(); }, onPartial() {}, onSpeechStart() {}, onGap: () => h.fail('cascade-gap') });
  h.receive(sttWs, frame => cascade.stt.receive(frame));
  h.receive(ttsWs, frame => { if (frame.type === 'Cleared') cleared = true; cascade.aura.receive(frame, 1); });
  const started = now();
  for (let offset = 0; offset < pcm16.length; offset += 2560) {
    await cascade.connection.capture(pcm16.subarray(offset, offset + 2560));
    await delay(Math.max(0, started + Math.min(offset + 2560, pcm16.length) / 32 - now()));
  }
  endCapture = now(); await cascade.connection.commitInput(); await h.check(() => !!turn);
  assert.equal(turn.uncertain, false); assert.match(turn.text.toLowerCase(), /switchboard|ready/);
  h.metrics.sttFinalMs = ms(finalAt - endCapture);
  h.stage('partial-agent-aura');
  const driver = createAgentDriver({ capabilities, execute: async (_input, observe) => {
    observe({ kind: 'text', messageId: 'reply', mode: 'delta', text: 'Ready! ' });
    await h.check(() => chunks > 0);
    observe({ kind: 'text', messageId: 'reply', mode: 'delta', text: 'All set! ' });
    await delay(200);
    // Barge-in while the deterministic agent is still active. Clear retires the
    // socket immediately; Cleared is recorded only if it arrives before retirement.
    await cascade.connection.clear(); agentDone = true; return { kind: 'complete' };
  } });
  await cascade.speakAgent(driver, { ...input(turn.text), onText() { firstText ??= now(); } }, { generationId: 'reply', select: () => true, admitClause: async () => true });
  h.metrics.auraFirstByteMs = ms(firstAudio - firstText); h.metrics.audioChunks = chunks; h.metrics.audioBytes = bytes;
  assert(clearSent); assert.equal(cascade.aura.active, false);
  const before = chunks; cascade.aura.receive(new Uint8Array(20), 1); assert.equal(chunks, before);
  h.metrics.clearSent = clearSent; h.metrics.clearedObserved = cleared; h.metrics.retiredAudioFenced = true;
}));

test('realtime', { skip: !enabled, timeout: 65000 }, t => probe(t, 'OPENAI_API_KEY', async h => {
  // No automatic model fallback: rejected account/model is qualification evidence.
  const model = process.env.SWITCHBOARD_REALTIME_MODEL ?? 'gpt-realtime-2.1';
  assert(['gpt-realtime-2.1', 'gpt-realtime-2.1-mini'].includes(model)); h.metrics.model = model;
  const ws = await h.connect(`wss://api.openai.com/v1/realtime?model=${model}`, `Bearer ${process.env.OPENAI_API_KEY}`);
  const store = createVoiceTestJournal(initialVoiceState({ sessionId: 'live', conversationId: 'live', principal: 'owner', scope: 'live', authorityRepo: 'host', ownerInstance: 'spark' }, 1, Date.now()));
  let executions = 0; let toolAt; let resultAt; let resultAck; let firstAudio; let firstCaption; let chunks = 0; let captions = 0; let responseDone = 0; let updated = false;
  const bridge = createVoiceToolBridge({ journal: store.journal, fence: 1, authorize: id => id === 'echo', wait: work => work,
    execute: async () => { executions++; return { status: 'completed', effect: 'complete', result: { answer: 'ready' } }; } });
  const base = h.transport(ws);
  const r = createRealtimeConnection({ transport: { get bufferedAmount() { return base.bufferedAmount; }, close: base.close, send: async data => {
    const event = JSON.parse(data);
    if (event.type === 'session.update') {
      event.session.instructions = 'For the first request call run_agent exactly once with requestRef live-grant, agentId echo, request ready. After the tool result, say only Ready.';
    }
    // Force one deterministic call, then prevent any second paid tool turn.
    if (event.type === 'response.create') event.response.tool_choice = event.response.metadata.origin === 'input' ? { type: 'function', name: 'run_agent' } : 'none';
    await base.send(JSON.stringify(event));
  } }, settings: { model, voice: 'marin', maxOutputTokens: 256 }, mode: 'relay', epoch: 1, journal: store.journal, fence: 1,
    clock: { now, utc: () => Date.now() }, maxAudioBytes: 1440000, admitInput: async () => 'accepted',
    onAudio: (_item, _index, pcm) => { firstAudio ??= now(); chunks++; r.drained(pcm.length); },
    onCaption: (_id, text) => { firstCaption ??= now(); captions += text.length; }, onGap: () => h.fail('realtime-gap'), stopRenderer() {},
    prepareResponse: async (turn, responseRef) => { await bridge.grant({ requestRef: 'live-grant', turn, responseRef, epoch: 1, targets: ['echo'] }); },
    onTool: async call => { toolAt = now(); const op = await bridge.invoke(call); assert.equal(op.effect, 'complete'); await r.deliverFunctionOutput(call.callId, op.id, op.result); resultAt = now(); },
  });
  h.receive(ws, async frame => {
    await r.receive(frame);
    if (frame.type === 'session.updated') updated = true;
    if (frame.type === 'input_audio_buffer.committed') { h.metrics.inputCommittedByVad = true; }
    if ((frame.type === 'conversation.item.added' || frame.type === 'conversation.item.created') && frame.item?.type === 'function_call_output') { resultAck ??= now(); h.metrics.functionOutputAckEvent ??= frame.type; }
    if (frame.type === 'response.done') { assert.equal(frame.response.status, 'completed'); responseDone++; }
  });
  h.stage('session-update'); await r.connection.attach(); await h.check(() => updated);
  h.stage('tool-and-audio');
  // A fixed text item supplies the tool request; the audio turn below commits the input.
  await base.send(JSON.stringify({ type: 'conversation.item.create', item: { id: 'live-input', type: 'message', role: 'user', content: [{ type: 'input_text', text: 'Please run the ready tool, then say ready.' }] } }));
  // With server_vad enabled, the provider does not retain silence and rejects a
  // manual commit of an empty buffer, so feed short synthesized speech (Deepgram
  // Aura, in memory) plus trailing silence and let VAD commit the input turn.
  if (!process.env.DEEPGRAM_API_KEY) { h.fail('deepgram-key-missing-for-realtime-input-speech'); throw new Error('live failure'); }
  const tts = await fetch('https://api.deepgram.com/v1/speak?model=aura-2-thalia-en&encoding=linear16&sample_rate=24000&container=none', {
    method: 'POST', headers: { Authorization: 'Token ' + process.env.DEEPGRAM_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: 'Please run the ready tool, then say ready.' }) });
  if (!tts.ok) { h.fail('input-speech-tts-http-' + tts.status); throw new Error('live failure'); }
  const speech = Buffer.concat([Buffer.from(await tts.arrayBuffer()), Buffer.alloc(24000 * 2 * 1.5)]);
  h.metrics.inputSpeechMs = ms(speech.length / 48);
  const start = now();
  const paced = now();
  for (let offset = 0; offset < speech.length; offset += 4800) {
    await r.connection.capture(new Uint8Array(speech.subarray(offset, Math.min(offset + 4800, speech.length))));
    await delay(Math.max(0, paced + Math.min(offset + 4800, speech.length) / 48 - now()));
  }
  await h.check(() => responseDone === 2 && chunks > 0 && captions > 0 && !!resultAck);
  assert.equal(executions, 1);
  h.metrics.firstAudioMs = ms(firstAudio - start); h.metrics.firstTranscriptMs = ms(firstCaption - start);
  h.metrics.toolExecuteAndSendMs = ms(resultAt - toolAt); h.metrics.toolRoundTripMs = ms(resultAck - toolAt);
  h.metrics.audioChunks = chunks; h.metrics.toolExecutions = executions;
}));
