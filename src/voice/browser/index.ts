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
  onAck(ack: BrowserPlayedAck): void; onCapture(samples: Int16Array, startSample: number): void;
  onGap(reason: string): void; now(): number; deviceRate: number; inputRate: 16000 | 24000;
  aecQualified: boolean;
}) {
  const resampler = new VoiceResampler(options.deviceRate, options.inputRate);
  let identity: BrowserVoiceIdentity | null = null; let muted = false; let speaking = false; let startSample = 0; let closed = false;
  let issued = 0; let offset = 0; let epoch = 0; let pendingEnds: number[] = [];
  const seenGenerations = new Set<string>();
  const listener = (event: MessageEvent) => {
    const e = event.data;
    if (e?.kind === 'ack' && identity && e.generation === identity.generation && e.mediaEpoch === identity.mediaEpoch) {
      if (!Number.isSafeInteger(e.offset) || e.offset < offset || e.offset > issued || !['playing', 'stopped', 'drained'].includes(e.status)) { options.onGap('invalid-worklet-ack'); return; }
      offset = e.offset; pendingEnds = pendingEnds.filter(end => end > offset); speaking = e.status === 'playing';
      options.onAck({ ...identity, offset, renderRate: options.deviceRate, status: e.status, evidence: 'sample-rendered', clockDomain: `renderer:${identity.rendererId}`, timestamp: options.now() });
    } else if (e?.kind === 'capture' && e.samples instanceof Float32Array) {
      try { if (!closed && !muted && (options.aecQualified || (!speaking && e.outputActive !== true))) {
        const pcm = resampler.process(e.samples); options.onCapture(pcm, startSample); startSample += pcm.length;
      } } finally { options.port.postMessage({ kind: 'capture-consumed', samples: e.samples.length }); }
    } else if (e?.kind === 'gap') options.onGap('worklet-overflow');
  };
  options.port.addEventListener('message', listener as EventListener); options.port.start();
  function stop() { speaking = false; options.port.postMessage({ kind: 'stop' }); }
  return {
    attach(next: BrowserVoiceIdentity) {
      if (closed || !Number.isSafeInteger(next.mediaEpoch) || next.mediaEpoch <= epoch || !Number.isSafeInteger(next.rendererLease) || next.rendererLease < 1
        || !/^[A-Za-z0-9_.:/-]{1,256}$/.test(next.rendererId) || !/^[A-Za-z0-9_.:/-]{1,256}$/.test(next.generation) || seenGenerations.has(next.generation)) throw new Error('Stale browser voice attachment.');
      stop(); epoch = next.mediaEpoch; identity = { ...next }; issued = 0; offset = 0; pendingEnds = []; seenGenerations.add(next.generation);
      if (seenGenerations.size > 4096) throw new Error('Renderer generation limit; start a new session.');
      options.port.postMessage({ kind: 'attach', identity, aecQualified: options.aecQualified });
    },
    enqueue(pcm: Int16Array, generation: string): boolean {
      if (closed || !identity || !pcm.length || pendingEnds.length >= 256 || generation !== identity.generation || pcm.length > options.deviceRate * 2 || issued - offset + pcm.length > options.deviceRate * 2) return false;
      issued += pcm.length; pendingEnds.push(issued); speaking = true;
      options.port.postMessage({ kind: 'audio', generation, mediaEpoch: identity.mediaEpoch, pcm: pcm.slice() }); return true;
    },
    finish() { options.port.postMessage({ kind: 'finish' }); },
    interrupt: stop,
    mute(value: boolean) { muted = value; options.port.postMessage({ kind: 'mute', value }); },
    disconnect() { stop(); identity = null; },
    close() { stop(); closed = true; options.port.removeEventListener('message', listener as EventListener); identity = null; },
  };
}
/** Request AEC; callers inspect actual track settings and keep half duplex until profile qualification. */
export async function captureVoiceMicrophone(devices: Pick<MediaDevices, 'getUserMedia'>): Promise<MediaStream> {
  return devices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false });
}
/** WebRTC remote output stays detached after interrupt until a new owned peer is installed. */
export function createRealtimeRemoteSink(element: HTMLMediaElement) {
  let retired = false;
  return {
    attach(stream: MediaStream) { if (retired) throw new Error('Retired WebRTC sink requires a new peer/track epoch.'); element.srcObject = stream; element.muted = false; },
    stop() { element.muted = true; element.pause(); element.srcObject = null; retired = true; },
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
  return {
    gateMicrophone(muted: boolean) { for (const track of options.microphone.getAudioTracks()) track.enabled = !muted; },
    interrupt() { output.stop(); for (const track of options.microphone.getAudioTracks()) track.enabled = true; },
    close() { output.stop(); channel.close(); peer.close(); },
  };
}
