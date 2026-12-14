import type { VoiceCommit, VoiceJson, VoiceOperation, VoiceState } from './contracts.js';
import type { VoiceGrantInput } from './authority.js';
import { canonical, integer } from './validation.js';
export interface VoiceGrant extends Record<string, VoiceJson> {
  turn: string; responseRef: string; epoch: number; targets: string[];
  operation: string | null; payload: string | null; revoked: boolean;
}
export type VoiceResponseState = { phase: 'queued' | 'preparing' | 'creating' | 'preparation-failed'; origin: 'input' | 'tool-result' | 'completion' }
  | { responseId: string; status: string; origin: 'input' | 'tool-result' | 'completion' };
export const responseKey = (epoch: number, ref: string) => `response:${epoch}:${ref}`;
export const callKey = (epoch: number, id: string) => `call:${epoch}:${id}`;
export const deliveryKey = (epoch: number, id: string) => `delivery:${epoch}:${id}`;
function object(value: unknown): value is Record<string, VoiceJson> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
/** One checked reader for the durable grant format shared by bridge and recovery. */
export function grantOf(op: VoiceOperation | undefined): VoiceGrant | undefined {
  if (!op) return undefined;
  const value = op.result;
  if (!op.id.startsWith('grant:') || !object(value) || typeof value.turn !== 'string' || typeof value.responseRef !== 'string'
    || typeof value.epoch !== 'number' || !Array.isArray(value.targets) || !value.targets.every(target => typeof target === 'string')
    || !(value.operation === null || typeof value.operation === 'string') || !(value.payload === null || typeof value.payload === 'string')
    || typeof value.revoked !== 'boolean') throw new Error('Invalid stored voice grant.');
  integer(value.epoch, 1);
  return value as VoiceGrant;
}
export function activeResponseId(op: VoiceOperation): string | null {
  const value = op.result;
  return object(value) && value.status === 'active' && typeof value.responseId === 'string' ? value.responseId : null;
}
export function callWasClosed(op: VoiceOperation | undefined): boolean {
  return !!op && object(op.result) && op.result.disposition === 'no-execution';
}
export function revokeUnusedGrants(state: VoiceState, epoch: number): void {
  for (const op of Object.values(state.operations)) if (op.id.startsWith('grant:')) {
    const grant = grantOf(op)!;
    if (grant.epoch === epoch && grant.operation === null) grant.revoked = true;
  }
}
export function setResponseStatus(op: VoiceOperation | undefined, status: string): void {
  if (op && object(op.result) && typeof op.result.responseId === 'string') op.result.status = status;
}

/** Checked identity is valid for terminal evidence as well as the active phase. */
export function responseIdOf(op: VoiceOperation | undefined): string | null {
  if (!op) return null;
  const value = op.result;
  return object(value) && typeof value.responseId === 'string' && typeof value.status === 'string' ? value.responseId : null;
}
/** Shared pure reduction. Scoped callers supply authorization through guarded queue admission. */
export function reduceVoiceGrant(s: VoiceState, g: VoiceGrantInput, scoped: boolean): VoiceCommit<null> {
  if (!Object.hasOwn(s.acceptedTurns, g.turn) || g.responseRef !== responseKey(g.epoch, g.turn) || !s.operations[g.responseRef] || s.providerEpoch !== g.epoch) throw new Error('Delegation lacks accepted input.');
  const response = s.operations[g.responseRef]!;
  const phase = (response.result as { phase?: string } | null)?.phase;
  if (response.status === 'rejected' || phase === 'preparation-failed' || phase === 'preparing' && !scoped) throw new Error('Delegation preparation expired or missing.');
  const id = `grant:${g.requestRef}`; const payload = canonical(g);
  if (s.operations[id]) {
    if (s.operations[id]!.payload !== payload) throw new Error('Grant changed.');
    return { state: s, events: [], value: null };
  }
  if (Object.values(s.operations).some(o => {
    if (!o.id.startsWith('grant:')) return false;
    const prior = grantOf(o)!;
    return prior.turn === g.turn && (prior.operation !== null || !prior.revoked && prior.epoch === g.epoch);
  })) throw new Error('Delegation limit for input.');
  const value: VoiceGrant = { turn: g.turn, responseRef: g.responseRef, epoch: g.epoch, targets: [...g.targets], operation: null, payload: null, revoked: false };
  s.operations[id] = { id, payload, result: value, status: 'accepted', effect: 'none', delivery: 'unknown' }; s.version++;
  return { state: s, events: [{ kind: 'voice.delegation', data: { requestRef: g.requestRef, turn: g.turn } }], value: null };
}
export interface VoiceCallFields { epoch: number; responseId: string; callId: string; name: 'run_agent'; status: 'completed'; arguments: string; }
export interface VoiceDelegationFields { requestRef: string; agentId: string; request: string; operationRef?: string; }
export interface VoiceCallAdmission { fresh: boolean; operation: VoiceOperation; }
/** Pure call-key competition, shared by live claims and consumed-operation inspection. */
export function reduceVoiceCall(s: VoiceState, call: VoiceCallFields, args: VoiceDelegationFields): VoiceCommit<VoiceCallAdmission> {
  const payload = canonical(args); const key = callKey(call.epoch, call.callId); const prior = s.operations[key];
  if (callWasClosed(prior)) throw new Error('Provider call was closed before dispatch.');
  if (prior && prior.payload !== payload) throw new Error('Provider call arguments changed.');
  if (args.operationRef) {
    const existing = s.operations[args.operationRef]; const grant = grantOf(s.operations[`grant:${args.requestRef}`]);
    const { operationRef: _reference, ...original } = args;
    if (!existing || grant?.operation !== args.operationRef || !grant.targets.includes(args.agentId) || existing.payload !== canonical(original)) throw new Error('Unknown or changed operation reference.');
    s.operations[key] ??= { id: key, payload, status: 'accepted', effect: 'none', delivery: 'unknown', result: { taskRef: existing.id } }; s.version++;
    return { state: s, events: [], value: { fresh: false, operation: existing } };
  }
  if (s.providerEpoch !== call.epoch) throw new Error('Stale provider call.');
  const permit = s.operations[`eligibility:${call.epoch}:${call.callId}`]; const evidence = permit?.result;
  if (!permit || permit.effect !== 'complete' || !object(evidence) || evidence.eligibility !== 'completed' || evidence.responseId !== call.responseId) throw new Error('No durable terminal tool permit.');
  const grant = grantOf(s.operations[`grant:${args.requestRef}`]);
  if (!grant || grant.revoked || grant.epoch !== call.epoch || responseIdOf(s.operations[grant.responseRef]) !== call.responseId || !grant.targets.includes(args.agentId)) throw new Error('No eligible delegation grant.');
  if (grant.payload !== null && grant.payload !== payload) throw new Error('Delegation payload changed.');
  const id = grant.operation ?? `task:${args.requestRef}`;
  if (grant.operation) return { state: s, events: [], value: { fresh: false, operation: s.operations[id]! } };
  grant.operation = id; grant.payload = payload; s.pendingTasks.push(id); s.backendWorking = true;
  const operation: VoiceOperation = { id, payload, status: 'intent', effect: 'unknown', delivery: 'unknown', result: { taskRef: id, status: 'unknown' } };
  s.operations[id] = operation;
  s.operations[key] = { id: key, payload, status: 'accepted', effect: 'none', delivery: 'unknown', result: { taskRef: id } }; s.version++;
  return { state: s, events: [{ kind: 'voice.operation', data: { taskRef: id, status: 'intent' } }], value: { fresh: true, operation } };
}
