import type { VoiceClock } from './contracts.js';
declare const domain: unique symbol;
export type HostTimestamp = number & { readonly [domain]: 'host' };
export type ProviderDeadlineUtc = number & { readonly [domain]: 'provider' };
export type ElapsedTimestamp = number & { readonly [domain]: 'elapsed' };
export type DurationMs = number & { readonly [domain]: 'duration' };
function finite(value: number): number {
  if (!Number.isFinite(value) || value < 0) throw new TypeError('Invalid voice time.');
  return value;
}
export const hostTimestamp = (value: number): HostTimestamp => finite(value) as HostTimestamp;
export const providerDeadlineUtc = (value: number): ProviderDeadlineUtc => finite(value) as ProviderDeadlineUtc;
export const elapsedTimestamp = (value: number): ElapsedTimestamp => finite(value) as ElapsedTimestamp;
export const durationMs = (value: number): DurationMs => finite(value) as DurationMs;
export const addHostDuration = (time: HostTimestamp, duration: DurationMs): HostTimestamp => hostTimestamp(time + duration);
export const addProviderDuration = (time: ProviderDeadlineUtc, duration: DurationMs): ProviderDeadlineUtc => providerDeadlineUtc(time + duration);
export const addElapsedDuration = (time: ElapsedTimestamp, duration: DurationMs): ElapsedTimestamp => elapsedTimestamp(time + duration);
export const hostReached = (now: HostTimestamp, deadline: HostTimestamp): boolean => now >= deadline;
export const providerReached = (now: ProviderDeadlineUtc, deadline: ProviderDeadlineUtc): boolean => now >= deadline;
export const elapsedReached = (now: ElapsedTimestamp, deadline: ElapsedTimestamp): boolean => now >= deadline;
export const hostBefore = (time: HostTimestamp, other: HostTimestamp): boolean => time < other;
export const latestHostTimestamp = (time: HostTimestamp, other: HostTimestamp): HostTimestamp => hostTimestamp(Math.max(time, other));
export const compareHostTimestamps = (time: HostTimestamp, other: HostTimestamp): number => time < other ? -1 : time > other ? 1 : 0;
export const hostRetentionExpired = (now: HostTimestamp, retired: HostTimestamp, retention: DurationMs): boolean => now > addHostDuration(retired, retention);
export interface VoiceHostClock { now(): HostTimestamp; }
/** One session anchor. A transient provider wall-clock step is never retained here. */
export function createVoiceHostClock(raw: VoiceClock): VoiceHostClock {
  const bootUtc = hostTimestamp(raw.utc()); const bootElapsed = elapsedTimestamp(raw.now());
  return Object.freeze({ now: () => hostTimestamp(Math.max(hostTimestamp(raw.utc()), bootUtc + Math.max(0, elapsedTimestamp(raw.now()) - bootElapsed))) });
}
export interface ProviderTimeSample { utc: ProviderDeadlineUtc; elapsed: ElapsedTimestamp; }
/** Pure conservative UTC estimate; process-local samples must never be hydrated. */
export function estimateProviderTime(previous: ProviderTimeSample | null, sample: ProviderTimeSample): ProviderTimeSample {
  return { elapsed: sample.elapsed, utc: providerDeadlineUtc(Math.max(sample.utc, previous ? previous.utc + Math.max(0, sample.elapsed - previous.elapsed) : sample.utc)) };
}
