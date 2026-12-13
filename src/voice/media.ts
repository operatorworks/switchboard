import { boundedJson, integer, identifier } from './validation.js';
export interface VoiceFrameHeader {
  version: 1; direction: 'capture' | 'output'; stream: string; fence: number; mediaEpoch: number;
  sequence: number; generation: string; rate: number; channels: 1; samples: number;
  start: number; domain: 'device-capture' | 'provider-input' | 'provider-output' | 'renderer-output';
}
const prefix = 4;
function validate(h: VoiceFrameHeader, bytes: number): void {
  if (h.version !== 1 || !['capture', 'output'].includes(h.direction) || h.channels !== 1
    || !['device-capture', 'provider-input', 'provider-output', 'renderer-output'].includes(h.domain)) throw new TypeError('Invalid voice frame.');
  identifier(h.stream); identifier(h.generation); integer(h.fence, 1); integer(h.mediaEpoch, 1);
  integer(h.sequence, 0, 0xfffffffe); // Reopen with a new stream before sequence exhaustion.
  integer(h.rate, 8000, 192000); integer(h.samples, 1, h.rate / 2); integer(h.start);
  integer(h.start + h.samples);
  if (bytes !== h.samples * 2) throw new TypeError('PCM length does not match frame.');
}
export function encodeVoiceFrame(header: VoiceFrameHeader, pcm: Uint8Array): Uint8Array {
  const h = boundedJson(header, 2048); validate(h, pcm.byteLength);
  const encoded = new TextEncoder().encode(JSON.stringify(h));
  const result = new Uint8Array(prefix + encoded.length + pcm.length);
  new DataView(result.buffer).setUint32(0, encoded.length); result.set(encoded, prefix); result.set(pcm, prefix + encoded.length);
  return result;
}
export function decodeVoiceFrame(bytes: Uint8Array, expected: Pick<VoiceFrameHeader, 'rate' | 'direction' | 'fence' | 'mediaEpoch'>): { header: VoiceFrameHeader; pcm: Uint8Array } {
  if (bytes.length < prefix || bytes.length > 194052) throw new TypeError('Voice frame length rejected.');
  const length = new DataView(bytes.buffer, bytes.byteOffset, prefix).getUint32(0);
  if (length < 2 || length > 2048 || prefix + length > bytes.length) throw new TypeError('Invalid voice header length.');
  const header = boundedJson(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(prefix, prefix + length))) as VoiceFrameHeader, 2048);
  validate(header, bytes.length - prefix - length);
  for (const key of ['rate', 'direction', 'fence', 'mediaEpoch'] as const) if (header[key] !== expected[key]) throw new Error('Stale or unnegotiated voice frame.');
  return { header, pcm: new Uint8Array(bytes.subarray(prefix + length)) };
}
/** Explicit byte and time admission; the caller exposes a gap if admission fails. */
export class AudioQueue {
  private chunks: Uint8Array[] = [];
  bytes = 0;
  constructor(readonly rate: number, readonly maxMs: number, readonly maxBytes: number) {
    integer(rate, 8000, 192000); integer(maxMs, 1); integer(maxBytes, 2);
  }
  push(pcm: Uint8Array, bufferedAmount = 0): boolean {
    integer(bufferedAmount);
    if (!pcm.length || this.chunks.length >= 256 || pcm.length % 2 || this.bytes + pcm.length + bufferedAmount > this.maxBytes
      || (this.bytes + pcm.length + bufferedAmount) / 2 / this.rate * 1000 > this.maxMs) return false;
    this.chunks.push(new Uint8Array(pcm)); this.bytes += pcm.length; return true;
  }
  shift(maxSamples = Number.MAX_SAFE_INTEGER): Uint8Array | undefined {
    integer(maxSamples, 1);
    const chunk = this.chunks.shift(); if (!chunk) return undefined;
    const take = Math.min(chunk.length, maxSamples * 2);
    this.bytes -= take;
    if (take < chunk.length) this.chunks.unshift(chunk.slice(take));
    return chunk.slice(0, take);
  }
  clear(): void { this.chunks = []; this.bytes = 0; }
}
export function clockOffset(sent: number, remote: number, received: number): { offset: number; uncertainty: number } {
  if (![sent, remote, received].every(Number.isFinite) || received < sent) throw new TypeError('Invalid clock exchange.');
  return { offset: remote - (sent + received) / 2, uncertainty: (received - sent) / 2 };
}
