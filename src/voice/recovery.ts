import { integer } from './validation.js';
import { voiceDefaults } from './contracts.js';
export function voiceRecoveryDelay(attempt: number, jitter: number): number | null {
  integer(attempt);
  if (!Number.isFinite(jitter) || jitter < 0 || jitter > 1) throw new TypeError('Invalid recovery jitter.');
  if (attempt >= voiceDefaults.attempts) return null;
  return Math.min(5000, Math.floor(250 * 2 ** attempt * (0.75 + jitter / 2)));
}
export type VoiceScheduler = (delayMs: number, callback: () => void) => () => void;
export const scheduleVoiceTimer: VoiceScheduler = (delay, callback) => { const timer = setTimeout(callback, delay); return () => clearTimeout(timer); };
export async function withVoiceDeadline<T>(work: Promise<T>, delay: number, schedule: VoiceScheduler = scheduleVoiceTimer): Promise<T> {
  let cancel = () => {};
  try { return await Promise.race([work, new Promise<never>((_, reject) => { cancel = schedule(delay, () => reject(new Error('Voice write deadline.'))); })]); }
  finally { cancel(); }
}
