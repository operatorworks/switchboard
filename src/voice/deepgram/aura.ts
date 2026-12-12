import type { SpeechClause, SpeechPressure, SpeechSink, VoiceTransport } from '../contracts.js';
import { withVoiceDeadline } from '../recovery.js';
import type { VoiceScheduler } from '../recovery.js';
import { identifier, integer } from '../validation.js';
export interface AuraLimits { payloadChars: number; charsPerMinute: number; flushesPerMinute: number; pendingBytes: number; audioBytes: number; }
export const auraDocumentedLimits: AuraLimits = Object.freeze({ payloadChars: 2000, charsPerMinute: 2400, flushesPerMinute: 20, pendingBytes: 100000, audioBytes: 1440000 });
interface Group {
  id: string; epoch: number; written: boolean; earlyFlushed: boolean; finishing: boolean;
  done: Promise<SpeechPressure>; resolve(value: SpeechPressure): void; settled: boolean;
}
/** Flush processing boundaries identify coarse groups, never exact text/audio alignment. */
export function createAuraSink(options: { transport: VoiceTransport; now(): number; limits: AuraLimits;
  onAudio(pcm: Uint8Array, group: { groupId: string; epoch: number }): void;
  schedule?: VoiceScheduler;
  onPressure(reason: string): void; onProcessing(sequence: number): void;
}) {
  for (const n of Object.values(options.limits)) integer(n, 1);
  let transport = options.transport; let epoch = 1; let active = true; let group: Group | null = null;
  let audioBytes = 0; let pending = 0; let lastSequence = -1;
  const chars: { at: number; count: number }[] = []; const flushes: number[] = [];
  let processing: Group[] = [];
  function prune() { const cutoff = options.now() - 60000;
    while (chars[0] && chars[0].at <= cutoff) chars.shift();
    while (flushes[0] !== undefined && flushes[0] <= cutoff) flushes.shift();
  }
  function settle(g: Group, value: SpeechPressure) { if (!g.settled) { g.settled = true; g.resolve(value); } }
  function current(g: Group) { return active && g === group && g.epoch === epoch && !g.settled; }
  async function clear(): Promise<void> {
    const prior = transport; const wasActive = active; active = false;
    if (group) settle(group, 'omitted'); processing = [];
    try { if (wasActive) await withVoiceDeadline(Promise.resolve(prior.send(JSON.stringify({ type: 'Clear' }))), 2000, options.schedule); } finally { void Promise.resolve(prior.close()).catch(() => {}); }
  }
  async function flush(g: Group, final: boolean): Promise<SpeechPressure> {
    prune(); if (!current(g)) return 'omitted'; if (!g.written) return 'accepted';
    if (flushes.length >= options.limits.flushesPerMinute - (final ? 0 : 1)) { options.onPressure('flush-throttled'); return 'throttled'; }
    const target = transport; g.written = false; flushes.push(options.now()); processing.push(g);
    try { await withVoiceDeadline(Promise.resolve(target.send(JSON.stringify({ type: 'Flush' }))), 2000, options.schedule); }
    catch { if (current(g)) { active = false; settle(g, 'omitted'); } void Promise.resolve(target.close()).catch(() => {}); throw new Error('Aura flush outcome unknown.'); }
    return current(g) || g.settled ? 'accepted' : 'omitted';
  }
  function sinkFor(g: Group): SpeechSink {
    return {
      async submitClause(clause: SpeechClause): Promise<SpeechPressure> {
        prune(); if (!current(g) || g.finishing) return 'omitted';
        if (typeof clause.text !== 'string' || !clause.text.trim()) throw new TypeError('Empty Aura clause.');
        const size = new TextEncoder().encode(clause.text).length; const count = Array.from(clause.text).length;
        if (size > options.limits.pendingBytes || pending + size > options.limits.pendingBytes) { options.onPressure('text-omitted'); return 'omitted'; }
        if (count > options.limits.payloadChars || count + chars.reduce((sum, row) => sum + row.count, 0) > options.limits.charsPerMinute
          || audioBytes >= options.limits.audioBytes || transport.bufferedAmount + size > options.limits.pendingBytes
          || (!g.earlyFlushed && flushes.length >= options.limits.flushesPerMinute - 1)) { options.onPressure('synthesis-throttled'); return 'throttled'; }
        const target = transport; pending += size; chars.push({ at: options.now(), count }); g.written = true;
        try { await withVoiceDeadline(Promise.resolve(target.send(JSON.stringify({ type: 'Speak', text: clause.text }))), 2000, options.schedule); }
        catch { if (current(g)) { active = false; settle(g, 'omitted'); } void Promise.resolve(target.close()).catch(() => {}); throw new Error('Aura Speak outcome unknown.'); }
        finally { if (g.epoch === epoch) pending -= size; }
        if (!current(g)) return 'omitted';
        if (!g.earlyFlushed) { g.earlyFlushed = true; return flush(g, false); }
        return 'accepted';
      },
      async finish(): Promise<SpeechPressure> {
        if (!current(g)) return g.settled ? g.done : 'omitted';
        if (!g.finishing) {
          g.finishing = true; let pressure: SpeechPressure;
          try { pressure = await flush(g, true); } catch { options.onPressure('flush-boundary-unknown'); return 'omitted'; }
          if (pressure !== 'accepted') { settle(g, pressure); return pressure; }
          if (!processing.includes(g)) settle(g, 'accepted');
        }
        try { return await withVoiceDeadline(g.done, 2000, options.schedule); }
        catch { options.onPressure('flush-boundary-unknown'); void clear().catch(() => {}); return 'omitted'; }

      },
      clear: async () => { if (current(g)) await clear(); },
    };
  }
  return {
    get active() { return active; }, get epoch() { return epoch; }, clear,
    beginGroup(id: string): SpeechSink {
      identifier(id); if (!active || (group && !group.settled)) throw new Error('Aura processing group is unsettled.');
      let resolve!: (value: SpeechPressure) => void; const done = new Promise<SpeechPressure>(r => { resolve = r; });
      group = { id, epoch, written: false, earlyFlushed: false, finishing: false, done, resolve, settled: false };
      return sinkFor(group);
    },
    get sink(): SpeechSink { if (!group) throw new Error('Admit an Aura group first.'); return sinkFor(group); },
    replace(next: VoiceTransport): void {
      if (active) throw new Error('Retire Aura before replacement.'); transport = next; epoch++; active = true; audioBytes = 0; pending = 0; processing = []; group = null; lastSequence = -1;
    },
    receive(frame: Uint8Array | { type: string; sequence_id?: number }, sourceEpoch = 1): void {
      if (!active || sourceEpoch !== epoch || !group || group.settled) return;
      if (frame instanceof Uint8Array) {
        if (frame.length % 2 || audioBytes + frame.length > options.limits.audioBytes) { options.onPressure('audio-overflow'); void clear().catch(() => {}); return; }
        audioBytes += frame.length; options.onAudio(frame.slice(), { groupId: group.id, epoch });
      } else if (frame.type === 'Flushed') {
        integer(frame.sequence_id!, 0); if (frame.sequence_id! <= lastSequence) return; const completed = processing.shift();
        if (!completed) throw new Error('Unmatched Aura processing boundary.');
        lastSequence = frame.sequence_id!; options.onProcessing(lastSequence);
        if (completed.finishing && !completed.written && !processing.includes(completed)) settle(completed, 'accepted');
      } else if (frame.type === 'Error') { options.onPressure('provider-error'); void clear().catch(() => {}); }
    },
    drained(bytes: number, sourceEpoch = 1): void { if (sourceEpoch !== epoch) return; integer(bytes, 0, audioBytes); audioBytes -= bytes; },
  };
}
