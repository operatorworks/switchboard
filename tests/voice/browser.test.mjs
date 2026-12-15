import './fixtures/source-loader.mjs';
import './fixtures/offline.mjs';
import assert from 'node:assert/strict';
import { readControlledWorklet } from './fixtures/source-loader.mjs';
import vm from 'node:vm';
import { regressionTest } from './fixtures/realtime-regression-register.mjs';
const test = regressionTest(import.meta.url);
const { VoiceResampler, createBrowserVoiceClient } = await import('@operatorworks/switchboard/voice/browser');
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
  vm.runInNewContext(readControlledWorklet().replace('export {};', ''), context);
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

test('worklet terminal receipts are emitted once across stop, finish and the next quantum', () => {
  let Processor; const messages = []; const port = { onmessage: null, postMessage: e => messages.push(e) };
  vm.runInNewContext(readControlledWorklet().replace('export {};', ''), { AudioWorkletProcessor: class { port = port; }, registerProcessor: (_n, cls) => { Processor = cls; }, sampleRate: 24000, currentTime: 0, Int16Array, Float32Array });
  const p = new Processor(); const send = data => port.onmessage({ data });
  send({ kind: 'attach', identity: { mediaEpoch: 1 } });
  for (const interrupted of [false, true]) {
    const generation = interrupted ? 'interrupted' : 'drained'; const identity = { generation, mediaEpoch: 1 };
    send({ kind: 'generation', ...identity }); send({ kind: 'audio', ...identity, pcm: new Int16Array(128) });
    if (interrupted) send({ kind: 'stop', ...identity }); else p.process([], [[new Float32Array(128)]]);
    send({ kind: 'finish', ...identity }); p.process([], [[new Float32Array(128)]]); send({ kind: 'stop', ...identity }); send({ kind: 'finish', ...identity });
    const terminal = messages.filter(e => e.kind === 'ack' && e.generation === generation && e.status !== 'playing');
    assert.equal(terminal.length, 1); assert.equal(terminal[0].status, interrupted ? 'stopped' : 'drained');
  }
});
test('capture overflow reports the discarded device range and fences capture until a new attachment', () => {
  let Processor; let listener; const gaps = []; const captures = []; const messages = [];
  const port = { onmessage: null, postMessage: data => { messages.push(data); listener?.({ data }); } };
  vm.runInNewContext(readControlledWorklet().replace('export {};', ''), { AudioWorkletProcessor: class { port = port; }, registerProcessor: (_n, cls) => { Processor = cls; }, sampleRate: 24000, currentTime: 0, Int16Array, Float32Array });
  const p = new Processor();
  const client = createBrowserVoiceClient({ port: { postMessage: data => { if (data.kind !== 'capture-consumed') port.onmessage({ data }); }, addEventListener: (_n, cb) => { listener = cb; }, removeEventListener() {}, start() {} }, onCapture: (...args) => captures.push(args), onAck() {}, onGap: (...args) => gaps.push(args), now: () => 0, deviceRate: 24000, inputRate: 16000, aecQualified: false });
  client.attach({ rendererId: 'sink', rendererLease: 1, mediaEpoch: 1, generation: 'g' });
  client.mute(true);
  for (let i = 0; i < 10; i++) p.process([[new Float32Array(128)]], [[new Float32Array(128)]]);
  client.mute(false);
  assert(client.enqueue(new Int16Array(256), 'g'));
  for (let i = 0; i < 2; i++) p.process([[new Float32Array(128)]], [[new Float32Array(128)]]);
  for (let i = 0; i < 95; i++) p.process([[new Float32Array(128)]], [[new Float32Array(128)]]);
  assert.deepEqual(gaps, [['capture-overflow-replace-media', { mediaEpoch: 1, startSample: 13440, endSample: 13568, domain: 'device-capture' }]]);
  const count = captures.length; p.process([[new Float32Array(128)]], [[new Float32Array(128)]]); assert.equal(captures.length, count);
  // Pending messages can drain, but only a new media identity reauthorizes capture.
  port.onmessage({ data: { kind: 'capture-consumed', samples: 11904 } });
  client.attach({ rendererId: 'sink', rendererLease: 2, mediaEpoch: 2, generation: 'next' });
  p.process([[new Float32Array(128)]], [[new Float32Array(128)]]); assert.equal(captures.at(-1)[1], 0);
});
