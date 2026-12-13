// Standalone AudioWorklet asset. No imports, Node globals or third-party dependencies.
declare const sampleRate: number;
declare const currentTime: number;
declare class AudioWorkletProcessor { readonly port: MessagePort; }
declare function registerProcessor(name: string, processor: typeof AudioWorkletProcessor): void;
class SwitchboardVoiceProcessor extends AudioWorkletProcessor {
  private queue: Int16Array[] = [];
  private queued = 0;
  private position = 0;
  private rendered = 0;
  private generation = '';
  private mediaEpoch = 0;
  private attached = false;
  private stopped = true;
  private finished = false;
  private muted = false;
  private sinceAck = 0;
  private capturePending = 0;
  private captureSample = 0;
  private aecQualified = false;
  constructor() {
    super();
    this.port.onmessage = (e: MessageEvent) => {
      const m = e.data;
      if (m?.kind === 'detach') { this.attached = false; this.queue = []; this.queued = 0; this.stopped = true; }
      else if (m?.kind === 'stop' && !this.stopped && (!m.generation || (m.generation === this.generation && m.mediaEpoch === this.mediaEpoch))) { this.ack('stopped'); this.queue = []; this.queued = 0; this.position = 0; this.stopped = true; }
      else if (m?.kind === 'attach' && Number.isSafeInteger(m.identity?.mediaEpoch) && m.identity.mediaEpoch > this.mediaEpoch) {
        this.queue = []; this.queued = 0; this.position = 0; this.rendered = 0; this.finished = false;
        this.attached = true; this.captureSample = 0; this.aecQualified = m.aecQualified === true;
        this.mediaEpoch = m.identity.mediaEpoch; this.generation = ''; this.stopped = true;
        this.port.postMessage({ kind: 'attached', mediaEpoch: this.mediaEpoch, renderRate: sampleRate });
      } else if (m?.kind === 'generation' && m.mediaEpoch === this.mediaEpoch && typeof m.generation === 'string' && m.generation !== this.generation) {
        this.queue = []; this.queued = 0; this.position = 0; this.rendered = 0; this.finished = false;
        this.generation = m.generation; this.stopped = false;
      } else if (m?.kind === 'audio' && !this.stopped && !this.finished && m.generation === this.generation && m.mediaEpoch === this.mediaEpoch && m.pcm instanceof Int16Array) {
        if (!m.pcm.length || this.queue.length >= 256 || this.queued + m.pcm.length > sampleRate * 2) { this.port.postMessage({ kind: 'gap' }); this.ack('stopped'); this.queue = []; this.queued = 0; this.position = 0; this.stopped = true; }
        else { this.queue.push(m.pcm); this.queued += m.pcm.length; }
      } else if (m?.kind === 'capture-consumed' && Number.isSafeInteger(m.samples) && m.samples >= 0 && m.samples <= this.capturePending) {
        this.capturePending -= m.samples;
      } else if (m?.kind === 'finish' && !this.stopped && !this.finished && m.generation === this.generation && m.mediaEpoch === this.mediaEpoch) { this.finished = true; if (!this.queued) { this.ack('drained'); this.stopped = true; } }
      else if (m?.kind === 'mute') this.muted = m.value === true;
    };
  }
  private ack(status: 'playing' | 'stopped' | 'drained') {
    if (this.generation) this.port.postMessage({ kind: 'ack', generation: this.generation, mediaEpoch: this.mediaEpoch,
      offset: this.rendered, renderRate: sampleRate, status, timestamp: currentTime });
    this.sinceAck = 0;
  }
  process(inputs: Float32Array[][], outputs: Float32Array[][]): boolean {
    let renderedThisBlock = false;
    const output = outputs[0]?.[0];
    if (output) {
      output.fill(0);
      for (let i = 0; i < output.length && !this.stopped; i++) {
        const head = this.queue[0]; if (!head) break;
        renderedThisBlock = true; output[i] = head[this.position++]! / 32768; this.rendered++; this.queued--; this.sinceAck++;
        if (this.position === head.length) { this.queue.shift(); this.position = 0; }
      }
      if (this.sinceAck >= sampleRate / 20 || (this.sinceAck > 0 && !this.queued)) this.ack('playing');
      if (this.finished && !this.queued && !this.stopped) { this.ack('drained'); this.stopped = true; }
    }
    const capture = inputs[0]?.[0];
    const startSample = this.captureSample;
    if (capture && this.attached) this.captureSample += capture.length;
    if (capture && this.attached && !this.muted && (this.aecQualified || (this.queued === 0 && !renderedThisBlock))) {
      if (this.capturePending + capture.length <= sampleRate / 2) {
        this.capturePending += capture.length;
        this.port.postMessage({ kind: 'capture', mediaEpoch: this.mediaEpoch, samples: capture.slice(), outputActive: this.queued > 0 });
      } else {
        this.attached = false;
        this.port.postMessage({ kind: 'capture-gap', mediaEpoch: this.mediaEpoch, startSample, endSample: this.captureSample });
      }
    }
    return true;
  }
}
registerProcessor('switchboard-voice', SwitchboardVoiceProcessor);
