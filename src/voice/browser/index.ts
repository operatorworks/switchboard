/** Framework-free browser capture/renderer client. Host owns authentication and all effectful controls. */
export interface BrowserVoiceIdentity { rendererId: string; rendererLease: number; mediaEpoch: number; generation: string; }
export interface BrowserPlayedAck extends BrowserVoiceIdentity { offset: number; renderRate: number; status: 'playing' | 'stopped' | 'drained'; evidence: 'sample-rendered'; clockDomain: string; timestamp: number; }
export const voiceWorkletUrl = new URL('./worklet.js', import.meta.url);
/** Streaming linear resampler with an absolute input cursor, including cross-frame interpolation. */
export class VoiceResampler {
  private input = new Float32Array(0);
  private base = 0;
  private next = 0;
  constructor(readonly inputRate: number, readonly outputRate: number) {
    if (![inputRate, outputRate].every(n => Number.isSafeInteger(n) && n >= 8000 && n <= 192000)) throw new TypeError('Invalid resampling rates.');
  }
  process(samples: Float32Array): Int16Array {
    if (samples.length > this.inputRate / 2 || samples.some(n => !Number.isFinite(n))) throw new TypeError('Invalid capture block.');
    const combined = new Float32Array(this.input.length + samples.length); combined.set(this.input); combined.set(samples, this.input.length);
    const values: number[] = []; const step = this.inputRate / this.outputRate;
    while (this.next + 1 < this.base + combined.length) {
      const position = this.next - this.base; const i = Math.floor(position); const fraction = position - i;
      const value = combined[i]! * (1 - fraction) + combined[i + 1]! * fraction;
      values.push(Math.round(Math.max(-1, Math.min(1, value)) * 32767)); this.next += step;
    }
    const drop = Math.min(combined.length, Math.floor(this.next - this.base)); this.input = combined.slice(drop); this.base += drop;
    return Int16Array.from(values);
  }
}
export function createBrowserVoiceClient(options: {
  port: Pick<MessagePort, 'postMessage' | 'addEventListener' | 'removeEventListener' | 'start'>;
  /** Capture offsets count admitted PCM at inputRate; overflow ranges count every attached input sample at deviceRate. */
  onAck(ack: BrowserPlayedAck): void; onCapture(samples: Int16Array, startSample: number, source: Omit<BrowserVoiceIdentity, 'generation'>): void;
  onGap(reason: string, range?: { mediaEpoch: number; startSample: number; endSample: number; domain: 'device-capture' }): void; now(): number; deviceRate: number; inputRate: 16000 | 24000;
  aecQualified: boolean;
}) {
  let resampler = new VoiceResampler(options.deviceRate, options.inputRate);
  type Generation = { identity: BrowserVoiceIdentity; issued: number; offset: number;
    pendingEnds: number[]; released: boolean; status: BrowserPlayedAck['status']; retiredAt: number | null };
  const generations = new Map<string, Generation>(); const seen = new Set<string>();
  let current: Generation | null = null; let attachment: Omit<BrowserVoiceIdentity, 'generation'> | null = null;
  let muted = false; let speaking = false; let allowed = false; let startSample = 0;
  let closedAt: number | null = null; let epoch = 0;
  function prune() {
    const retired = [...generations.values()].filter(g => g.retiredAt !== null);
    for (const [index, g] of retired.entries()) if (g.released && (options.now() - g.retiredAt! > 30000 || index < retired.length - 64)) generations.delete(g.identity.generation);
    if (closedAt !== null && (options.now() - closedAt >= 30000 || [...generations.values()].every(g => g.status !== 'playing'))) {
      options.port.removeEventListener('message', listener as EventListener);
    }
  }
  const listener = (event: MessageEvent) => {
    const e = event.data; prune();
    if (e?.kind === 'ack') {
      const g = generations.get(e.generation);
      if (!g || e.mediaEpoch !== g.identity.mediaEpoch) return;
      if (e.renderRate !== options.deviceRate) { allowed = false; attachment = null; stop(); options.onGap('worklet-rate-mismatch'); return; }
      if (!Number.isSafeInteger(e.offset) || e.offset < 0 || e.offset > g.issued
        || !['playing', 'stopped', 'drained'].includes(e.status) || (e.status === 'drained' && e.offset !== g.issued)) { options.onGap('invalid-worklet-ack'); return; }
      if (e.status !== 'playing') g.released = true;
      g.pendingEnds = g.pendingEnds.filter(end => end > e.offset);
      g.offset = Math.max(g.offset, e.offset); if (g.status === 'playing') g.status = e.status;
      if (g === current) { speaking = g.status === 'playing' && g.offset < g.issued; }
      options.onAck({ ...g.identity, offset: g.offset, renderRate: options.deviceRate, status: g.status,
        evidence: 'sample-rendered', clockDomain: `renderer:${g.identity.rendererId}`, timestamp: options.now() });
      prune();
    } else if (e?.kind === 'capture' && e.samples instanceof Float32Array) {
      try { if (closedAt === null && attachment && e.mediaEpoch === attachment.mediaEpoch && !muted && (options.aecQualified || (!speaking && e.outputActive !== true))) {
        const pcm = resampler.process(e.samples); options.onCapture(pcm, startSample, { ...attachment }); startSample += pcm.length;
      } } finally { options.port.postMessage({ kind: 'capture-consumed', samples: e.samples.length }); }
    } else if (e?.kind === 'attached') {
      if (attachment && e.mediaEpoch === attachment.mediaEpoch && e.renderRate !== options.deviceRate) { stop(); attachment = null; options.onGap('worklet-rate-mismatch'); }
    } else if (e?.kind === 'capture-gap' && attachment && e.mediaEpoch === attachment.mediaEpoch) {
      attachment = null; stop(); resampler = new VoiceResampler(options.deviceRate, options.inputRate);
      options.onGap('capture-overflow-replace-media', { mediaEpoch: e.mediaEpoch, startSample: e.startSample, endSample: e.endSample, domain: 'device-capture' });
    } else if (e?.kind === 'gap') options.onGap('worklet-overflow');
  };
  options.port.addEventListener('message', listener as EventListener); options.port.start();
  function stop() {
    allowed = false; speaking = false;
    if (current) options.port.postMessage({ kind: 'stop', generation: current.identity.generation, mediaEpoch: current.identity.mediaEpoch });
  }
  function begin(generation: string) {
    if (closedAt !== null || !attachment || !/^[A-Za-z0-9_.:/-]{1,256}$/.test(generation) || seen.has(generation) || seen.size >= 4096) throw new Error('Invalid or reused renderer generation.');
    stop(); if (current) current.retiredAt = options.now();
    current = { identity: { ...attachment, generation }, issued: 0, offset: 0, pendingEnds: [], released: false, status: 'playing', retiredAt: null };
    generations.set(generation, current); seen.add(generation); allowed = true;
    options.port.postMessage({ kind: 'generation', generation, mediaEpoch: attachment.mediaEpoch }); prune();
  }
  return {
    attach(next: BrowserVoiceIdentity) {
      if (closedAt !== null || !Number.isSafeInteger(next.mediaEpoch) || next.mediaEpoch <= epoch
        || !Number.isSafeInteger(next.rendererLease) || next.rendererLease < 1 || !/^[A-Za-z0-9_.:/-]{1,256}$/.test(next.rendererId)) throw new Error('Stale browser voice attachment.');
      stop(); if (current) current.retiredAt = options.now(); current = null;
      resampler = new VoiceResampler(options.deviceRate, options.inputRate); startSample = 0;
      epoch = next.mediaEpoch; attachment = { rendererId: next.rendererId, rendererLease: next.rendererLease, mediaEpoch: epoch };
      options.port.postMessage({ kind: 'attach', identity: attachment, aecQualified: options.aecQualified }); begin(next.generation);
    },
    beginGeneration: begin,
    enqueue(pcm: Int16Array, generation: string): boolean {
      if (closedAt !== null || !allowed || !current || current.status !== 'playing' || current.released || !pcm.length || [...generations.values()].reduce((n, g) => n + (g.released ? 0 : g.pendingEnds.length), 0) >= 256 || generation !== current.identity.generation
        || pcm.length > options.deviceRate * 2 || [...generations.values()].reduce((n, g) => n + (g.released ? 0 : g.issued - g.offset), 0) + pcm.length > options.deviceRate * 2) return false;
      current.issued += pcm.length; current.pendingEnds.push(current.issued); speaking = true;
      options.port.postMessage({ kind: 'audio', generation, mediaEpoch: current.identity.mediaEpoch, pcm: pcm.slice() }); return true;
    },
    finish() { allowed = false; if (current) options.port.postMessage({ kind: 'finish', generation: current.identity.generation, mediaEpoch: current.identity.mediaEpoch }); },
    interrupt: stop,
    mute(value: boolean) { muted = value; options.port.postMessage({ kind: 'mute', value }); },
    disconnect() { stop(); if (current) current.retiredAt = options.now(); current = null; attachment = null; options.port.postMessage({ kind: 'detach' }); },
    close() { stop(); if (current) current.retiredAt = options.now(); current = null; attachment = null; options.port.postMessage({ kind: 'detach' }); closedAt = options.now(); },
    tick: prune,
  };
}
/** Request AEC; callers inspect actual track settings and keep half duplex until profile qualification. */
export async function captureVoiceMicrophone(devices: Pick<MediaDevices, 'getUserMedia'>): Promise<MediaStream> {
  return devices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false });
}
const remoteOwners = new WeakMap<HTMLMediaElement, object>();
/** WebRTC remote output stays detached after interrupt until a new owned peer is installed. */
export function createRealtimeRemoteSink(element: HTMLMediaElement) {
  let retired = false; const owner = {};
  return {
    attach(stream: MediaStream) { if (retired) throw new Error('Retired WebRTC sink requires a new peer/track epoch.'); remoteOwners.set(element, owner); element.srcObject = stream; element.muted = false; },
    stop() {
      if (retired) return; retired = true;
      if (remoteOwners.get(element) !== owner) return;
      remoteOwners.delete(element); element.muted = true; element.pause(); element.srcObject = null;
    },
  };
}
/** Client performs media/SDP only. Host exchange owns keys, call identity, response admission and tools. */
export async function connectRealtimeWebRtc(options: {
  createPeer(): RTCPeerConnection; microphone: MediaStream; sink: HTMLMediaElement;
  exchange(offer: string): Promise<string>; onEvent(event: unknown): void;
}) {
  const peer = options.createPeer(); const output = createRealtimeRemoteSink(options.sink);
  const channel = peer.createDataChannel('oai-events');
  channel.addEventListener('message', e => {
    if (typeof e.data !== 'string' || e.data.length > 256000) return;
    try { options.onEvent(JSON.parse(e.data)); } catch { /* Browser notifications never authorize tool execution. */ }
  });
  peer.addEventListener('track', e => { const stream = e.streams[0]; if (stream) output.attach(stream); });
  for (const track of options.microphone.getAudioTracks()) peer.addTrack(track, options.microphone);
  try {
    const offer = await peer.createOffer();
    if (!offer.sdp || offer.sdp.length > 100000) throw new Error('Invalid WebRTC offer.');
    await peer.setLocalDescription(offer);
    const answer = await options.exchange(offer.sdp);
    if (!answer.startsWith('v=0') || answer.length > 100000) throw new Error('Invalid WebRTC answer.');
    await peer.setRemoteDescription({ type: 'answer', sdp: answer });
  } catch (error) { output.stop(); channel.close(); peer.close(); throw error; }
  let explicitlyMuted = false;
  return {
    gateMicrophone(muted: boolean) { explicitlyMuted = muted; for (const track of options.microphone.getAudioTracks()) track.enabled = !muted; },
    interrupt() { output.stop(); for (const track of options.microphone.getAudioTracks()) track.enabled = !explicitlyMuted; },
    close() { output.stop(); channel.close(); peer.close(); },
  };
}
