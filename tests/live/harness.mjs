import { setTimeout as delay } from 'node:timers/promises';
import WebSocket from 'ws';
const now = () => performance.now();

// Only local codes and numeric metrics leave this harness. Never serialize errors,
// frames, headers, socket objects, URLs, transcripts or provider error messages.
export async function probe(t, keys, work) {
  const missing = (Array.isArray(keys) ? keys : [keys]).filter(key => !process.env[key]);
  if (missing.length) { t.skip(`${missing.join(', ')} missing`); return; }
  const sockets = [];
  const controller = new AbortController();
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
  const deadline = setTimeout(() => { fail('total-deadline'); controller.abort(); for (const ws of sockets) { ws.intentionalClose = true; ws.terminate(); } }, 60000);
  try {
    await work({ signal: controller.signal, connect, transport, receive, check, fail, metrics, stage: value => { stage = value; } });
    if (failure) throw new Error('live failure');
    console.log(JSON.stringify({ strategy: t.name, result: 'pass', ...metrics }));
  } catch {
    console.log(JSON.stringify({ strategy: t.name, result: 'fail', stage, reason: failure ?? 'assertion-or-adapter', ...metrics }));
    throw new Error(`Live voice qualification failed at ${stage}; see redacted metrics.`);
  } finally {
    clearTimeout(deadline); controller.abort();
    for (const ws of sockets) { ws.intentionalClose = true; ws.terminate(); }
  }
}

export async function fetchInputSpeech(signal, apiKey) {
  const boundedSignal = AbortSignal.any([signal, AbortSignal.timeout(10000)]);
  const response = await fetch('https://api.deepgram.com/v1/speak?model=aura-2-thalia-en&encoding=linear16&sample_rate=24000&container=none', {
    method: 'POST', signal: boundedSignal,
    headers: { Authorization: 'Token ' + apiKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: 'Please run the ready tool, then say ready.' }) });
  if (!response.ok) { await response.body?.cancel(); throw new Error('input-speech-tts-http-' + response.status); }
  if (!response.body) throw new Error('input-speech-pcm-invalid');
  const reader = response.body.getReader(); const chunks = []; let bytes = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read(); if (done) break;
      bytes += value.byteLength;
      if (bytes > 24000 * 2 * 6) throw new Error('input-speech-pcm-invalid');
      chunks.push(Buffer.from(value));
    }
    if (!bytes || bytes % 2) throw new Error('input-speech-pcm-invalid');
    return Buffer.concat(chunks);
  } finally { await reader.cancel(); reader.releaseLock(); }
}

export function realtimeEvidence() {
  const continuations = new Map(); const outputCalls = new Set();
  let acknowledgedAt;
  return {
    sent(event) { if (event.item?.type === 'function_call_output') outputCalls.add(event.item.call_id); },
    receive(frame, arrivedAt) {
      if ((frame.type === 'conversation.item.added' || frame.type === 'conversation.item.created') && frame.item?.type === 'function_call_output' && outputCalls.has(frame.item.call_id)) acknowledgedAt ??= arrivedAt;
      if (frame.type === 'response.created' && frame.response?.metadata?.origin === 'tool-result') continuations.set(frame.response.id, { audio: 0, captions: 0, completed: false });
      const response = continuations.get(frame.response_id ?? frame.response?.id);
      if (!response) return;
      if (frame.type === 'response.output_audio.delta' && frame.delta) response.audio++;
      if (frame.type === 'response.output_audio_transcript.delta' && frame.delta) response.captions++;
      if (frame.type === 'response.done') response.completed = frame.response.status === 'completed';
    },
    get acknowledgedAt() { return acknowledgedAt; },
    get complete() { return acknowledgedAt !== undefined && [...continuations.values()].some(r => r.audio > 0 && r.captions > 0 && r.completed); },
  };
}
