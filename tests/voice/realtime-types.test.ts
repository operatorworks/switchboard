/* oxlint-disable typescript/ban-ts-comment */
import type { LanePhase, EffectId, AttemptId, ResponseRef, RealtimeEvent } from '../../src/voice/openai-realtime/state.js';
import type { ProviderDeadlineUtc, ElapsedTimestamp, HostTimestamp } from '../../src/voice/clock.js';
declare const effectId: EffectId;
declare const attemptId: AttemptId;
declare const response: ResponseRef;
declare const deadline: ProviderDeadlineUtc;
declare const elapsed: ElapsedTimestamp;
declare const host: HostTimestamp;
const admitted: LanePhase = { kind: 'creating', effectId, response, admission: 'admitted', deadline };
// @ts-expect-error Admission evidence requires a provider deadline.
const noDeadline: LanePhase = { kind: 'creating', effectId, response, admission: 'admitted', deadline: null };
// @ts-expect-error A host timestamp cannot be a creation acknowledgement deadline.
const wrongDeadline: LanePhase = { kind: 'creating', effectId, response, admission: 'admitted', deadline: host };
// @ts-expect-error Active phase needs the checked provider response identity.
const noResponse: LanePhase = { kind: 'active', response };
// @ts-expect-error Preparation lifetime is elapsed, never provider UTC.
const wrongExpiry: LanePhase = { kind: 'preparing', attempt: { epoch: 1, response, attemptId, expiresAt: deadline, status: 'pending' } };
const preparing: LanePhase = { kind: 'preparing', attempt: { epoch: 1, response, attemptId, expiresAt: elapsed, status: 'pending' } };
// @ts-expect-error Unknown is reconciliation knowledge rather than executable work.
const unknown: LanePhase = { kind: 'unknown' };
// @ts-expect-error Every asynchronous completion includes its correlated request and event identity.
const uncorrelated: RealtimeEvent = { kind: 'PreparationSettled', attemptId, outcome: 'succeeded' };
void [admitted, preparing, noDeadline, wrongDeadline, noResponse, wrongExpiry, unknown, uncorrelated];
