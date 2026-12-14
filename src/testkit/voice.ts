import type { VoiceReadState } from '../voice/contracts.js';
import type { PlayedAck, VoiceCommit, VoiceEnvelope, VoiceEvent, VoiceJournal, VoiceState } from '../voice/index.js';
import { applyVoicePlayedAck, VoiceLeaseLostError, VoiceJournalNotificationLostError, copyVoiceJson as boundedJson, voiceInteger as integer } from '../voice/index.js';
/** Serializable fake atomic store. Not a durable database or lease service. */
export function createVoiceTestJournal(initial: VoiceState, maxBytes = 1000000) {
  let state = boundedJson(initial, maxBytes);
  let snapshot: VoiceState | null = initial.sequence > 0 ? boundedJson(initial, maxBytes) : null;
  let envelopes: VoiceEnvelope[] = [];
  let fault: 'before-commit' | 'after-commit' | 'ack' | 'compact' | null = null;
  let tail: Promise<unknown> = Promise.resolve();
  function encode(events: VoiceEvent[], s: VoiceState): VoiceEnvelope[] {
    return events.map(e => ({ sequence: ++s.sequence, sourceKey: 'operatorworks.voice@1', runId: s.descriptor.sessionId,
      event: { type: 'CUSTOM', name: e.kind, value: { namespace: 'operatorworks.voice', schemaVersion: '1', publicPayload: e.data } } }));
  }
  function readOnly(current: VoiceState): VoiceReadState {
    const copy = boundedJson(current, maxBytes);
    function freeze(value: unknown): void {
      if (!value || typeof value !== 'object') return;
      for (const child of Object.values(value)) freeze(child);
      Object.freeze(value);
    }
    freeze(copy); return copy;
  }
  function atomic<T>(fence: number, reduce: (s: VoiceState) => VoiceCommit<T>, ack = false, admit?: (current: VoiceReadState, candidate: VoiceReadState) => void): Promise<T> {
    const run = tail.then(() => {
      if (state.fence !== fence) throw new VoiceLeaseLostError('Stale host lease.');
      if (fault === 'before-commit' || (ack && fault === 'ack')) { fault = null; throw new Error('Injected store failure.'); }
      const commit = reduce(boundedJson(state, maxBytes));
      const encoded = encode(commit.events, commit.state);
      const next = boundedJson({ state: commit.state, envelopes: [...envelopes, ...encoded] }, maxBytes);
      admit?.(readOnly(state), readOnly(next.state));
      state = next.state; envelopes = next.envelopes;
      if (fault === 'after-commit') { fault = null; throw new VoiceJournalNotificationLostError('Injected lost notification.'); }
      return boundedJson(commit.value === undefined ? null : commit.value, maxBytes) as T;
    });
    tail = run.catch(() => {}); return run;
  }
  const journal: VoiceJournal = {
    withFence: async (fence, write) => {
      const entry = tail.then(() => {
        if (state.fence !== fence) throw new VoiceLeaseLostError('Stale host lease.');
        return { result: write(readOnly(state)) };
      });
      tail = entry.then(() => {}, () => {});
      return (await entry).result;
    },
    read: async () => { await tail; return boundedJson(state, maxBytes); },
    transact: (fence, reduce) => atomic(fence, reduce),
    transactGuarded: (fence, reduce, admit) => atomic(fence, reduce, false, admit),
    replay: async (after, limit) => {
      integer(after); integer(limit, 1, 1024); await tail;
      return boundedJson({ snapshot: snapshot && after < snapshot.sequence ? { schema: 1, sequence: snapshot.sequence, materialized: snapshot.materialized, playback: { ...snapshot.retiredEvidence, ...Object.fromEntries(Object.values(snapshot.generations).map(g => [g.id, { offset: g.offset, renderRate: g.renderRate, uncertain: g.uncertain }])) } } : null,
        envelopes: envelopes.filter(e => e.sequence > Math.max(after, snapshot?.sequence ?? 0)).slice(0, limit) }, maxBytes);
    },
    mergePlayedAck: (fence, ack: PlayedAck, now) => atomic(fence, s => applyVoicePlayedAck(s, ack, now), true),
  };
  return { journal,
    failNext: (at: NonNullable<typeof fault>) => { fault = at; },
    compact: async () => { await tail; if (fault === 'compact') { fault = null; throw new Error('Injected compaction failure.'); }
      snapshot = boundedJson(state, maxBytes); envelopes = []; },
    acquire: async () => { await tail; state.fence++; return state.fence; },
    export: async () => { await tail; return JSON.stringify({ state, snapshot, envelopes }); },
  };
}
export function syntheticPcm(kind: 'silence' | 'impulse' | 'ramp' | 'two-tone' | 'echo', rate: number, samples: number): Uint8Array {
  integer(rate, 8000, 192000); integer(samples, 1, rate * 30);
  const result = new Uint8Array(samples * 2); const view = new DataView(result.buffer);
  for (let i = 0; i < samples; i++) {
    const tone = (n: number) => Math.sin(2 * Math.PI * 440 * n / rate) * 8000 + Math.sin(2 * Math.PI * 660 * n / rate) * 4000;
    const value = kind === 'silence' ? 0 : kind === 'impulse' ? (i === 0 ? 20000 : 0)
      : kind === 'ramp' ? (i % 2000 - 1000) * 16 : kind === 'echo' ? tone(i) + (i > rate / 100 ? tone(i - rate / 100) * 0.4 : 0) : tone(i);
    view.setInt16(i * 2, Math.round(value), true);
  }
  return result;
}
