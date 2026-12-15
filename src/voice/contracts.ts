/** Revocable capture admission; queued adapters enter each physical PCM write under the host fence. */
export interface VoiceCaptureAdmission {
  (current?: VoiceReadState): boolean;
  enter?(write: () => void | Promise<void>): Promise<void>;
}
export type { VoiceToolEligibility } from './authority.js';
import type { HostTimestamp, VoiceHostClock } from './clock.js';
/** Provider-independent, host-owned live voice contracts. No credentials belong in these values. */
export type VoiceJson = null | boolean | number | string | VoiceJson[] | { [key: string]: VoiceJson };
export type Evidence = 'documented' | 'fixture-qualified' | 'device-qualified' | 'live-provider-qualified';
export interface Capability { available: boolean; evidence: Evidence; }
export interface VoiceCapabilities {
  commitInput: Capability; cancel: Capability; clear: Capability; truncate: Capability;
  playback: 'sample-rendered' | 'provider-buffer' | 'estimated' | 'unavailable';
  reattach: Capability;
}
export interface VoiceClock { now(): number; utc(): number; schedule?: import('./recovery.js').VoiceScheduler; }
/** Valid only during the bounded prepareResponse callback. */
export interface VoicePreparationScope { readonly responseRef: string; readonly attemptId: string; assertActive(): void; }
export interface VoiceTransport {
  readonly bufferedAmount: number;
  /** Admit the write synchronously; a returned promise reports completion only. Never queue admission. */
  send(data: string | Uint8Array): void | Promise<void>;
  close(): void | Promise<void>;
}
export interface VoiceProviderConnection {
  readonly capabilities: VoiceCapabilities;
  attach(): Promise<void>;
  /** Queued adapters recheck admission at each physical PCM write. Supply the
   * fenced current state when available; calls without it still check revocation. */
  capture(pcm: Uint8Array, admission?: VoiceCaptureAdmission): Promise<void>;
  commitInput(): Promise<void>;
  cancel(): Promise<void>;
  clear(interruptionId: string): Promise<VoiceInterruptPlan | void>;
  /** Adapters implementing this protocol fence and bound their own clear/truncate
   * writes. Release promotion only after interruption evidence is reconciled. */
  finishInterrupt?(interruptionId: string): Promise<void>;
  truncate(item: string, contentIndex: number, milliseconds: number): Promise<void>;
  close(): Promise<void>;
}
export interface VoiceInterruptPlan {
  readonly interruptionId: string; readonly providerEpoch: number;
  readonly retirementIds: readonly string[];
  readonly targets: readonly { readonly generationIds: readonly string[]; readonly item: string; readonly contentIndex: number }[];
}
export interface VoiceConnectContext { readonly hostClock: VoiceHostClock; readonly providerEpoch: number; readonly fence: number; }
export interface SpeechClause { messageId: string; revision: number; start: number; end: number; text: string; }
export type SpeechPressure = 'accepted' | 'throttled' | 'omitted';
export interface SpeechSink {
  submitClause(clause: SpeechClause): Promise<SpeechPressure>;
  finish(): Promise<SpeechPressure>;
  /** Retire the generation before resolving; late submissions cannot reopen its sink. */
  clear(): Promise<void>;
}
export interface VoiceBudgets {
  currency: number; usage: number; journalBytes: number; retentionMs: number;
  captureMs: number; clientAudioMs: number; hostAudioMs: number; textBytes: number;
}
export const voiceDefaults = Object.freeze({ captureMs: 500, clientAudioMs: 2000, hostAudioMs: 30000,
  textBytes: 100000, idleMs: 300000, logicalMs: 2700000, utteranceMs: 180000,
  reconnectMs: 30000, attempts: 8, laneDepth: 2, retiredGenerations: 64, retiredMs: 30000 });
export interface VoiceDescriptor {
  sessionId: string; conversationId: string; principal: string; scope: string;
  authorityRepo: string; ownerInstance: string;
}
export interface MediaAttachment { rendererId: string; rendererLease: number; mediaEpoch: number; renderRate: number; }
export interface PlayedAck extends MediaAttachment {
  generation: string; offset: number; status: 'playing' | 'stopped' | 'drained';
  evidence: 'sample-rendered'; clockDomain: string; timestamp: number;
}
export interface PlaybackGeneration extends MediaAttachment {
  id: string; issued: number; offset: number; status: PlayedAck['status'];
  retiredAt: number | null; uncertain: boolean; missingTail?: boolean; providerItem: string | null; contentIndex: number;
  providerRate: number; sourceSamples: number;
}
export interface VoiceOperation {
  providerEventId?: string;
  id: string; payload: string; status: 'intent' | 'accepted' | 'outcome-unknown' | 'rejected';
  effect: 'unknown' | 'none' | 'complete'; delivery: 'unknown' | 'delivered'; result: VoiceJson;
}
export interface VoiceEvent { kind: string; data: VoiceJson; }
export interface VoiceEnvelope { sequence: number; sourceKey: string; runId: string; event: VoiceJson; }
export interface VoiceSettings { strategy: 'cascade' | 'speech-to-speech'; model: string; voice: string; captureRate: 16000 | 24000; budgets: VoiceBudgets; aecQualified: boolean; }
export interface VoiceState {
  schema: 1; descriptor: VoiceDescriptor; fence: number; version: number; controlVersion: number; sequence: number;
  connection: 'opening' | 'ready' | 'reconnecting' | 'closing' | 'closed' | 'failed';
  listening: boolean; speaking: boolean; backendWorking: boolean; muted: boolean;
  startedAt: number; lastActivityAt: number; lastHostTime: number; reconnectExpiresAt: number | null; reconnectAttempts: number;
  media: MediaAttachment | null; providerEpoch: number; mediaEpochHighWater: number; rendererLeaseHighWater: number;
  settings: VoiceSettings | null; providerState: VoiceJson;
  /** Session-wide uniqueness tombstones; reaching the bounded cap requires a new logical session. */
  generationIds: string[];
  /** Compact heard evidence outlives the short late-ACK detail window. */
  retiredEvidence: Record<string, { offset: number; renderRate: number; uncertain: boolean }>;
  operations: Record<string, VoiceOperation>; generations: Record<string, PlaybackGeneration>;
  acceptedTurns: Record<string, string>; pending: string[]; pendingTasks: string[];
  /** Host materializer stores full conversation and open projector state, including unrelated sources. */
  materialized: VoiceJson;
}
export interface VoiceCommit<T> { state: VoiceState; events: VoiceEvent[]; value: T; }
/**
 * Host MUST serialize transactions, compare the live lease fence, commit state + encoded envelopes
 * atomically, and retain unresolved operations across compaction. Callbacks are pure and may retry.
 * Authorization, durable storage, lease expiry and encoding/materialization belong to the host.
 * Report authoritative lease failures with VoiceLeaseLostError; expected conflicts use VoiceAdmissionError.
 * Use applyVoicePlayedAck inside the atomic ACK merge so derived state and evidence commit together.
 */
export interface VoiceReplaySnapshot { schema: 1; sequence: number; materialized: VoiceJson; playback: Record<string, { offset: number; renderRate: number; uncertain: boolean }>; }
/** Immutable boundary snapshot, including nested ledgers and playback records. */
type VoiceReadonly<T> = T extends readonly (infer Item)[] ? readonly VoiceReadonly<Item>[] : T extends object ? { readonly [Key in keyof T]: VoiceReadonly<T[Key]> } : T;
export type VoiceReadState = VoiceReadonly<VoiceState>;
export interface VoiceJournal {
  read(): Promise<VoiceState>;
  /** Invoke write once under the live lease check, serialized with ownership changes.
   * Never retry it. Release the journal lock after invocation, before awaiting its result.
   * The writer must admit transport writes synchronously under this fence. */
  withFence<T>(fence: number, write: (current: VoiceReadState) => T | Promise<T>): Promise<T>;
  transact<T>(fence: number, reduce: (current: VoiceState) => VoiceCommit<T>): Promise<T>;
  /** Pure retries; admit runs once, synchronously, immediately before atomic commit.
   * A thrown admission error discards both candidate state and envelopes. */
  transactGuarded?<T>(fence: number, reduce: (current: VoiceState) => VoiceCommit<T>,
    admit: (current: VoiceReadState, candidate: VoiceReadState) => void): Promise<T>;
  replay(after: number, limit: number): Promise<{ snapshot: VoiceReplaySnapshot | null; envelopes: VoiceEnvelope[] }>;
  mergePlayedAck(fence: number, ack: PlayedAck, now: HostTimestamp): Promise<PlaybackGeneration>;
}
export interface VoiceCaptureSource { fence: number; rendererId: string; rendererLease: number; mediaEpoch: number; }
export interface VoiceControl { operationId: string; fence: number; version: number; }
export type VoiceCommand = VoiceControl & (
  | { kind: 'mute'; muted: boolean }
  | { kind: 'commit-input' }
  | { kind: 'interrupt-speech' }
  | { kind: 'request-task-cancel'; taskRef: string }
  | { kind: 'finish' }
);
export interface VoiceStrategy {
  kind: 'cascade' | 'speech-to-speech'; model: string; voice: string;
  connect(context: VoiceConnectContext): Promise<VoiceProviderConnection>;
}
export interface VoiceSessionOptions {
  descriptor: VoiceDescriptor; fence: number; journal: VoiceJournal; strategy: VoiceStrategy;
  captureRate: 16000 | 24000;
  budgets: VoiceBudgets; clock: VoiceClock; aecQualified: boolean;
  stopRenderer(): void;
  recoveryJitter?(): number;
  requestTaskCancel?(taskRef: string): Promise<VoiceJson>;
  reconcile(state: VoiceState): Promise<boolean>;
}
