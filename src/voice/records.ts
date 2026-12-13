import type { VoiceJson, VoiceOperation, VoiceState } from './contracts.js';
import { integer } from './validation.js';
export interface VoiceGrant extends Record<string, VoiceJson> {
  turn: string; responseRef: string; epoch: number; targets: string[];
  operation: string | null; payload: string | null; revoked: boolean;
}
export type VoiceResponseState = { phase: 'queued' | 'preparing' | 'creating' | 'preparation-failed'; origin: 'input' | 'tool-result' | 'completion' }
  | { responseId: string; status: string; origin: 'input' | 'tool-result' | 'completion' };
export const responseKey = (epoch: number, ref: string) => `response:${epoch}:${ref}`;
export const callKey = (epoch: number, id: string) => `call:${epoch}:${id}`;
export const deliveryKey = (epoch: number, id: string) => `delivery:${epoch}:${id}`;
function object(value: VoiceJson): value is Record<string, VoiceJson> {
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
