import { voiceDefaults } from '../contracts.js';
import type { VoiceTransport, VoiceCaptureAdmission } from '../contracts.js';
import { withVoiceDeadline } from '../recovery.js';
import type { VoiceScheduler } from '../recovery.js';
import { boundedJson, integer, VoiceAdmissionError, VoiceLeaseLostError } from '../validation.js';
export interface ConfirmedVoiceTurn { id: string; text: string; epoch: number; startSample: number; endSample: number; uncertain: boolean; }
export function createDeepgramStt(options: {
  captureStartSample: number; confirmedRanges: readonly { startSample: number; endSample: number }[];
  schedule?: VoiceScheduler; mode: 'flux' | 'nova-3'; epoch: number; transport: VoiceTransport; now(): number;
  onPartial(text: string): void; onTurn(turn: ConfirmedVoiceTurn): void; onSpeechStart(): void; onGap(reason: string): void;
}) {
  integer(options.epoch, 1); integer(options.captureStartSample);
  if (!Array.isArray(options.confirmedRanges) || options.confirmedRanges.length > 4096) throw new Error('Bounded prior capture ranges required.');
  const ranges = options.confirmedRanges.map(range => ({ startSample: integer(range.startSample), endSample: integer(range.endSample, range.startSample) }));
  let lastSequence = -1;
  const seen = new Set<string>(); let nova: { text: string; start: number; end: number } | null = null; let captured = 0; let aggregate = new Uint8Array(0);
  let aggregateAdmissions: { bytes: number; live: VoiceCaptureAdmission }[] = [];
  const discardRevoked = () => {
    if (aggregateAdmissions.some(a => !a.live())) { aggregate = new Uint8Array(0); aggregateAdmissions = []; }
  };
  const consumeAdmissions = (bytes: number) => {
    while (bytes && aggregateAdmissions.length) {
      const head = aggregateAdmissions[0]!; const consumed = Math.min(bytes, head.bytes); head.bytes -= consumed; bytes -= consumed;
      if (!head.bytes) aggregateAdmissions.shift();
    }
  };
  let failed = false; let pendingBytes = 0;
  let finalizeAt: number | null = null; let utteranceAt: number | null = null; let captureStopped = false; let capUncertain = false;
  function confirm(key: string, text: string, from: number, to: number, uncertain: boolean) {
    if (seen.has(key)) return;
    if (seen.size >= 4096) throw new Error('STT boundary ledger full; rotate at a quiet boundary.');
    seen.add(key); finalizeAt = null; utteranceAt = null;
    const first = integer(options.captureStartSample + from); const last = integer(options.captureStartSample + to);
    if (ranges.some(range => first < range.endSample && last > range.startSample)) { options.onGap('capture-window-overlap'); return; }
    if (ranges.length >= 4096) throw new Error('Capture range ledger full; rotate after durable compaction.');
    ranges.push({ startSample: first, endSample: last });
    options.onTurn({ id: `${options.epoch}:${key}`, text, epoch: options.epoch, startSample: first, endSample: last, uncertain: uncertain || capUncertain || failed });
  }
  function confirmNova(uncertain: boolean): void {
    const candidate = nova; nova = null;
    if (candidate?.text) confirm(`nova:${candidate.start}:${candidate.end}`, candidate.text, candidate.start, candidate.end, uncertain);
  }
  let serial: Promise<unknown> = Promise.resolve();
  function ordered<T>(write: () => Promise<T>): Promise<T> {
    const work = serial.then(() => { if (failed) throw new Error('Replace the failed STT epoch.'); return write(); });
    serial = work.catch(() => {}); return work;
  }
  const actor = {
    async capture(pcm: Uint8Array, admission?: VoiceCaptureAdmission): Promise<void> {
      if (failed) throw new Error('STT write outcome unknown; replace the epoch.');
      if (captureStopped) throw new Error('Utterance cap requires confirmation and a new capture turn.');
      if (!pcm.length || pcm.length % 2 || pendingBytes + aggregate.length + pcm.length > 16000 || options.transport.bufferedAmount > 16000) throw new Error('STT capture pressure.');
      pcm = new Uint8Array(pcm); pendingBytes += pcm.length;
      return ordered(async () => {
      discardRevoked();
      if (admission && !admission()) throw new VoiceAdmissionError('Capture retired before write entry.');
      aggregateAdmissions.push({ bytes: pcm.length, live: admission ?? (() => true) }); captured += pcm.length / 2;
      const combined = new Uint8Array(aggregate.length + pcm.length); combined.set(aggregate); combined.set(pcm, aggregate.length); aggregate = combined;
      const cadence = options.mode === 'flux' ? 2560 : 640;
      while (aggregate.length >= cadence) {
        if (aggregateAdmissions.some(a => !a.live())) { aggregate = new Uint8Array(0); aggregateAdmissions = []; throw new VoiceAdmissionError('Capture retired before write entry.'); }
        const enter = aggregateAdmissions[0]?.live.enter;
        const block = aggregate.slice(0, cadence); aggregate = aggregate.slice(cadence); consumeAdmissions(cadence);
        let entered = false;
        const send = () => { entered = true; return options.transport.send(block); };
        try { await withVoiceDeadline(Promise.resolve(enter ? enter(send) : send()), 2000, options.schedule); } catch (error) { if (!entered && (error instanceof VoiceAdmissionError || error instanceof VoiceLeaseLostError)) { aggregate = new Uint8Array(0); aggregateAdmissions = []; throw error; } failed = true; aggregate = new Uint8Array(0); aggregateAdmissions = []; options.onGap('capture-write-unknown'); throw new Error('STT write outcome unknown.'); } }
      }).finally(() => { pendingBytes -= pcm.length; });
    },
    receive(raw: unknown): void {
      const event = boundedJson(raw, 100000) as Record<string, unknown>;
      if (!event || typeof event !== 'object') throw new TypeError('Invalid STT event.');
      if (options.mode === 'nova-3' && event.type === 'SpeechStarted') { utteranceAt ??= options.now(); options.onSpeechStart(); return; }
      if (options.mode === 'flux' && event.type === 'TurnInfo') {
        const index = integer(event.turn_index as number); const sequence = integer(event.sequence_id as number);
        if (sequence <= lastSequence) return;
        const from = Math.floor((event.audio_window_start as number) * 16000); const to = Math.floor((event.audio_window_end as number) * 16000);
        integer(from); integer(to, from, captured);
        const text = event.transcript; if (typeof text !== 'string' || text.length > 100000) throw new TypeError('Invalid Flux transcript.');
        lastSequence = sequence;
        if (event.event === 'StartOfTurn') { utteranceAt ??= options.now(); options.onSpeechStart(); }
        else if (event.event === 'EndOfTurn') confirm(`flux:${index}`, text, from, to, false);
        else if (event.event === 'Update' || event.event === 'EagerEndOfTurn') options.onPartial(text);

      } else if (options.mode === 'nova-3' && event.type === 'Results') {
        const channel = event.channel as { alternatives?: { transcript?: unknown }[] } | undefined;
        const text = channel?.alternatives?.[0]?.transcript;
        if (typeof text !== 'string') throw new TypeError('Invalid Nova transcript.');
        const from = Math.floor(Number(event.start) * 16000); const end = Math.floor((Number(event.start) + Number(event.duration)) * 16000);
        integer(from); integer(end, from, captured);
        if (event.is_final === true) {
          const key = `segment:${from}:${end}`;
          if (text.trim() && !seen.has(key)) { if (seen.size >= 4096) throw new Error('STT segment ledger full.'); seen.add(key); nova = nova ? { text: `${nova.text} ${text}`.trim(), start: Math.min(nova.start, from), end: Math.max(nova.end, end) } : { text, start: from, end }; }
        } else options.onPartial(text);
        if (nova && nova.text.length > 100000) throw new Error('STT transcript limit.');
        if (event.speech_final === true || (event.from_finalize === true && finalizeAt !== null)) confirmNova(false);
      }
    },
    async finalize(timeoutMs = 2000): Promise<void> {
      integer(timeoutMs, 1, 10000);
      return ordered(async () => {
      discardRevoked();
      const enter = aggregateAdmissions[0]?.live.enter;
      const tail = aggregate; aggregate = new Uint8Array(0); aggregateAdmissions = []; finalizeAt = options.now() + timeoutMs;
      let entered = false;
      const sendTail = () => { entered = true; return options.transport.send(tail); };
      try {
        if (tail.length) await withVoiceDeadline(Promise.resolve(enter ? enter(sendTail) : sendTail()), timeoutMs, options.schedule);
        entered = true;
        await withVoiceDeadline(Promise.resolve(options.transport.send(JSON.stringify({ type: options.mode === 'flux' ? 'ForceEndTurn' : 'Finalize' }))), timeoutMs, options.schedule);
      } catch (error) { if (!entered && (error instanceof VoiceAdmissionError || error instanceof VoiceLeaseLostError)) { finalizeAt = null; if (error instanceof VoiceLeaseLostError) throw error; return; } failed = true; finalizeAt = null; options.onGap('finalization-uncertain'); throw new Error('STT finalization outcome unknown.'); }
      });
    },
    confirmedRanges: () => ranges.map(range => ({ ...range })),
    resumeCapture(): void { if (failed) throw new Error('Replace the failed STT epoch.'); captureStopped = false; capUncertain = false; utteranceAt = null; nova = null; },
    tick(): void {
      if (finalizeAt !== null && options.now() >= finalizeAt) { finalizeAt = null; options.onGap('finalization-uncertain');
        confirmNova(true);
      }
      if (utteranceAt !== null && options.now() >= utteranceAt + voiceDefaults.utteranceMs) { utteranceAt = null; captureStopped = true; capUncertain = true; options.onGap('utterance-cap-confirmation-required');
        void actor.finalize().catch(() => options.onGap('finalization-uncertain')); }
    },
  };
  return actor;
}
