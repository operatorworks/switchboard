import type { EngineInput, EngineEffect, EngineState } from './engine-state.js';
import type { VoiceReadState } from '../contracts.js';
import type { HostTimestamp, ElapsedTimestamp, ProviderDeadlineUtc, ProviderTimeSample } from '../clock.js';
import type { VoiceInterruptPlan, VoiceJournal, VoiceJson, VoiceState } from '../contracts.js';
import type { RealtimeProviderEvent } from './protocol.js';
import type { VoiceCallFields, VoiceDelegationFields } from '../records.js';
import type { VoiceAuthorityBinding, VoiceGrantInput } from '../authority.js';
export type AttemptId = string & { readonly attempt: unique symbol };
export type EffectId = string & { readonly effect: unique symbol };
export type InterruptionId = string & { readonly interruption: unique symbol };
export interface ResponseRef { readonly ref: string; readonly origin: 'input' | 'tool-result' | 'completion'; }
export interface PreparationAttempt {
  readonly epoch: number; readonly response: ResponseRef; readonly attemptId: AttemptId;
  readonly expiresAt: ElapsedTimestamp; readonly status: 'pending' | 'succeeded' | 'failed';
}
export interface ResponseFacts { readonly response: ResponseRef; readonly responseId: string | null; readonly invoked: boolean; readonly terminal: string | null; }
export interface InterruptRecord {
  readonly id: InterruptionId;
  readonly plan: { readonly kind: 'pending' } | { readonly kind: 'confirmed'; readonly value: VoiceInterruptPlan };
  readonly response: ResponseFacts | null; readonly preparation: PreparationAttempt | null;
  readonly truncates: readonly { readonly item: string; readonly contentIndex: number; readonly cutoff: number | null; readonly observed: boolean }[];
  readonly finishRequested: boolean;
}
/** Unknown knowledge never masquerades as an executable phase. */
export type Reconciliation = { readonly kind: 'clear' } | { readonly kind: 'required'; readonly reason: string; readonly responseRef: string | null; readonly priorPhase: LanePhase['kind'] };
export type LanePhase =
  | { readonly kind: 'idle'; readonly waiting: ResponseRef | null }
  | { readonly kind: 'preparing'; readonly attempt: PreparationAttempt }
  | ({ readonly kind: 'creating'; readonly response: ResponseRef; readonly effectId: EffectId } & (
      { readonly admission: 'not-admitted'; readonly deadline: null } | { readonly admission: 'admitted'; readonly deadline: ProviderDeadlineUtc }))
  | { readonly kind: 'active'; readonly response: ResponseRef; readonly responseId: string }
  | { readonly kind: 'interrupting'; readonly interruption: InterruptRecord };
export interface CapabilityRegistration {
  readonly id: string; readonly object: object; readonly binding: VoiceAuthorityBinding;
  readonly kind: 'preparation' | 'tool'; readonly responseRef: string;
  readonly expiresAt: ElapsedTimestamp; readonly callId: string | null; readonly responseId: string | null;
  readonly taskId: string | null; readonly status: 'live' | 'claimed';
}
export interface SampledTime { readonly host: HostTimestamp; readonly elapsed: ElapsedTimestamp; readonly provider: ProviderDeadlineUtc; }
interface EventIdentity { readonly sequence: number; readonly time: SampledTime; readonly epoch: number; readonly fence: number; }
/** Requests and completions retain their original identities across every asynchronous boundary. */
export type RealtimeEvent = EventIdentity & (EngineInput
  | { readonly kind: 'Hydrated'; readonly current: VoiceState }
  | { readonly kind: 'ProviderReceived'; readonly frame: RealtimeProviderEvent }
  | { readonly kind: 'CommandRequested'; readonly requestId: string; readonly command: 'attach' | 'capture' | 'commit-input' | 'cancel' | 'clear' | 'truncate' | 'finish' | 'close' | 'replace' | 'context' | 'grant' | 'tool' | 'reconcile' | 'complete' | 'function-output' | 'reconcile-function-output' | 'tick'; readonly input: VoiceJson }
  | { readonly kind: 'GrantRequested'; readonly safetyGeneration?: number; readonly requestId: string; readonly object: object; readonly binding: { readonly journal: VoiceJournal; readonly fence: number }; readonly input: VoiceGrantInput }
  | { readonly kind: 'ContextRequested'; readonly safetyGeneration?: number; readonly requestId: string; readonly object: object; readonly requestRef: string; readonly context: string }
  | { readonly kind: 'ToolClaimRequested'; readonly safetyGeneration?: number; readonly requestId: string; readonly object: object; readonly binding: { readonly journal: VoiceJournal; readonly fence: number }; readonly call: VoiceCallFields; readonly arguments: VoiceDelegationFields }
  | { readonly kind: 'PolicySettled'; readonly requestId: string; readonly itemId: string; readonly decision: 'accepted' | 'overflow' | 'duplicate' | 'failed' }
  | { readonly kind: 'Drained'; readonly bytes: number }
  | { readonly kind: 'JournalCommitted'; readonly requestId: string; readonly effectId: EffectId; readonly safetyGeneration: number; readonly current: VoiceState; readonly value: VoiceJson }
  | { readonly kind: 'JournalFailed'; readonly requestId: string; readonly error: unknown; readonly effectId: EffectId; readonly reason: 'stale-admission' | 'admission-refused' | 'lease-lost' | 'storage' | 'notification-lost' }
  | { readonly kind: 'PreparationSettled'; readonly requestId: string; readonly attemptId: AttemptId; readonly outcome: 'succeeded' | 'failed' }
  | { readonly kind: 'TimerExpired'; readonly id: string; readonly effectId: EffectId | null; readonly attemptId: AttemptId | null }
  | { readonly kind: 'PreparationCompleted'; readonly object: object }
  | { readonly kind: 'PreparationProofRequested'; readonly responseRef: string; readonly requestId: string }
  | { readonly kind: 'PreparationStarted'; readonly attempt: PreparationAttempt }
  | { readonly kind: 'CapabilityReleased'; readonly object: object }
  | { readonly kind: 'AuthorityClosed' }
  | { readonly kind: 'ClockSampled' }
  | { readonly kind: 'CapabilityMinted'; readonly registration: CapabilityRegistration }
  | { readonly kind: 'BoundaryRequested'; readonly requestId: string; readonly boundary: 'scope' | 'claim' | 'commit' | 'writer' | 'publish' | 'native'; readonly object: object | null; readonly effectId: EffectId | null; readonly current: VoiceReadState | null; readonly binding: { readonly journal: VoiceJournal; readonly fence: number } | null; readonly taskId: string | null }
  | { readonly kind: 'InvocationStarted'; readonly effectId: EffectId }
  | { readonly kind: 'EffectSettled'; readonly requestId: string; readonly effectId: EffectId; readonly outcome: 'completed' | 'failed' }
  | { readonly kind: 'InvalidInput'; readonly reason: string }
);
export type RealtimeEffect = EngineEffect
  | { readonly kind: 'Persist'; readonly authority: Pick<CapabilityRegistration, 'binding' | 'responseRef'> | null; readonly effectId: EffectId; readonly safetyGeneration: number; readonly event: RealtimeEvent }
  | { readonly kind: 'Send'; readonly effectId: EffectId; readonly frame: VoiceJson }
  | { readonly kind: 'Prepare'; readonly attempt: PreparationAttempt }
  | { readonly kind: 'Publish'; readonly effectId: EffectId; readonly responseId: string; readonly value: VoiceJson }
  | { readonly kind: 'Timer'; readonly id: string; readonly deadline: ElapsedTimestamp }
  | { readonly kind: 'StopRenderer' | 'CloseTransport' }
  | { readonly kind: 'AuthorityFault'; readonly reason: 'storage' | 'lease-lost' }
  | { readonly kind: 'Gap'; readonly reason: string }
  | { readonly kind: 'Resolve'; readonly requestId: string; readonly value: VoiceJson }
  | { readonly kind: 'Reject'; readonly requestId: string; readonly reason: string; readonly error?: unknown };
export interface RealtimeState {
  readonly engine: EngineState;
  readonly maxAudioBytes: number;
  readonly phase: LanePhase; readonly reconciliation: Reconciliation; readonly safetyGeneration: number;
  readonly epoch: number; readonly fence: number; readonly incarnation: string;
  readonly providerTime: ProviderTimeSample | null; readonly closed: boolean;
  readonly capabilities: readonly CapabilityRegistration[];
  readonly preparedProofs: readonly { readonly responseRef: string }[];
  readonly pending: { readonly effectId: EffectId; readonly safetyGeneration: number; readonly event?: RealtimeEvent } | null;
  readonly backlog: readonly RealtimeEvent[]; readonly retainedBytes: number; readonly retainedCount: number; readonly audioBytes: number;
}
export interface RealtimeReduction { readonly state: RealtimeState; readonly effects: readonly RealtimeEffect[]; }
/** Durable schema excludes process deadlines, capabilities, prepared proofs and resource handles. */
export interface RealtimeSnapshot {
  readonly schema: 2; readonly epoch: number; readonly revision: number; readonly incarnation: string;
  readonly phase: LanePhase['kind']; readonly response: ResponseFacts | null; readonly waiting: ResponseRef | null;
  readonly reconciliation: Reconciliation; readonly providerDeadline: ProviderDeadlineUtc | null;
  readonly interruptPlan: VoiceInterruptPlan | null;
  readonly protocol: {
    readonly asr: Readonly<Record<string, string>>; readonly userSpeaking: boolean; readonly inputPending: boolean;
    readonly inputItem: string | null; readonly inputDeadline: ProviderDeadlineUtc | null; readonly deletions: Readonly<Record<string, ProviderDeadlineUtc>>;
    readonly cancelRequested: boolean; readonly preparationPending: boolean;
  };
}

import { providerDeadlineUtc } from '../clock.js';
import { boundedJson, identifier, integer } from '../validation.js';
function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('Invalid Realtime snapshot object.');
  return value as Record<string, unknown>;
}
function responseRef(value: unknown): ResponseRef {
  const item = record(value);
  if (item.origin !== 'input' && item.origin !== 'tool-result' && item.origin !== 'completion') throw new TypeError('Invalid response origin.');
  return { ref: identifier(item.ref as string), origin: item.origin };
}
function responseFacts(value: unknown): ResponseFacts {
  const item = record(value);
  if (typeof item.invoked !== 'boolean' || !(item.terminal === null || typeof item.terminal === 'string' && item.terminal.length <= 128)) throw new TypeError('Invalid response evidence.');
  return { response: responseRef(item.response), responseId: item.responseId === null ? null : identifier(item.responseId as string), invoked: item.invoked, terminal: item.terminal };
}
function phase(value: unknown): LanePhase['kind'] {
  if (value !== 'idle' && value !== 'preparing' && value !== 'creating' && value !== 'active' && value !== 'interrupting') throw new TypeError('Invalid Realtime phase.');
  return value;
}
function reconciliation(value: unknown): Reconciliation {
  const item = record(value);
  if (item.kind === 'clear') return { kind: 'clear' };
  if (item.kind !== 'required' || typeof item.reason !== 'string' || item.reason.length > 256) throw new TypeError('Invalid reconciliation evidence.');
  return { kind: 'required', reason: item.reason, responseRef: item.responseRef === null ? null : identifier(item.responseRef as string), priorPhase: phase(item.priorPhase) };
}
export function readInterruptPlan(value: unknown, epoch: number): VoiceInterruptPlan {
  const item = record(value);
  if (item.providerEpoch !== epoch || !Array.isArray(item.retirementIds) || item.retirementIds.length > 4096 || !Array.isArray(item.targets) || item.targets.length > 4096) throw new TypeError('Invalid interrupt plan.');
  const retirementIds = item.retirementIds.map(id => identifier(id as string));
  const targets = item.targets.map(value => {
    const target = record(value);
    if (!Array.isArray(target.generationIds) || !target.generationIds.length || target.generationIds.length > retirementIds.length) throw new TypeError('Invalid truncate membership.');
    const generationIds = target.generationIds.map(id => identifier(id as string));
    if (generationIds.some(id => !retirementIds.includes(id)) || new Set(generationIds).size !== generationIds.length) throw new TypeError('Invalid truncate generation.');
    return Object.freeze({ generationIds: Object.freeze(generationIds), item: identifier(target.item as string), contentIndex: integer(target.contentIndex as number) });
  });
  if (new Set(retirementIds).size !== retirementIds.length || new Set(targets.map(t => `${t.item}:${t.contentIndex}`)).size !== targets.length) throw new TypeError('Duplicate interrupt membership.');
  return Object.freeze({ interruptionId: identifier(item.interruptionId as string), providerEpoch: epoch, retirementIds: Object.freeze(retirementIds), targets: Object.freeze(targets) });
}
export function freshRealtimeSnapshot(epoch: number, incarnation: string): RealtimeSnapshot {
  integer(epoch, 1); identifier(incarnation);
  return { schema: 2, epoch, revision: 0, incarnation, phase: 'idle', response: null, waiting: null, reconciliation: { kind: 'clear' }, providerDeadline: null, interruptPlan: null, protocol: { asr: {}, userSpeaking: false, inputPending: false, inputItem: null, inputDeadline: null, deletions: {}, cancelRequested: false, preparationPending: false } };
}
/** This decoder restores only historical facts; it cannot mint process authority. */
export function readRealtimeSnapshot(raw: unknown, epoch: number): RealtimeSnapshot {
  const item = record(boundedJson(raw, 1000000)); integer(epoch, 1);
  if (item.schema !== 2 || item.epoch !== epoch) throw new Error('Provider reconciliation required: retire conversation and open a fresh logical session.');
  const response = item.response === null ? null : responseFacts(item.response);
  const kind = phase(item.phase);
  if ((kind === 'preparing' || kind === 'creating' || kind === 'active') && !response || kind === 'active' && !response?.responseId) throw new TypeError('Missing phase identity.');
  const plan = item.interruptPlan === null ? null : readInterruptPlan(item.interruptPlan, epoch);
  if (kind === 'interrupting' && !plan) throw new TypeError('Missing durable interrupt plan.');
  const protocol = record(item.protocol);
  for (const key of ['userSpeaking', 'inputPending', 'cancelRequested', 'preparationPending']) if (typeof protocol[key] !== 'boolean') throw new TypeError('Invalid protocol evidence.');
  const asr = record(protocol.asr); const deletions = record(protocol.deletions);
  if (Object.keys(asr).length > 16 || Object.keys(deletions).length > 256) throw new TypeError('Protocol evidence exceeds bounds.');
  const checkedAsr: Record<string, string> = {}; const checkedDeletions: Record<string, ProviderDeadlineUtc> = {};
  for (const [id, value] of Object.entries(asr)) {
    identifier(id); if (typeof value !== 'string' || value.length > 100000) throw new TypeError('Invalid ASR evidence.'); checkedAsr[id] = value;
  }
  for (const [id, value] of Object.entries(deletions)) checkedDeletions[identifier(id)] = providerDeadlineUtc(value as number);
  if (kind === 'idle' && response || kind !== 'interrupting' && plan) throw new TypeError('Contradictory phase evidence.');
  return { schema: 2, epoch, revision: integer(item.revision as number), incarnation: identifier(item.incarnation as string), phase: kind, response,
    waiting: item.waiting === null ? null : responseRef(item.waiting), reconciliation: reconciliation(item.reconciliation),
    providerDeadline: item.providerDeadline === null ? null : providerDeadlineUtc(item.providerDeadline as number), interruptPlan: plan, protocol: { asr: checkedAsr, userSpeaking: protocol.userSpeaking as boolean,
      inputPending: protocol.inputPending as boolean, inputItem: protocol.inputItem === null ? null : identifier(protocol.inputItem as string), inputDeadline: protocol.inputDeadline === null ? null : providerDeadlineUtc(protocol.inputDeadline as number),
      deletions: checkedDeletions, cancelRequested: protocol.cancelRequested as boolean, preparationPending: protocol.preparationPending as boolean } };
}
/** Whitelist the durable representation; volatile references and process clocks never enter JSON. */
export function writeRealtimeSnapshot(snapshot: RealtimeSnapshot): VoiceJson {
  return boundedJson(readRealtimeSnapshot(snapshot, snapshot.epoch)) as unknown as VoiceJson;
}
