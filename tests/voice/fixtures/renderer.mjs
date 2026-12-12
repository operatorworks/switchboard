import vm from 'node:vm';
import { readControlledWorklet } from './source-loader.mjs';
export function voiceRenderer(createClient, { rate = 24000, onAck = () => {}, onCapture = () => {} } = {}) {
  let Processor; let receive; const sent = []; const acks = [];
  const workletPort = { onmessage: null, postMessage: data => receive?.({ data }) };
  vm.runInNewContext(readControlledWorklet(new URL('../../../node_modules/@operatorworks/switchboard/dist/voice/browser/worklet.js', import.meta.url)).replace('export {};', ''), {
    AudioWorkletProcessor: class { port = workletPort; }, registerProcessor: (_name, value) => { Processor = value; },
    sampleRate: rate, currentTime: 0, Int16Array, Float32Array,
  });
  const worklet = new Processor();
  const client = createClient({ port: { postMessage: data => { sent.push(data); workletPort.onmessage({ data }); }, addEventListener: (_kind, callback) => { receive = callback; }, removeEventListener() {}, start() {} },
    deviceRate: rate, inputRate: 16000, aecQualified: false, now: () => 0,
    onAck: ack => { acks.push(ack); onAck(ack); }, onCapture, onGap() {} });
  return { client, acks, sent,
    pump(samples, capture) { const output = new Float32Array(samples); worklet.process(capture ? [[capture]] : [], [[output]]); return output; },
  };
}
