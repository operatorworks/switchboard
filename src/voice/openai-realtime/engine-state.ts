import type { VoiceJson, VoiceReadState } from '../contracts.js';
import type { VoiceCallFields } from '../records.js';
import type { RealtimeSnapshot, RealtimeEvent, ResponseRef } from './state.js';
export interface AdapterRequest {
  readonly kind: 'fault' | 'initialize' | 'attach' | 'capture' | 'policy' | 'promote' | 'prepared' | 'invoked' | 'write-failed' | 'cancel' | 'clear' | 'truncate' | 'finish' | 'function-output' | 'no-execution' | 'reconcile-output' | 'reconcile' | 'complete' | 'tick' | 'provider';
  readonly input: VoiceJson;
}
export type AdapterWork =
  | { readonly kind: 'Request'; readonly action: AdapterRequest }
  | { readonly kind: 'Write'; readonly id: string | null; readonly frame: VoiceJson; readonly positive: boolean; readonly scope?: object }
  | { readonly kind: 'Preparation'; readonly response: ResponseRef }
  | { readonly kind: 'Policy'; readonly item: string }
  | { readonly kind: 'Media'; readonly frame: VoiceJson }
  | { readonly kind: 'Tool'; readonly call: VoiceCallFields; readonly responseRef: string }
  | { readonly kind: 'Gap' | 'Fatal' | 'Fail'; readonly reason: string }
  | { readonly kind: 'WaitFinish'; readonly id: string }
  | { readonly kind: 'FinishReady' | 'SessionUpdate' };
export interface DurableResult { readonly snapshot: RealtimeSnapshot; readonly work: readonly AdapterWork[]; readonly value: VoiceJson; }
export interface WriteRecord { readonly scope: object | null; readonly id: string; readonly operation: string | null; readonly requestId: string; readonly frame: VoiceJson; readonly generation: number; readonly positive: boolean; readonly status: 'waiting' | 'permitted' | 'invoked'; readonly expiresAt: number; }
export interface EngineState {
  readonly sessionId: string; readonly tools: number; readonly promotions: readonly Extract<RealtimeEvent, { kind: 'AdapterRequested' }>[]; readonly initialized: boolean; readonly snapshot: RealtimeSnapshot | null;
  readonly requests: Readonly<Record<string, { readonly tolerant: boolean; readonly count: number; readonly value: VoiceJson; readonly error: string | null; readonly bytes: number }>>;
  readonly transaction: Extract<RealtimeEvent, { kind: 'AdapterRequested' }> | null;
  readonly writes: readonly WriteRecord[]; readonly writer: string | null;
  readonly publisher: string | null; readonly media: readonly { readonly id: string; readonly generation: number; readonly responseId: string; readonly bytes: number; readonly requestId: string; readonly frame: VoiceJson; readonly published: boolean }[];
  readonly interruption: string | null; readonly finishes: readonly { readonly id: string; readonly requestId: string }[];
  readonly preparing: readonly { readonly requestId: string; readonly ref: string; readonly generation: number }[];
}
export type EngineInput =
  | { readonly kind: 'PreparationFinished'; readonly requestId: string; readonly scope: object | null; readonly success: boolean }
  | { readonly kind: 'ToolFinished'; readonly requestId: string; readonly callId: string; readonly failed: boolean }
  | { readonly kind: 'CommitAdmissionRequested'; readonly effectId: string; readonly generation: number; readonly current: VoiceReadState; readonly recovery: boolean }
  | { readonly kind: 'ContextWriteRequested'; readonly requestId: string; readonly scope: object; readonly requestRef: string; readonly context: string }
  | { readonly kind: 'AdapterRequested'; readonly requestId: string; readonly action: AdapterRequest; readonly safetyGeneration?: number }
  | { readonly kind: 'AdapterSettled'; readonly requestId: string; readonly value?: VoiceJson; readonly error?: string }
  | { readonly kind: 'AdapterWork'; readonly requestId: string; readonly work: AdapterWork }
  | { readonly kind: 'WriterEntryRequested'; readonly id: string; readonly current: VoiceReadState }
  | { readonly kind: 'WriterInvoking'; readonly id: string }
  | { readonly kind: 'WriterSettled'; readonly id: string; readonly outcome: 'completed' | 'failed' | 'refused'; readonly reason?: string }
  | { readonly kind: 'WriterAdvanced'; readonly id: string }
  | { readonly kind: 'PublishAdmission'; readonly id: string; readonly current: VoiceReadState }
  | { readonly kind: 'PublishCompleted'; readonly id: string; readonly requestId: string }
  | { readonly kind: 'RequestExpired'; readonly requestId: string }
  | { readonly kind: 'LocalClose'; readonly requestId: string };
export type EngineEffect =
  | { readonly kind: 'CancelPreparation'; readonly requestId: string }
  | { readonly kind: 'WriterTimer'; readonly id: string }
  | { readonly kind: 'RunWork'; readonly requestId: string; readonly work: AdapterWork; readonly generation: number }
  | { readonly kind: 'EnterWriter'; readonly id: string; readonly frame: VoiceJson }
  | { readonly kind: 'PublishMedia'; readonly id: string; readonly requestId: string; readonly frame: VoiceJson }
  | { readonly kind: 'RequestTimer'; readonly requestId: string }
  | { readonly kind: 'CancelRequestTimer'; readonly requestId: string }
  | { readonly kind: 'Cleanup' }
  | { readonly kind: 'Decision'; readonly allowed: boolean };
export function freshEngine(): EngineState { return { sessionId: '', tools: 0, promotions: [], initialized: false, snapshot: null, requests: {}, transaction: null, writes: [], writer: null, publisher: null, media: [], interruption: null, finishes: [], preparing: [] }; }
