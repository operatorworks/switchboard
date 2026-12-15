import type { LanePhase, RealtimeEffect, RealtimeEvent, RealtimeState } from './state.js';
/** Stable projection for the independent bounded model; never stores interpreter objects. */
export interface RealtimeModelObservation {
  readonly phase: LanePhase['kind']; readonly reconciliationRequired: boolean;
  readonly epoch: number; readonly closed: boolean; readonly safetyGeneration: number;
  readonly liveCapabilities: readonly string[]; readonly claimedCapabilities: readonly string[];
  readonly pendingEffect: string | null; readonly retainedEvents: number; readonly retainedBytes: number; readonly audioBytes: number;
}
export interface RealtimeModelStep<ModelState, ModelInput> { readonly state: ModelState; readonly observations: readonly RealtimeModelObservation[]; readonly enabled: readonly ModelInput[]; }
/** The model supplies its own transitions; production reduction is an observation source only. */
export interface RealtimeModel<ModelState, ModelInput> {
  initial(): ModelState;
  step(state: ModelState, input: ModelInput): RealtimeModelStep<ModelState, ModelInput>;
  input(event: RealtimeEvent): ModelInput;
  observe(state: RealtimeState, effects: readonly RealtimeEffect[]): RealtimeModelObservation;
}
