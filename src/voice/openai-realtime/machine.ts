import { reduceEngine } from './engine.js';
import type { VoiceReadState } from '../contracts.js';
import { elapsedReached, estimateProviderTime } from '../clock.js';
import type { CapabilityRegistration, EffectId, RealtimeEffect, RealtimeEvent, RealtimeReduction, RealtimeState } from './state.js';
/** Exact-object membership and boundary decisions are pure, with time supplied by the queue. */
function currentOwner(state: RealtimeState, current: VoiceReadState): boolean {
  const provider = current.providerState;
  return current.fence === state.fence && current.providerEpoch === state.epoch
    && provider !== null && typeof provider === 'object' && !Array.isArray(provider) && 'incarnation' in provider && provider.incarnation === state.incarnation
    && 'schema' in provider && provider.schema === 2 && 'epoch' in provider && provider.epoch === state.epoch;
}
function live(state: RealtimeState, entry: CapabilityRegistration, event: RealtimeEvent): boolean {
  return !state.closed && (entry.kind === 'preparation' || state.phase.kind !== 'interrupting') && state.reconciliation.kind === 'clear' && entry.binding.epoch === state.epoch && entry.binding.fence === state.fence
    && entry.binding.incarnation === state.incarnation && !elapsedReached(event.time.elapsed, entry.expiresAt);
}
/** Contract transitions; lifecycle transitions are added by the reducer/queue work package. */
export function reduceRealtime(previous: RealtimeState, event: RealtimeEvent): RealtimeReduction {
  if (event.epoch !== previous.epoch || event.fence !== previous.fence) return { state: previous, effects: [] };
  let state: RealtimeState = { ...previous, providerTime: estimateProviderTime(previous.providerTime, { utc: event.time.provider, elapsed: event.time.elapsed }) };
  const expired = state.capabilities.filter(entry => elapsedReached(event.time.elapsed, entry.expiresAt));
  if (expired.length) state = { ...state, safetyGeneration: state.safetyGeneration + 1, capabilities: state.capabilities.filter(entry => !expired.includes(entry)) };
  event = { ...event, time: { ...event.time, provider: state.providerTime!.utc } };
  const engine = reduceEngine(state, event);
  if (engine) {
    state = engine.state; const effects = [...engine.effects];
    while (!state.pending && state.backlog.length) {
      const [next, ...rest] = state.backlog;
      const reduced = reduceRealtime({ ...state, backlog: rest }, { ...next!, time: event.time });
      state = reduced.state; effects.push(...reduced.effects);
    }
    return { state, effects };
  }
  const result = (): RealtimeReduction => ({ state, effects: [] });
  switch (event.kind) {
    case 'GrantRequested': case 'ContextRequested': case 'ToolClaimRequested': {
      const entry = state.capabilities.find(entry => entry.object === event.object);
      let allowed = !!entry && live(state, entry, event) && entry.status === 'live';
      if (entry && event.kind !== 'ContextRequested') allowed &&= event.binding.journal === entry.binding.journal && event.binding.fence === entry.binding.fence;
      if (event.kind === 'ToolClaimRequested') allowed &&= entry?.kind === 'tool' && entry.callId === event.call.callId && entry.responseId === event.call.responseId;
      else allowed &&= entry?.kind === 'preparation' && (state.phase.kind === 'preparing' ? state.phase.attempt.attemptId : state.phase.kind === 'interrupting' ? state.phase.interruption.preparation?.attemptId : null) === entry.binding.id;
      if (!allowed) return { state, effects: [{ kind: 'Reject', requestId: event.requestId, reason: 'Live voice authority expired or refused.' }] };
      if (state.pending) {
        if (state.backlog.length >= 32) return { state, effects: [{ kind: 'Reject', requestId: event.requestId, reason: 'Voice authority request queue full.' }] };
        state = { ...state, backlog: [...state.backlog, { ...event, safetyGeneration: event.safetyGeneration ?? state.safetyGeneration }] }; return result();
      }
      const effectId = event.requestId as EffectId;
      state = { ...state, pending: { effectId, safetyGeneration: state.safetyGeneration, event: { ...event, safetyGeneration: event.safetyGeneration ?? state.safetyGeneration } } };
      return { state, effects: [{ kind: 'Persist', authority: entry!, effectId, safetyGeneration: state.safetyGeneration, event }] };
    }
    case 'JournalCommitted': case 'JournalFailed': {
      if (state.pending?.effectId !== event.effectId) return result();
      const pendingEvent = state.pending.event;
      const retry = event.kind === 'JournalFailed' && event.reason === 'stale-admission' ? state.pending.event : undefined;
      const fault = event.kind === 'JournalFailed' && event.reason !== 'admission-refused' && !retry;
      state = { ...state, pending: null, ...(event.kind === 'JournalFailed' && fault ? { capabilities: [], preparedProofs: [],
        reconciliation: { kind: 'required' as const, reason: `journal-${event.reason}`, responseRef: null, priorPhase: state.phase.kind } } : {}) };
      if (retry) state = { ...state, backlog: [retry, ...state.backlog] };
      const context = event.kind === 'JournalCommitted' && event.value === true && pendingEvent?.kind === 'ContextRequested' ? pendingEvent : null;
      const effects: RealtimeEffect[] = retry || context ? [] : [event.kind === 'JournalCommitted'
        ? { kind: 'Resolve', requestId: event.requestId, value: event.value }
        : { kind: 'Reject', requestId: event.requestId, reason: event.reason, error: event.error }];
      if (context) {
        const reduced = reduceRealtime(state, { ...context, kind: 'ContextWriteRequested', scope: context.object, safetyGeneration: context.safetyGeneration ?? state.safetyGeneration, time: event.time });
        state = reduced.state; effects.push(...reduced.effects);
      }
      if (event.kind === 'JournalFailed' && fault) effects.push({ kind: 'AuthorityFault', reason: event.reason === 'lease-lost' ? 'lease-lost' : 'storage' });
      // Drain only decisions. The interpreter launches the next persistence effect later.
      while (!state.pending && state.backlog.length) {
        const [next, ...rest] = state.backlog;
        const reduced = reduceRealtime({ ...state, backlog: rest }, { ...next!, time: event.time });
        state = reduced.state; effects.push(...reduced.effects);
      }
      return { state, effects };
    }
    case 'PreparationCompleted': {
      const entry = state.capabilities.find(entry => entry.object === event.object);
      if (!entry || entry.kind !== 'preparation' || state.closed || event.time.elapsed >= entry.expiresAt || state.phase.kind !== 'preparing' || state.phase.attempt.attemptId !== entry.binding.id) return { state, effects: [{ kind: 'Reject', requestId: 'preparation', reason: 'Preparation proof expired.' }] };
      state = { ...state, preparedProofs: [...state.preparedProofs.filter(proof => proof.responseRef !== entry.responseRef).slice(-31), { responseRef: entry.responseRef }] };
      return result();
    }
    case 'PreparationProofRequested':
      return { state, effects: [{ kind: 'Resolve', requestId: event.requestId, value: state.preparedProofs.some(proof => proof.responseRef === event.responseRef) }] };
    case 'PreparationStarted':
      state = { ...state, phase: state.phase.kind === 'interrupting' ? { kind: 'interrupting', interruption: { ...state.phase.interruption, preparation: event.attempt } } : { kind: 'preparing', attempt: event.attempt } }; return result();
    case 'AuthorityClosed':
      state = { ...state, closed: true, capabilities: [], preparedProofs: [] }; return result();
    case 'CapabilityReleased':
      state = { ...state, capabilities: state.capabilities.filter(entry => entry.object !== event.object) }; return result();
    case 'CapabilityMinted': {
      const entry = event.registration;
      if (state.capabilities.length >= 32 || !Object.isFrozen(entry.object) || !live(state, entry, event)
        || state.capabilities.some(prior => prior.id === entry.id || prior.object === entry.object)
        || entry.kind === 'preparation' && ((state.phase.kind === 'preparing' ? state.phase.attempt : state.phase.kind === 'interrupting' ? state.phase.interruption.preparation : null)?.attemptId !== entry.binding.id)) {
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
        allowed &&= entry.status === 'live' && (state.phase.kind === 'preparing' ? state.phase.attempt.attemptId : state.phase.kind === 'interrupting' ? state.phase.interruption.preparation?.attemptId : null) === entry.binding.id;
      } else if (entry?.kind === 'tool') {
        allowed &&= event.boundary === 'commit' || event.boundary === 'claim' ? entry.status === 'live' : event.boundary === 'native' && entry.status === 'claimed' && entry.taskId === event.taskId;
      }
      if (allowed && entry?.kind === 'tool' && event.current) {
        const permit = event.current.operations[`eligibility:${state.epoch}:${entry.callId}`]?.result as { incarnation?: string; expiresAt?: number; terminal?: string } | null;
        allowed = permit?.incarnation === state.incarnation && permit.terminal === 'completed' && typeof permit.expiresAt === 'number' && event.time.provider < permit.expiresAt;
      }
      if (allowed && entry?.kind === 'tool' && event.boundary === 'native') {
        const call = event.current?.operations[`call:${state.epoch}:${entry.callId}`]?.result;
        allowed = !!event.taskId && event.current?.operations[event.taskId]?.status === 'intent' && !!call && typeof call === 'object'
          && 'taskRef' in call && call.taskRef === event.taskId && 'claimId' in call && call.claimId === entry.binding.id;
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
