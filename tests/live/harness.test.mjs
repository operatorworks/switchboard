import assert from 'node:assert/strict';
import { regressionTest } from '../voice/fixtures/realtime-regression-register.mjs';
const test = regressionTest(import.meta.url);
import { probe, fetchInputSpeech, realtimeEvidence } from './harness.mjs';

test('missing required credentials skip before invoking probe work', async () => {
  const previous = process.env.DEEPGRAM_API_KEY; delete process.env.DEEPGRAM_API_KEY;
  try {
    let skipped; let called = false;
    await probe({ skip: reason => { skipped = reason; } }, ['DEEPGRAM_API_KEY'], async () => { called = true; });
    assert.equal(called, false); assert.equal(skipped, 'DEEPGRAM_API_KEY missing');
  } finally { if (previous !== undefined) process.env.DEEPGRAM_API_KEY = previous; }
});
test('probe deadline aborts pending HTTP work and reports a local reason', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const previous = process.env.SWITCHBOARD_TEST_KEY; process.env.SWITCHBOARD_TEST_KEY = 'synthetic';
  const lines = []; t.mock.method(console, 'log', line => lines.push(JSON.parse(line)));
  let signal;
  try {
    const work = probe({ name: 'offline' }, ['SWITCHBOARD_TEST_KEY'], async h => {
      signal = h.signal;
      await new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true }));
    });
    const rejected = assert.rejects(work, /Live voice qualification failed/); t.mock.timers.tick(60000); await rejected;
    assert.equal(signal.aborted, true); assert.equal(lines[0].reason, 'total-deadline');
  } finally { if (previous === undefined) delete process.env.SWITCHBOARD_TEST_KEY; else process.env.SWITCHBOARD_TEST_KEY = previous; }
});
test('input speech enforces PCM size, shape, cancellation and HTTP abort signal', async t => {
  const controller = new AbortController(); let cancelled = 0; let observedSignal;
  for (const size of [0, 1, 288002, 2]) {
    t.mock.method(globalThis, 'fetch', async (_url, init) => {
      observedSignal = init.signal;
      return { ok: true, body: new ReadableStream({ start(c) { c.enqueue(new Uint8Array(size)); }, cancel() { cancelled++; } }) };
    });
    // The bounded-size failure must cancel without waiting for end-of-stream.
    if (size > 288000) await assert.rejects(fetchInputSpeech(controller.signal, 'synthetic'), /pcm-invalid/);
    else {
      t.mock.method(globalThis, 'fetch', async (_url, init) => { observedSignal = init.signal; return new Response(new Uint8Array(size)); });
      if (size < 2) await assert.rejects(fetchInputSpeech(controller.signal, 'synthetic'), /pcm-invalid/);
      else assert.equal((await fetchInputSpeech(controller.signal, 'synthetic')).length, 2);
    }
  }
  assert.equal(cancelled, 1); controller.abort(); assert.equal(observedSignal.aborted, true);
});
test('qualification requires audio, captions and completion from the same tool-result response', () => {
  const e = realtimeEvidence(); e.sent({ item: { type: 'function_call_output', call_id: 'call' } });
  e.receive({ type: 'conversation.item.added', item: { type: 'function_call_output', call_id: 'unrelated' } }, 1); assert.equal(e.acknowledgedAt, undefined);
  e.receive({ type: 'conversation.item.added', item: { type: 'function_call_output', call_id: 'call' } }, 5); assert.equal(e.acknowledgedAt, 5);
  e.receive({ type: 'response.created', response: { id: 'first', metadata: { origin: 'input' } } });
  e.receive({ type: 'response.output_audio.delta', response_id: 'first', delta: 'AAA=' }); e.receive({ type: 'response.output_audio_transcript.delta', response_id: 'first', delta: 'Ready' });
  e.sent({ type: 'response.create', response: { metadata: { origin: 'tool-result', input_ref: 'tool-result-call' } } });
  e.receive({ type: 'response.created', response: { id: 'second', metadata: { origin: 'tool-result', input_ref: 'tool-result-call' } } });
  e.receive({ type: 'response.done', response: { id: 'second', status: 'completed' } }); assert.equal(e.complete, false);
  e.receive({ type: 'response.output_audio.delta', response_id: 'second', delta: 'AAA=' }); assert.equal(e.complete, false);
  e.audio('second', 0); e.caption('second', ''); assert.equal(e.complete, false);
  e.audio('second', 2); assert.equal(e.complete, false);
  e.receive({ type: 'response.output_audio_transcript.delta', response_id: 'second', delta: 'Ready' }); assert.equal(e.complete, false);
  e.caption('second', 'Ready'); assert.equal(e.complete, true);
  assert.equal(e.acknowledgedAt, 5);
});

test('input speech failures retain only local redacted reasons in probe reports', async t => {
  const key = process.env.SWITCHBOARD_TEST_KEY; process.env.SWITCHBOARD_TEST_KEY = 'synthetic';
  const lines = []; t.mock.method(console, 'log', line => lines.push(JSON.parse(line)));
  try {
    for (const [reason, response] of [['input-speech-tts-http-401', new Response('private-provider-body', { status: 401 })], ['input-speech-tts-http-503', new Response(new ReadableStream({ start(c) { c.error(new Error('private-provider-body')); } }), { status: 503 })], ['input-speech-pcm-invalid', new Response(new Uint8Array(288002))]]) {
      t.mock.method(globalThis, 'fetch', async () => response);
      await assert.rejects(probe({ name: 'offline' }, ['SWITCHBOARD_TEST_KEY'], h => fetchInputSpeech(h.signal, 'synthetic', h.fail)));
      assert.equal(lines.at(-1).reason, reason); assert(!JSON.stringify(lines).includes('private-provider-body'));
    }
    t.mock.method(AbortSignal, 'timeout', () => AbortSignal.abort(new DOMException('private', 'TimeoutError')));
    t.mock.method(globalThis, 'fetch', async (_url, init) => { init.signal.throwIfAborted(); });
    await assert.rejects(probe({ name: 'offline' }, ['SWITCHBOARD_TEST_KEY'], h => fetchInputSpeech(h.signal, 'synthetic', h.fail)));
    assert.equal(lines.at(-1).reason, 'input-speech-timeout');
  } finally { if (key === undefined) delete process.env.SWITCHBOARD_TEST_KEY; else process.env.SWITCHBOARD_TEST_KEY = key; }
});

test('live cascade passes a stable explicit interruption identity', async () => {
  const { readFile } = await import('node:fs/promises');
  const source = await readFile(new URL('./voice.mjs', import.meta.url), 'utf8');
  const calls = [...source.matchAll(/cascade\.connection\.clear\(([^)]*)\)/g)];
  assert.equal(calls.length, 1); assert.equal(calls[0][1], "'live-cascade-interrupt'");
});
