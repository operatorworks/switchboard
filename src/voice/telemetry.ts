import { identifier } from './validation.js';
export interface VoiceStageTime { stage: string; timestamp: number; clockDomain: string; uncertaintyMs: number; }
/** No unsynchronized subtraction. A host may supply previously qualified mapped timestamps. */
export function voiceStageLatency(start: VoiceStageTime, end: VoiceStageTime): { milliseconds: number; uncertaintyMs: number } | null {
  if (start.clockDomain !== end.clockDomain) return null;
  if (![start.timestamp, end.timestamp, start.uncertaintyMs, end.uncertaintyMs].every(n => Number.isFinite(n) && n >= 0) || end.timestamp < start.timestamp) throw new TypeError('Invalid stage clock.');
  return { milliseconds: end.timestamp - start.timestamp, uncertaintyMs: start.uncertaintyMs + end.uncertaintyMs };
}
/** Metadata-only telemetry schema: reject arbitrary content rather than attempting probabilistic redaction. */
export function voiceTelemetry(raw: Record<string, unknown>) {
  const allowed = ['sessionId', 'turnId', 'generationId', 'providerEpoch', 'clockDomain', 'evidence', 'stage', 'timestamp', 'unit', 'scope', 'finality', 'value'];
  const result: Record<string, string | number | null> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (!allowed.includes(key)) throw new TypeError('Voice telemetry content field rejected.');
    if (value === null) result[key] = null;
    else if (typeof value === 'number' && Number.isFinite(value) && value >= 0) result[key] = value;
    else if (typeof value === 'string') result[key] = identifier(value);
    else throw new TypeError('Invalid voice telemetry value.');
  }
  for (const key of ['sessionId', 'turnId', 'generationId', 'providerEpoch', 'clockDomain', 'evidence']) if (!Object.hasOwn(result, key)) throw new TypeError('Voice telemetry correlation must be explicit, including null.');
  return Object.freeze(result);
}
