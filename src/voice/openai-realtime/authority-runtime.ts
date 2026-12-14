import type { VoiceReadState, VoiceJson } from '../contracts.js';
import type { PreparationRoute, ToolRoute, VoiceAuthorityBinding, VoiceGrantInput, VoiceToolEligibility } from '../authority.js';
import { preparationAuthority, toolAuthority, VoiceAuthorityRefusedError } from '../authority.js';
import type { VoiceClock, VoiceJournal, VoicePreparationScope, VoiceState } from '../contracts.js';
import type { VoiceHostClock } from '../clock.js';
import { addElapsedDuration, durationMs, elapsedTimestamp } from '../clock.js';
import { reduceVoiceCall, reduceVoiceGrant, reduceVoiceGrantContext } from '../records.js';
import type { VoiceCallAdmission, VoiceCallFields, VoiceDelegationFields } from '../records.js';
import { VoiceAdmissionError, VoiceLeaseLostError, VoiceJournalNotificationLostError, canonical } from '../validation.js';
import type { AttemptId, CapabilityRegistration, RealtimeEffect, RealtimeEvent, RealtimeState } from './state.js';

type Input = RealtimeEvent extends infer E ? E extends RealtimeEvent ? Omit<E, 'sequence' | 'time' | 'epoch' | 'fence'> : never : never;
/** Synchronous contract queue. Dispatch is decide-only: it never runs effects or callbacks. */
export function createRealtimeAuthority(options: {
  journal: VoiceJournal; fence: number; epoch: number; incarnation: string; sessionId(): string;
  clock: VoiceClock; hostClock: VoiceHostClock;
  port: { dispatch(input: Input): boolean; submit<T>(input: Input & { requestId: string }): Promise<T>; state(): RealtimeState };
}) {
  let sequence = 0;
  const dispatch = options.port.dispatch;
  const submit = options.port.submit;
  function boundary(object: object, kind: 'scope' | 'claim' | 'commit' | 'writer' | 'native', current: VoiceReadState | null = null,
    binding: { journal: VoiceJournal; fence: number } | null = null, taskId: string | null = null): void {
    if (kind !== 'scope' && kind !== 'claim' && !current) throw new VoiceAuthorityRefusedError('Realtime requires current-state fenced writer context.');
    if (current && current.fence !== options.fence) throw new VoiceLeaseLostError('Stale voice owner.');
    dispatch({ kind: 'BoundaryRequested', requestId: `boundary:${++sequence}`, boundary: kind, object, current, binding, taskId, effectId: null });
  }
  function binding(id: string): VoiceAuthorityBinding {
    return Object.freeze({ journal: options.journal, fence: options.fence, epoch: options.epoch, sessionId: options.sessionId(), incarnation: options.incarnation, id });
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
      throw error;
    }
  }
  async function persist(effect: Extract<RealtimeEffect, { kind: 'Persist' }>): Promise<void> {
    const event = effect.event;
    if (event.kind !== 'GrantRequested' && event.kind !== 'ContextRequested' && event.kind !== 'ToolClaimRequested') return;
    try {
      let value: unknown;
      if (event.kind === 'GrantRequested') {
        value = await commit(() => options.journal.transactGuarded!(options.fence, current => reduceVoiceGrant(current, event.input, true),
          current => boundary(event.object, 'commit', current, event.binding)), current => {
            const receipt = current.operations[`grant:${event.input.requestRef}`];
            if (!receipt || receipt.payload !== canonical(event.input) || receipt.status !== 'accepted') throw new Error('Scoped grant notification remains unknown.');
            return null;
          });
      } else if (event.kind === 'ContextRequested') {
        const entry = effect.authority;
        if (!entry) throw new VoiceAuthorityRefusedError('Missing preparation registration.');
        const input = { epoch: event.epoch, requestRef: event.requestRef, responseRef: entry.responseRef, context: event.context, effectId: effect.effectId };
        value = await commit(() => options.journal.transactGuarded!(options.fence, current => reduceVoiceGrantContext(current, input),
          current => boundary(event.object, 'commit', current)), current => {
            const receipt = current.operations[`context:${event.epoch}:${event.requestRef}`];
            if (!receipt || receipt.payload !== canonical({ context: event.context })) throw new Error('Context intent notification remains unknown.');
            return (receipt.result as { effectId?: string } | null)?.effectId === effect.effectId;
          });
      } else {
        const entry = effect.authority;
        if (!entry) throw new VoiceAuthorityRefusedError('Missing tool registration.');
        value = await commit(() => options.journal.transactGuarded!(options.fence, current => reduceVoiceCall(current, event.call, event.arguments, entry.binding.id),
          (current, candidate) => {
            const taskId = (candidate.operations[`call:${event.epoch}:${event.call.callId}`]?.result as { taskRef?: string } | null)?.taskRef ?? null;
            boundary(event.object, 'commit', current, event.binding, taskId);
          }), current => {
            const receipt = current.operations[`call:${event.epoch}:${event.call.callId}`];
            const result = receipt?.result as { taskRef?: string; claimId?: string; fresh?: boolean } | null;
            const operation = result?.taskRef ? current.operations[result.taskRef] : undefined;
            if (!receipt || receipt.payload !== canonical(event.arguments) || result?.claimId !== entry.binding.id || typeof result.fresh !== 'boolean' || !operation) throw new Error('Tool claim notification remains unknown.');
            return { fresh: result.fresh, operation };
          });
      }
      dispatch({ kind: 'JournalCommitted', requestId: event.requestId, effectId: effect.effectId, safetyGeneration: effect.safetyGeneration,
        current: await options.journal.read(), value: value as VoiceJson });
    } catch (error) {
      dispatch({ kind: 'JournalFailed', requestId: event.requestId, effectId: effect.effectId,
        reason: error instanceof VoiceAdmissionError ? 'admission-refused' : error instanceof VoiceLeaseLostError ? 'lease-lost' : 'storage', error });
    }
  }
  return {
    persist,
    prepared(object: object) { dispatch({ kind: 'PreparationCompleted', object }); },
    isPrepared(responseRef: string) { return dispatch({ kind: 'PreparationProofRequested', responseRef, requestId: `proof:${++sequence}` }); },
    now() { dispatch({ kind: 'ClockSampled' }); return options.port.state().providerTime!.utc; },
    close() { dispatch({ kind: 'AuthorityClosed' }); }, release,
    prepare(responseRef: string): VoicePreparationScope {
      const b = binding(`attempt:${options.incarnation}:${++sequence}`);
      const expiresAt = addElapsedDuration(elapsedTimestamp(options.clock.now()), durationMs(2000));
      dispatch({ kind: 'PreparationStarted', attempt: { epoch: options.epoch, response: { ref: responseRef, origin: 'input' }, attemptId: b.id as AttemptId, expiresAt, status: 'pending' } });
      const route: PreparationRoute = Object.freeze({ binding: b,
        async grant(object: object, bridge: { journal: VoiceJournal; fence: number }, input: VoiceGrantInput) {
          boundary(object, 'scope', null, bridge);
          if (input.responseRef !== responseRef || input.epoch !== options.epoch) throw new VoiceAuthorityRefusedError('Mismatched preparation request.');
          await submit<null>({ kind: 'GrantRequested', requestId: `grant:${options.incarnation}:${++sequence}`, object, binding: bridge, input });
        },
      });
      const scope = Object.freeze({ responseRef, attemptId: b.id, assertActive() { boundary(this, 'scope'); }, [preparationAuthority]: route });
      register(scope, b, { kind: 'preparation', responseRef, expiresAt, callId: null, responseId: null }); return scope;
    },
    tool(call: VoiceCallFields, responseRef: string): VoiceToolEligibility {
      const b = binding(`tool:${options.incarnation}:${call.callId}:${++sequence}`);
      const expiresAt = addElapsedDuration(elapsedTimestamp(options.clock.now()), durationMs(2000));
      const route: ToolRoute = Object.freeze({ binding: b,
        async claim(object: object, bridge: { journal: VoiceJournal; fence: number }, input: VoiceCallFields, args: VoiceDelegationFields) {
          // Compare the entire terminal call identity before creating a candidate.
          if (input.epoch !== call.epoch || input.callId !== call.callId || input.responseId !== call.responseId || input.arguments !== call.arguments) throw new VoiceAuthorityRefusedError('Changed tool capability target.');
          if (bridge.journal !== options.journal || bridge.fence !== options.fence) throw new VoiceAuthorityRefusedError('Voice capability journal/fence binding mismatch.');
          boundary(object, 'claim', null, bridge);
          return submit<VoiceCallAdmission>({ kind: 'ToolClaimRequested', requestId: `claim:${options.incarnation}:${++sequence}`, object, binding: bridge, call: input, arguments: args });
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
      return submit<boolean>({ kind: 'ContextRequested', requestId: `context:${options.incarnation}:${++sequence}`, object: scope, requestRef, context });
    },
    check(scope: VoicePreparationScope, current: VoiceReadState, kind: 'commit' | 'writer') { boundary(scope, kind, current); },
  };
}
