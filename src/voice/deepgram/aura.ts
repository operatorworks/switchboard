import type { SpeechClause, SpeechPressure, SpeechSink, VoiceTransport } from '../contracts.js';
import { integer } from '../validation.js';
export interface AuraLimits { payloadChars: number; charsPerMinute: number; flushesPerMinute: number; pendingBytes: number; audioBytes: number; }
export const auraDocumentedLimits: AuraLimits = Object.freeze({ payloadChars: 2000, charsPerMinute: 2400, flushesPerMinute: 20, pendingBytes: 100000, audioBytes: 1440000 });
/** No raw binary chunk is a word boundary. This adapter never promotes text attribution. */
export function createAuraSink(options: { transport: VoiceTransport; now(): number; limits: AuraLimits;
  onAudio(pcm: Uint8Array): void; onPressure(reason: string): void; onProcessing(sequence: number): void;
}) {
  for (const n of Object.values(options.limits)) integer(n, 1);
  let transport = options.transport; let epoch = 1;
  const chars: { at: number; count: number }[] = []; const flushes: number[] = [];
  let active = true; let audioBytes = 0; let pending = 0; let written = false; let flushPending = 0;
  function prune() { const cutoff = options.now() - 60000;
    while (chars[0] && chars[0].at <= cutoff) chars.shift();
    while (flushes[0] !== undefined && flushes[0] <= cutoff) flushes.shift();
  }
  async function flush(final: boolean): Promise<SpeechPressure> {
    prune(); if (!active) return 'omitted'; if (!written) return 'accepted';
    // Always retain one rolling slot for turn completion.
    if (flushes.length >= options.limits.flushesPerMinute - (final ? 0 : 1)) { options.onPressure('flush-throttled'); return 'throttled'; }
    flushes.push(options.now()); flushPending++; written = false;
    try { await transport.send(JSON.stringify({ type: 'Flush' })); }
    catch { active = false; throw new Error('Aura flush outcome unknown.'); }
    return 'accepted';
  }
  const sink: SpeechSink = {
    async submitClause(clause: SpeechClause): Promise<SpeechPressure> {
      prune(); if (!active) return 'omitted';
      const size = new TextEncoder().encode(clause.text).length;
      if (size > options.limits.pendingBytes || pending + size > options.limits.pendingBytes) { options.onPressure('text-omitted'); return 'omitted'; }
      const count = Array.from(clause.text).length;
      if (count > options.limits.payloadChars || count + chars.reduce((sum, row) => sum + row.count, 0) > options.limits.charsPerMinute
        || audioBytes >= options.limits.audioBytes || transport.bufferedAmount + size > options.limits.pendingBytes
        || flushes.length >= options.limits.flushesPerMinute - 1) { options.onPressure('synthesis-throttled'); return 'throttled'; }
      pending += size; chars.push({ at: options.now(), count }); written = true;
      try { await transport.send(JSON.stringify({ type: 'Speak', text: clause.text })); }
      catch { active = false; throw new Error('Aura Speak outcome unknown.'); }
      finally { pending -= size; }
      return flush(false);
    },
    finish: () => flush(true),
    async clear() {
      if (!active) return; active = false;
      // Binary audio cannot identify a generation. Retire this socket rather than reuse an ambiguous stream.
      try { await transport.send(JSON.stringify({ type: 'Clear' })); } finally { await transport.close(); }
    },
  };
  return { sink,
    get active() { return active; },
    get epoch() { return epoch; },
    replace(next: VoiceTransport): void {
      if (active) throw new Error('Retire the Aura socket before replacement.');
      transport = next; epoch++; active = true; audioBytes = 0; pending = 0; written = false; flushPending = 0;
    },
    receive(frame: Uint8Array | { type: string; sequence_id?: number }, sourceEpoch = 1): void {
      if (!active || sourceEpoch !== epoch) return;
      if (frame instanceof Uint8Array) {
        if (frame.length % 2 || audioBytes + frame.length > options.limits.audioBytes) { active = false; options.onPressure('audio-overflow'); void transport.close(); return; }
        audioBytes += frame.length; options.onAudio(frame.slice());
      } else if (frame.type === 'Flushed') {
        integer(frame.sequence_id!, 0); if (flushPending < 1) throw new Error('Unmatched Aura Flush acknowledgement.');
        flushPending--; options.onProcessing(frame.sequence_id!);
      } else if (frame.type === 'Error') { active = false; options.onPressure('provider-error'); }
    },
    drained(bytes: number): void { integer(bytes, 0, audioBytes); audioBytes -= bytes; },
  };
}
