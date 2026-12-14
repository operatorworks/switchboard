import { elapsedReached, estimateProviderTime } from '../clock.js';
import type { VoiceState } from '../contracts.js';
import type { CapabilityRegistration, RealtimeEvent, RealtimeReduction, RealtimeState } from './state.js';
/** Exact-object membership and boundary decisions are pure, with time supplied by the queue. */
function currentOwner(state: RealtimeState, current: Readonly<VoiceState>): boolean {
  const provider = current.providerState;
  return current.fence === state.fence && current.providerEpoch === state.epoch
    && provider !== null && typeof provider === 'object' && !Array.isArray(provider) && provider.incarnation === state.incarnation;
}
function live(state: RealtimeState, entry: CapabilityRegistration, event: RealtimeEvent): boolean {
  return !state.closed && state.reconciliation.kind === 'clear' && entry.binding.epoch === state.epoch && entry.binding.fence === state.fence
    && entry.binding.incarnation === state.incarnation && !elapsedReached(event.time.elapsed, entry.expiresAt);
}
/** Contract transitions; lifecycle transitions are added by the reducer/queue work package. */
export function reduceRealtime(previous: RealtimeState, event: RealtimeEvent): RealtimeReduction {
  let state: RealtimeState = { ...previous, providerTime: estimateProviderTime(previous.providerTime, { utc: event.time.provider, elapsed: event.time.elapsed }) };
  const result = (): RealtimeReduction => ({ state, effects: [] });
  if (event.epoch !== state.epoch || event.fence !== state.fence) return result();
  switch (event.kind) {
    case 'PreparationStarted':
      state = { ...state, phase: { kind: 'preparing', attempt: event.attempt } }; return result();
    case 'AuthorityClosed':
      state = { ...state, closed: true, capabilities: [] }; return result();
    case 'CapabilityReleased':
      state = { ...state, capabilities: state.capabilities.filter(entry => entry.object !== event.object) }; return result();
    case 'CapabilityMinted': {
      const entry = event.registration;
      if (state.capabilities.length >= 32 || !Object.isFrozen(entry.object) || !live(state, entry, event)
        || state.capabilities.some(prior => prior.id === entry.id || prior.object === entry.object)
        || entry.kind === 'preparation' && (state.phase.kind !== 'preparing' || state.phase.attempt.attemptId !== entry.binding.id
          || state.phase.attempt.expiresAt !== entry.expiresAt || state.phase.attempt.response.ref !== entry.responseRef)) {
        return { state, effects: [{ kind: 'Reject', requestId: entry.id, reason: 'Capability registration refused.' }] };
      }
      state = { ...state, capabilities: [...state.capabilities, entry] }; return result();
    }
    case 'BoundaryRequested': {
      const entry = state.capabilities.find(entry => entry.object === event.object);
      let allowed = !!entry && live(state, entry, event);
      if (entry && event.binding) allowed &&= event.binding.journal === entry.binding.journal && event.binding.fence === entry.binding.fence;
      if (entry && event.current) allowed &&= currentOwner(state, event.current) && event.current.descriptor.sessionId === entry.binding.sessionId;
      if (event.boundary !== 'scope' && event.boundary !== 'claim' && !event.current) allowed = false;
      if (entry?.kind === 'preparation') {
        allowed &&= entry.status === 'live' && state.phase.kind === 'preparing' && state.phase.attempt.attemptId === entry.binding.id;
      } else if (entry?.kind === 'tool') {
        allowed &&= event.boundary === 'commit' || event.boundary === 'claim' ? entry.status === 'live' : event.boundary === 'native' && entry.status === 'claimed' && entry.taskId === event.taskId;
      }
      if (!allowed) return { state, effects: [{ kind: 'Reject', requestId: event.requestId, reason: 'Live voice authority expired or refused.' }] };
      if (entry!.kind === 'tool' && event.boundary !== 'claim') {
        state = { ...state, capabilities: event.boundary === 'native'
          ? state.capabilities.filter(other => other !== entry)
          : state.capabilities.map(other => other === entry ? { ...entry, status: 'claimed', taskId: event.taskId } : other) };
      }
      return { state, effects: [{ kind: 'Resolve', requestId: event.requestId, value: true }] };
    }
    default: return result();
  }
}
