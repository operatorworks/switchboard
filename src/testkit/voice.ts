import type { PlayedAck, VoiceCommit, VoiceEnvelope, VoiceEvent, VoiceJournal, VoiceState } from '../voice/index.js';
import { mergePlayedAck, copyVoiceJson as boundedJson, voiceInteger as integer } from '../voice/index.js';
/** Serializable fake atomic store. Not a durable database or lease service. */
export function createVoiceTestJournal(initial: VoiceState, maxBytes = 1000000) {
  let state = boundedJson(initial, maxBytes);
  let snapshot: VoiceState | null = null;
  let envelopes: VoiceEnvelope[] = [];
  let fault: 'before-commit' | 'after-commit' | 'ack' | 'compact' | null = null;
  let tail: Promise<unknown> = Promise.resolve();
  function encode(events: VoiceEvent[], s: VoiceState): VoiceEnvelope[] {
    return events.map(e => ({ sequence: ++s.sequence, sourceKey: 'operatorworks.voice@1', runId: s.descriptor.sessionId,
      event: { type: 'CUSTOM', name: e.kind, value: { namespace: 'operatorworks.voice', schema: 1, data: e.data } } }));
  }
  function atomic<T>(fence: number, reduce: (s: VoiceState) => VoiceCommit<T>, ack = false): Promise<T> {
    const run = tail.then(() => {
      if (state.fence !== fence) throw new Error('Stale host lease.');
      if (fault === 'before-commit' || (ack && fault === 'ack')) { fault = null; throw new Error('Injected store failure.'); }
      const commit = reduce(boundedJson(state, maxBytes));
      const encoded = encode(commit.events, commit.state);
      const next = boundedJson({ state: commit.state, envelopes: [...envelopes, ...encoded] }, maxBytes);
      state = next.state; envelopes = next.envelopes;
      if (fault === 'after-commit') { fault = null; throw new Error('Injected lost notification.'); }
      return boundedJson(commit.value === undefined ? null : commit.value, maxBytes) as T;
    });
    tail = run.catch(() => {}); return run;
  }
  const journal: VoiceJournal = {
    read: async () => { await tail; return boundedJson(state, maxBytes); },
    transact: (fence, reduce) => atomic(fence, reduce),
    replay: async (after, limit) => {
      integer(after); integer(limit, 1, 1024); await tail;
      return boundedJson({ snapshot: snapshot && after < snapshot.sequence ? snapshot : null,
        envelopes: envelopes.filter(e => e.sequence > Math.max(after, snapshot?.sequence ?? 0)).slice(0, limit) }, maxBytes);
    },
    mergePlayedAck: (fence, ack: PlayedAck, now) => atomic(fence, s => {
      const g = mergePlayedAck(s, ack, now); s.generations[g.id] = g;
      if (g.retiredAt !== null) s.retiredEvidence[g.id] = { offset: g.offset, renderRate: g.renderRate, uncertain: g.uncertain };
      const settings = s.settings as { aecQualified?: boolean } | null;
      s.listening = !s.muted && s.connection === 'ready' && (settings?.aecQualified === true || g.status !== 'playing');
      s.speaking = Object.values(s.generations).some(v => v.retiredAt === null && v.status === 'playing');
      if (g.retiredAt === null && g.offset > (state.generations[g.id]?.offset ?? 0)) s.lastActivityAt = now;
      return { state: s, events: [{ kind: 'voice.playback', data: { generation: g.id, offset: g.offset, status: g.status, uncertain: g.uncertain } }], value: g };
    }, true),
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
      : kind === 'ramp' ? (i % 2000 - 1000) * 16 : kind === 'echo' ? tone(i) + (i > rate / 10 ? tone(i - rate / 10) * 0.4 : 0) : tone(i);
    view.setInt16(i * 2, Math.round(value), true);
  }
  return result;
}
