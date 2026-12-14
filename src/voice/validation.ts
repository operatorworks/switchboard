import type { VoiceJson } from './contracts.js';
export function integer(value: number, min = 0, max = Number.MAX_SAFE_INTEGER): number {
  if (!Number.isSafeInteger(value) || value < min || value > max) throw new TypeError('Invalid voice integer.');
  return value;
}
export function identifier(value: string): string {
  if (typeof value !== 'string' || ['__proto__', 'constructor', 'prototype'].includes(value) || !/^[A-Za-z0-9_.:/-]{1,256}$/.test(value)) throw new TypeError('Invalid voice identifier.');
  return value;
}
export function boundedJson<T>(value: T, maxBytes = 100000, maxNodes = 20000): T {
  let nodes = 0;
  function visit(node: unknown, depth: number): void {
    if (++nodes > maxNodes || depth > 32) throw new TypeError('Voice JSON exceeds bounds.');
    if (node === null || typeof node === 'string' || typeof node === 'boolean') return;
    if (typeof node === 'number' && Number.isFinite(node)) return;
    if (typeof node !== 'object' || node === null) throw new TypeError('Invalid voice JSON.');
    if (!Array.isArray(node) && Object.getPrototypeOf(node) !== Object.prototype && Object.getPrototypeOf(node) !== null) throw new TypeError('Invalid voice JSON object.');
    for (const key of Object.keys(node)) {
      const descriptor = Object.getOwnPropertyDescriptor(node, key);
      if (!descriptor || !('value' in descriptor)) throw new TypeError('Voice JSON must have data properties.');
      visit(descriptor.value, depth + 1);
    }
  }
  visit(value, 0);
  const encoded = JSON.stringify(value);
  if (new TextEncoder().encode(encoded).length > maxBytes) throw new TypeError('Voice JSON exceeds byte limit.');
  return JSON.parse(encoded) as T;
}
export function canonical(value: unknown): string {
  const copy = boundedJson(value) as VoiceJson;
  function sort(node: VoiceJson): VoiceJson {
    if (Array.isArray(node)) return node.map(sort);
    if (node !== null && typeof node === 'object') return Object.fromEntries(Object.keys(node).sort().map(k => [k, sort(node[k]!)]));
    return node;
  }
  return JSON.stringify(sort(copy));
}
/** Expected admission rejection, distinct from a failed store or lost owner lease. */
export class VoiceAdmissionError extends Error {}
export class VoiceLeaseLostError extends Error {}

/** The commit may have succeeded; resolve its existing receipt before classifying uncertainty. */
export class VoiceJournalNotificationLostError extends Error {}
