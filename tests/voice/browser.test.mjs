import './fixtures/source-loader.mjs';
import './fixtures/offline.mjs';
import assert from 'node:assert/strict';
import { readControlledWorklet } from './fixtures/source-loader.mjs';
import vm from 'node:vm';
import test from 'node:test';
const { VoiceResampler, createBrowserVoiceClient } = await import('../../dist/voice/browser/index.js');
test('streaming resampler preserves input mapping across frame splits', () => {
  const input = Float32Array.from({ length: 960 }, (_, i) => Math.sin(i / 20));
  const whole = new VoiceResampler(48000, 16000).process(input);
  const streaming = new VoiceResampler(48000, 16000);
  const a = streaming.process(input.slice(0, 480)); const b = streaming.process(input.slice(480));
  assert.deepEqual(Int16Array.from([...a, ...b]), whole); assert.equal(whole.length, 320);
});
test('worklet consumes actual samples, emits final ACK and rejects audio after fence', () => {
  let Processor; const messages = []; const port = { onmessage: null, postMessage: e => messages.push(e) };
  const context = { AudioWorkletProcessor: class { port = port; }, registerProcessor: (_name, cls) => { Processor = cls; }, sampleRate: 48000, currentTime: 0, Int16Array, Float32Array };
  vm.runInNewContext(readControlledWorklet(new URL('../../dist/voice/browser/worklet.js', import.meta.url)).replace('export {};', ''), context);
  const p = new Processor(); const send = data => port.onmessage({ data });
  send({ kind: 'attach', identity: { mediaEpoch: 1 } }); send({ kind: 'generation', generation: 'g', mediaEpoch: 1 }); send({ kind: 'audio', generation: 'g', mediaEpoch: 1, pcm: new Int16Array(4800).fill(1000) });
  p.process([], [[new Float32Array(2400)]]); assert.equal(messages.find(e => e.kind === 'ack').offset, 2400);
  send({ kind: 'stop' }); send({ kind: 'audio', generation: 'g', mediaEpoch: 1, pcm: new Int16Array(128).fill(1000) });
  const out = new Float32Array(128); p.process([], [[out]]); assert(out.every(n => n === 0)); assert.equal(messages.at(-1).status, 'stopped');
});
test('browser port enforces half duplex, local stop and two-second aggregate queue', () => {
  const sent = []; let listener; let capture = 0; const acks = [];
  const port = { postMessage: e => sent.push(e), addEventListener: (_k, cb) => { listener = cb; }, removeEventListener() {}, start() {} };
  const client = createBrowserVoiceClient({ port, onAck: e => acks.push(e), onCapture: () => { capture++; }, onGap() {}, now: () => 0, deviceRate: 48000, inputRate: 16000, aecQualified: false });
  client.attach({ rendererId: 'sink', rendererLease: 1, mediaEpoch: 1, generation: 'g' });
  assert(client.enqueue(new Int16Array(96000), 'g')); assert.equal(client.enqueue(new Int16Array(1), 'g'), false);
  listener({ data: { kind: 'capture', mediaEpoch: 1, samples: new Float32Array(128) } }); assert.equal(capture, 0);
  client.interrupt(); assert.equal(sent.at(-1).kind, 'stop');
  listener({ data: { kind: 'capture', mediaEpoch: 1, samples: new Float32Array(128) } }); assert.equal(capture, 1);
  assert.equal(client.enqueue(new Int16Array(1), 'old'), false); client.close();
});
