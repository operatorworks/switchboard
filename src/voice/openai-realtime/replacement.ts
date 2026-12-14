import type { VoiceCommit, VoiceJournal, VoiceState } from '../contracts.js';
import { canonical, integer, VoiceAdmissionError, VoiceJournalNotificationLostError } from '../validation.js';
import { revokeUnusedGrants } from '../records.js';
import { freshLane, fromSnapshot, snapshotOf } from './lane.js';
import { readRealtimeSnapshot } from './state.js';
export interface ReplacementProof { readonly epoch: number; readonly oldConversationRetired: true; }

/** Offline replacement touches only provider state, unused grants and exact operation
 * keys. It preserves every historical unknown task/write and shared host fact. */
export function reduceReplacement(current: VoiceState, fence: number, proof: ReplacementProof): VoiceCommit<null> {
  const s = structuredClone(current);
  if (s.fence !== fence || s.providerEpoch !== proof.epoch) throw new VoiceAdmissionError('Stale replacement epoch/fence; commit epoch advancement first.');
  const raw = s.providerState;
  const old = raw === null ? null : fromSnapshot(readRealtimeSnapshot(raw, (raw as { epoch: number }).epoch));
  if (old && old.epoch > proof.epoch) throw new VoiceAdmissionError('Replacement requires a strictly newer epoch.');
  if (!old || old.epoch === proof.epoch) return { state: s, events: [], value: null };
  if (old.current) {
    const op = s.operations[`response:${old.epoch}:${old.current.ref}`];
    if (op && op.effect !== 'none' && !['completed', 'cancelled', 'failed', 'incomplete'].includes((op.result as { status?: string } | null)?.status ?? '')) op.status = 'outcome-unknown';
  }
  // Queued identities carry across; preparation proofs and live scopes never do.
  for (const op of Object.values(s.operations)) {
    if (op.id.startsWith(`response:${old.epoch}:`) && op.status === 'intent' && op.effect === 'none' && (op.result as { phase?: string } | null)?.phase === 'queued') {
      const id = op.id.replace(`response:${old.epoch}:`, `response:${proof.epoch}:`);
      s.operations[id] = { ...op, id, result: { phase: 'queued', origin: (JSON.parse(op.payload) as { origin: string }).origin } };
    }
    if (op.id.startsWith(`followup:${old.epoch}:`) && op.effect === 'none') {
      const id = op.id.replace(`followup:${old.epoch}:`, `followup:${proof.epoch}:`); s.operations[id] = { ...op, id }; op.effect = 'complete';
    }
  }
  revokeUnusedGrants(s, old.epoch);
  const retired = `epoch-retired:${old.epoch}`;
  s.operations[retired] = { id: retired, payload: canonical({ epoch: old.epoch }), status: 'accepted', effect: 'complete', delivery: 'unknown', result: { epoch: proof.epoch } };
  const knownWaiting = old.current && s.operations[`response:${old.epoch}:${old.current.ref}`]?.effect === 'none' && (s.operations[`response:${old.epoch}:${old.current.ref}`]?.result as { preparationObserved?: boolean } | null)?.preparationObserved ? old.current : null;
  const fresh = freshLane(proof.epoch, old.waiting ?? knownWaiting); fresh.incarnation = old.incarnation;
  s.providerState = snapshotOf(fresh, s);
  return { state: s, events: [{ kind: 'voice.provider.replaced', data: { epoch: proof.epoch } }], value: null };
}

type ReplacementEvent = { readonly kind: 'Requested' } | { readonly kind: 'Committed' } | { readonly kind: 'Failed'; readonly error: unknown };
type ReplacementState = 'idle' | 'pending' | 'committed' | 'failed';
function reduce(state: ReplacementState, event: ReplacementEvent): { state: ReplacementState; effect: 'persist' | 'resolve' | 'reject' | null } {
  if (state === 'idle' && event.kind === 'Requested') return { state: 'pending', effect: 'persist' };
  if (state === 'pending' && event.kind === 'Committed') return { state: 'committed', effect: 'resolve' };
  if (state === 'pending' && event.kind === 'Failed') return { state: 'failed', effect: 'reject' };
  return { state, effect: null };
}
/** One invocation owns one bounded offline event queue. No process registry, live
 * owner lookup, closure marker or old transport cleanup participates in admission. */
export function replaceRealtimeEpoch(journal: VoiceJournal, fence: number, input: ReplacementProof): Promise<void> {
  integer(input.epoch, 1);
  if (input.oldConversationRetired !== true) throw new VoiceAdmissionError('Authoritative retirement proof required.');
  const proof = Object.freeze({ epoch: input.epoch, oldConversationRetired: true as const });
  return new Promise<void>((resolve, reject) => {
    let state: ReplacementState = 'idle';
    const queue: ReplacementEvent[] = [];
    function dispatch(event: ReplacementEvent) {
      // Only Requested and one journal result exist for this invocation.
      if (queue.length) throw new Error('Replacement queue overflow.');
      queue.push(event);
      const next = queue.shift()!; const result = reduce(state, next); state = result.state;
      if (result.effect === 'persist') queueMicrotask(() => {
        void Promise.resolve().then(() => journal.transact(fence, current => reduceReplacement(current, fence, proof))).catch(async error => {
          if (!(error instanceof VoiceJournalNotificationLostError)) throw error;
          const current = await journal.read();
          if (current.fence !== fence || current.providerEpoch !== proof.epoch || readRealtimeSnapshot(current.providerState, proof.epoch).epoch !== proof.epoch) throw error;
        }).then(
          () => dispatch({ kind: 'Committed' }), error => dispatch({ kind: 'Failed', error }));
      });
      else if (result.effect === 'resolve') resolve();
      else if (result.effect === 'reject' && next.kind === 'Failed') reject(next.error);
    }
    dispatch({ kind: 'Requested' });
  });
}
