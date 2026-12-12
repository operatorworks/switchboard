import { integer } from './validation.js';
export class VoiceRecovery {
  private attempt = 0;
  private stopped = false;
  constructor(readonly expiresAt: number, private readonly random: () => number) { integer(expiresAt); }
  next(now: number): number | null {
    integer(now);
    if (this.stopped || now >= this.expiresAt || this.attempt >= 8) return null;
    const jitter = this.random();
    if (!Number.isFinite(jitter) || jitter < 0 || jitter > 1) throw new TypeError('Invalid recovery jitter.');
    const delay = Math.floor(Math.min(5000, 250 * 2 ** this.attempt++) * (0.75 + jitter / 2));
    return now + delay < this.expiresAt ? delay : null;
  }
  stop(): void { this.stopped = true; }
}
/** Each execution lane admits one active and one waiting turn. */
export class VoiceLane<T> {
  private active: T | undefined;
  private waiting: T | undefined;
  admit(value: T): 'active' | 'waiting' | 'overflow' {
    if (this.active === undefined) { this.active = value; return 'active'; }
    if (this.waiting === undefined) { this.waiting = value; return 'waiting'; }
    return 'overflow';
  }
  settle(): T | undefined { this.active = this.waiting; this.waiting = undefined; return this.active; }
}
export type VoiceScheduler = (delayMs: number, callback: () => void) => () => void;
export const scheduleVoiceTimer: VoiceScheduler = (delay, callback) => { const timer = setTimeout(callback, delay); return () => clearTimeout(timer); };
export async function withVoiceDeadline<T>(work: Promise<T>, delay: number, schedule: VoiceScheduler = scheduleVoiceTimer): Promise<T> {
  let cancel = () => {};
  try { return await Promise.race([work, new Promise<never>((_, reject) => { cancel = schedule(delay, () => reject(new Error('Voice write deadline.'))); })]); }
  finally { cancel(); }
}
