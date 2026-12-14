import type { VoiceReadState } from '../contracts.js';
import type { PreparationRoute, ToolRoute, VoiceAuthorityBinding, VoiceGrantInput, VoiceToolEligibility } from '../authority.js';
import { preparationAuthority, toolAuthority, VoiceAuthorityRefusedError } from '../authority.js';
import type { VoiceClock, VoiceJournal, VoicePreparationScope, VoiceState } from '../contracts.js';
import type { VoiceHostClock } from '../clock.js';
import { addElapsedDuration, durationMs, elapsedTimestamp, providerDeadlineUtc } from '../clock.js';
import { reduceVoiceCall, reduceVoiceGrant, reduceVoiceGrantContext } from '../records.js';
import type { VoiceCallFields, VoiceDelegationFields } from '../records.js';
import { VoiceAdmissionError, VoiceLeaseLostError, VoiceJournalNotificationLostError, canonical } from '../validation.js';
import type { AttemptId, CapabilityRegistration, RealtimeEvent, RealtimeState } from './state.js';
import { reduceRealtime } from './machine.js';
/** Synchronous contract queue. Dispatch is decide-only: it never runs effects or callbacks. */
export function createRealtimeAuthority(options: {
  journal: VoiceJournal; fence: number; epoch: number; incarnation: string; sessionId: string;
  clock: VoiceClock; hostClock: VoiceHostClock; onFault(reason: 'lease-lost' | 'storage'): void;
}) {
  let sequence = 0; let deciding = false;
  let state: RealtimeState = { phase: { kind: 'idle', waiting: null }, reconciliation: { kind: 'clear' }, safetyGeneration: 0,
    epoch: options.epoch, fence: options.fence, incarnation: options.incarnation, providerTime: null, closed: false,
    capabilities: [], preparedProofs: [], pending: null, backlog: [], retainedBytes: 0, retainedCount: 0, audioBytes: 0 };
  type Input = RealtimeEvent extends infer E ? E extends RealtimeEvent ? Omit<E, 'sequence' | 'time' | 'epoch' | 'fence'> : never : never;
  function dispatch(input: Input): boolean {
    if (deciding) throw new VoiceAuthorityRefusedError('Reentrant voice boundary cannot decide.');
    deciding = true;
    try {
      const event = { ...input, sequence: ++sequence, epoch: options.epoch, fence: options.fence,
        time: { host: options.hostClock.now(), elapsed: elapsedTimestamp(options.clock.now()), provider: providerDeadlineUtc(options.clock.utc()) } } as RealtimeEvent;
      const reduction = reduceRealtime(state, event); state = reduction.state;
      const rejection = reduction.effects.find(effect => effect.kind === 'Reject');
      if (rejection?.kind === 'Reject') throw new VoiceAuthorityRefusedError(rejection.reason);
      return reduction.effects.some(effect => effect.kind === 'Resolve' && effect.value === true);
    } finally { deciding = false; }
  }
  function boundary(object: object, kind: 'scope' | 'claim' | 'commit' | 'writer' | 'native', current: VoiceReadState | null = null,
    binding: { journal: VoiceJournal; fence: number } | null = null, taskId: string | null = null): void {
    if (kind !== 'scope' && kind !== 'claim' && !current) throw new VoiceAuthorityRefusedError('Realtime requires current-state fenced writer context.');
    if (current && current.fence !== options.fence) throw new VoiceLeaseLostError('Stale voice owner.');
    dispatch({ kind: 'BoundaryRequested', requestId: `boundary:${sequence + 1}`, boundary: kind, object, current, binding, taskId, effectId: null });
  }
  function binding(id: string): VoiceAuthorityBinding {
    return Object.freeze({ journal: options.journal, fence: options.fence, epoch: options.epoch, sessionId: options.sessionId, incarnation: options.incarnation, id });
  }
  const release = (object: object) => dispatch({ kind: 'CapabilityReleased', object });
  function register(object: object, b: VoiceAuthorityBinding, fields: Pick<CapabilityRegistration, 'kind' | 'responseRef' | 'callId' | 'responseId' | 'expiresAt'>): void {
    dispatch({ kind: 'CapabilityMinted', registration: Object.freeze({ ...fields, id: b.id, object, binding: b, status: 'live', taskId: null }) });
  }
  async function commit<T>(work: () => Promise<T>, readBack: (current: VoiceState) => T): Promise<T> {
    try { return await work(); }
    catch (failure) {
      let error = failure;
      if (error instanceof VoiceJournalNotificationLostError) {
        try { return readBack(await options.journal.read()); } catch (readError) { error = readError; }
      }
      if (!(error instanceof VoiceAdmissionError)) {
        dispatch({ kind: 'AuthorityClosed' });
        options.onFault(error instanceof VoiceLeaseLostError ? 'lease-lost' : 'storage');
      }
      throw error;
    }
  }
  return {
    prepared(object: object) { dispatch({ kind: 'PreparationCompleted', object }); },
    isPrepared(responseRef: string) { return dispatch({ kind: 'PreparationProofRequested', responseRef, requestId: `proof:${sequence + 1}` }); },
    now() { dispatch({ kind: 'ClockSampled' }); return state.providerTime!.utc; },
    close() { dispatch({ kind: 'AuthorityClosed' }); }, release,
    prepare(responseRef: string): VoicePreparationScope {
      const b = binding(`attempt:${options.incarnation}:${sequence + 1}`);
      const expiresAt = addElapsedDuration(elapsedTimestamp(options.clock.now()), durationMs(2000));
      dispatch({ kind: 'PreparationStarted', attempt: { epoch: options.epoch, response: { ref: responseRef, origin: 'input' }, attemptId: b.id as AttemptId, expiresAt, status: 'pending' } });
      const route: PreparationRoute = Object.freeze({ binding: b,
        async grant(object: object, bridge: { journal: VoiceJournal; fence: number }, input: VoiceGrantInput) {
          boundary(object, 'scope', null, bridge);
          if (input.responseRef !== responseRef || input.epoch !== options.epoch) throw new VoiceAuthorityRefusedError('Mismatched preparation request.');
          await commit(() => options.journal.transactGuarded!(options.fence, current => reduceVoiceGrant(current, input, true),
            current => boundary(object, 'commit', current, bridge)), current => {
              const receipt = current.operations[`grant:${input.requestRef}`];
              if (!receipt || receipt.payload !== canonical(input) || receipt.status !== 'accepted') throw new Error('Scoped grant notification remains unknown.');
              return null;
            });
        },
      });
      const scope = Object.freeze({ responseRef, attemptId: b.id, assertActive() { boundary(this, 'scope'); }, [preparationAuthority]: route });
      register(scope, b, { kind: 'preparation', responseRef, expiresAt, callId: null, responseId: null }); return scope;
    },
    tool(call: VoiceCallFields, responseRef: string): VoiceToolEligibility {
      const b = binding(`tool:${options.incarnation}:${call.callId}:${sequence + 1}`);
      const expiresAt = addElapsedDuration(elapsedTimestamp(options.clock.now()), durationMs(2000));
      const route: ToolRoute = Object.freeze({ binding: b,
        async claim(object: object, bridge: { journal: VoiceJournal; fence: number }, input: VoiceCallFields, args: VoiceDelegationFields) {
          // Compare the entire terminal call identity before creating a candidate.
          if (input.epoch !== call.epoch || input.callId !== call.callId || input.responseId !== call.responseId || input.arguments !== call.arguments) throw new VoiceAuthorityRefusedError('Changed tool capability target.');
          if (bridge.journal !== options.journal || bridge.fence !== options.fence) throw new VoiceAuthorityRefusedError('Voice capability journal/fence binding mismatch.');
          boundary(object, 'claim', null, bridge);
          return commit(() => options.journal.transactGuarded!(options.fence, current => reduceVoiceCall(current, input, args, b.id),
            (current, candidate) => {
              const taskId = (candidate.operations[`call:${call.epoch}:${call.callId}`]?.result as { taskRef?: string } | null)?.taskRef ?? null;
              boundary(object, 'commit', current, bridge, taskId);
            }), current => {
              const receipt = current.operations[`call:${call.epoch}:${call.callId}`];
              const value = receipt?.result as { taskRef?: string; claimId?: string; fresh?: boolean } | null;
              const operation = value?.taskRef ? current.operations[value.taskRef] : undefined;
              if (!receipt || receipt.payload !== canonical(args) || value?.claimId !== b.id || typeof value.fresh !== 'boolean' || !operation) throw new Error('Tool claim notification remains unknown.');
              return { fresh: value.fresh, operation };
            });
        },
        enter(object: object, current: VoiceReadState, taskId: string) { boundary(object, 'native', current, null, taskId); },
      });
      const object = Object.freeze({ [toolAuthority]: route });
      register(object, b, { kind: 'tool', responseRef, expiresAt, callId: call.callId, responseId: call.responseId });
      // Only this private mint can introduce the public opaque type.
      return object as unknown as VoiceToolEligibility;
    },
    async context(scope: VoicePreparationScope, requestRef: string, context: string): Promise<boolean> {
      boundary(scope, 'scope');
      const effectId = `context:${options.incarnation}:${sequence + 1}`;
      const input = { epoch: options.epoch, requestRef, responseRef: scope.responseRef, context, effectId };
      return commit(() => options.journal.transactGuarded!(options.fence, current => reduceVoiceGrantContext(current, input),
        current => boundary(scope, 'commit', current)), current => {
          const receipt = current.operations[`context:${input.epoch}:${requestRef}`];
          if (!receipt || receipt.payload !== canonical({ context })) throw new Error('Context intent notification remains unknown.');
          return (receipt.result as { effectId?: string } | null)?.effectId === effectId;
        });
    },
    check(scope: VoicePreparationScope, current: VoiceReadState, kind: 'commit' | 'writer') { boundary(scope, kind, current); },
  };
}
