import type { VoiceInterruptPlan, VoiceJson, VoiceState } from '../contracts.js';
import type { ProviderDeadlineUtc } from '../clock.js';
import type { RealtimeSnapshot } from './state.js';
import { writeRealtimeSnapshot } from './state.js';
import { responseKey as providerResponseKey } from '../records.js';
type Origin = 'input' | 'tool-result' | 'completion';
interface ResponseRef { ref: string; origin: Origin; }
export interface Lane {
  incarnation: string; epoch: number; revision: number; phase: 'idle' | 'preparing' | 'creating' | 'active' | 'cancelling' | 'unknown';
  plan: VoiceInterruptPlan | null;
  current: ResponseRef | null; responseId: string | null; invoked: boolean; cancelRequested: boolean; waiting: ResponseRef | null;
  deadline: ProviderDeadlineUtc | null; interruptionId: string | null; interrupting: boolean; interruptedGenerations: string[]; asr: Record<string, string>; userSpeaking: boolean; inputPending: boolean; inputItem: string | null; inputDeadline: ProviderDeadlineUtc | null; deletions: Record<string, ProviderDeadlineUtc>;
}
export function freshLane(epoch: number, waiting: ResponseRef | null = null): Lane {
  return { incarnation: '', epoch, revision: 0, phase: 'idle', plan: null, current: null, responseId: null, invoked: false, cancelRequested: false, waiting,
    deadline: null, interruptionId: null, interrupting: false, interruptedGenerations: [], asr: {}, userSpeaking: false, inputPending: false, inputItem: null, inputDeadline: null, deletions: {} };
}
export function fromSnapshot(snapshot: RealtimeSnapshot): Lane {
  const current = snapshot.response?.response ?? null;
  return { incarnation: snapshot.incarnation, epoch: snapshot.epoch, revision: snapshot.revision,
    phase: snapshot.reconciliation.kind === 'required' ? 'unknown' : snapshot.protocol.preparationPending ? 'preparing' : snapshot.protocol.cancelRequested ? 'cancelling'
      : snapshot.phase === 'interrupting' ? current ? 'cancelling' : 'idle' : snapshot.phase,
    current: current ? { ...current } : null, responseId: snapshot.response?.responseId ?? null, invoked: snapshot.response?.invoked ?? false, cancelRequested: snapshot.protocol.cancelRequested, waiting: snapshot.waiting ? { ...snapshot.waiting } : null,
    deadline: snapshot.providerDeadline, plan: snapshot.interruptPlan, interruptionId: snapshot.interruptPlan?.interruptionId ?? null,
    interrupting: snapshot.interruptPlan !== null, interruptedGenerations: [...(snapshot.interruptPlan?.retirementIds ?? [])],
    asr: { ...snapshot.protocol.asr }, userSpeaking: snapshot.protocol.userSpeaking, inputPending: snapshot.protocol.inputPending, inputItem: snapshot.protocol.inputItem,
    inputDeadline: snapshot.protocol.inputDeadline, deletions: { ...snapshot.protocol.deletions } };
}
export function snapshotOf(lane: Lane, state?: VoiceState): VoiceJson {
  const receipt = lane.current && state?.operations[providerResponseKey(lane.epoch, lane.current.ref)];
  const status = receipt ? (receipt.result as { status?: string } | null)?.status : undefined;
  const terminal = status && ['completed', 'cancelled', 'failed', 'incomplete'].includes(status) ? status : null;
  const phase = lane.interrupting ? 'interrupting' : lane.phase === 'cancelling' ? 'creating' : lane.phase === 'unknown' ? lane.current ? 'creating' : 'idle' : lane.phase;
  return writeRealtimeSnapshot({ schema: 2, epoch: lane.epoch, revision: lane.revision + 1, incarnation: lane.incarnation,
    phase, response: lane.current ? { response: { ref: lane.current.ref, origin: lane.current.origin }, responseId: lane.responseId,
      invoked: lane.invoked, terminal } : null,
    waiting: lane.waiting ? { ref: lane.waiting.ref, origin: lane.waiting.origin } : null,
    reconciliation: lane.phase === 'unknown' ? { kind: 'required', reason: 'provider-outcome-unknown', responseRef: lane.current?.ref ?? null, priorPhase: phase } : { kind: 'clear' },
    providerDeadline: lane.deadline, interruptPlan: lane.interrupting ? lane.plan : null,
    protocol: { asr: lane.asr, userSpeaking: lane.userSpeaking, inputPending: lane.inputPending, inputItem: lane.inputItem, inputDeadline: lane.inputDeadline,
      deletions: lane.deletions, cancelRequested: lane.current !== null && lane.cancelRequested, preparationPending: lane.phase === 'preparing' } });
}
