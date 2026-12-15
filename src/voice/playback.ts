import { hostTimestamp, durationMs, hostRetentionExpired, compareHostTimestamps, latestHostTimestamp } from './clock.js';
import type { HostTimestamp } from './clock.js';
import type { PlaybackGeneration, PlayedAck, VoiceState, VoiceCommit } from './contracts.js';
import { voiceDefaults } from './contracts.js';
import { integer, identifier } from './validation.js';
export function mergePlayedAck(state: VoiceState, ack: PlayedAck, now: HostTimestamp): PlaybackGeneration {
  identifier(ack.generation); identifier(ack.rendererId); identifier(ack.clockDomain);
  integer(ack.offset); integer(ack.mediaEpoch, 1); integer(ack.rendererLease, 1); integer(ack.renderRate, 8000, 192000);
  if (!Number.isFinite(ack.timestamp) || ack.timestamp < 0 || ack.evidence !== 'sample-rendered'
    || !['playing', 'stopped', 'drained'].includes(ack.status)) throw new TypeError('Invalid played ACK.');
  const g = state.generations[ack.generation];
  if (!g || (g.retiredAt !== null && hostRetentionExpired(now, hostTimestamp(g.retiredAt), durationMs(voiceDefaults.retiredMs)))
    || g.rendererId !== ack.rendererId || g.rendererLease !== ack.rendererLease || g.mediaEpoch !== ack.mediaEpoch
    || g.renderRate !== ack.renderRate || ack.offset > g.issued || (ack.status === 'drained' && ack.offset !== g.issued)) {
    throw new Error('Played ACK identity or range rejected.');
  }
  const lowerTerminal = ack.status !== 'playing' && ack.offset < g.offset;
  const conflictingTerminal = g.status !== 'playing' && ack.status !== 'playing' && g.status !== ack.status && g.offset !== ack.offset;
  const resolvesTail = g.missingTail === true && g.retiredAt !== null && ack.status === 'drained' && ack.offset === g.issued && g.status === 'playing';
  const uncertain = (g.uncertain && !resolvesTail) || lowerTerminal || conflictingTerminal;
  return { ...g, offset: Math.max(g.offset, ack.offset), uncertain,
    ...(g.missingTail !== undefined ? { missingTail: g.missingTail && !lowerTerminal && !conflictingTerminal } : {}),
    status: g.status === 'playing' ? ack.status : g.status };

}
export function retirePlayback(state: VoiceState, now: HostTimestamp, generationIds?: readonly string[]): void {
  for (const g of Object.values(state.generations)) if (g.retiredAt === null && (!generationIds || generationIds.includes(g.id))) {
    g.missingTail = !g.uncertain && g.offset < g.issued; g.retiredAt = now; g.uncertain = g.offset < g.issued || g.uncertain;
  }
  const retired = Object.values(state.generations).filter(g => g.retiredAt !== null).sort((a, b) => compareHostTimestamps(hostTimestamp(a.retiredAt!), hostTimestamp(b.retiredAt!)));
  for (const g of retired) state.retiredEvidence[g.id] = { offset: g.offset, renderRate: g.renderRate, uncertain: g.uncertain || g.offset < g.issued };
  for (const g of retired.slice(0, Math.max(0, retired.length - voiceDefaults.retiredGenerations))) delete state.generations[g.id];
  refreshVoicePlayback(state);
}
/** Only fully aligned spans can become words in the heard view. */
export function heardSpan(generation: PlaybackGeneration, endSample: number, alignmentQualified: boolean): 'heard' | 'unknown' {
  integer(endSample, 1);
  return alignmentQualified && generation.offset >= endSample ? 'heard' : 'unknown';
}
export function providerCutoff(g: PlaybackGeneration): number {
  // A generation must have a host-verified monotonic linear resampling map.
  return Math.floor(Math.min(g.sourceSamples, g.offset * g.providerRate / g.renderRate) * 1000 / g.providerRate);
}

/** Pure ACK transaction shared by real host journals and controlled stores. */
export function applyVoicePlayedAck(state: VoiceState, ack: PlayedAck, now: HostTimestamp): VoiceCommit<PlaybackGeneration> {
  state.lastHostTime = latestHostTimestamp(hostTimestamp(state.lastHostTime), now);
  const prior = state.generations[ack.generation];
  const previous = prior?.offset ?? 0;
  const generation = mergePlayedAck(state, ack, now);
  if (prior && JSON.stringify(prior) === JSON.stringify(generation)) return { state, events: [], value: generation };
  state.generations[generation.id] = generation;
  if (generation.retiredAt !== null) state.retiredEvidence[generation.id] = { offset: generation.offset, renderRate: generation.renderRate, uncertain: generation.uncertain };
  refreshVoicePlayback(state);
  if (generation.retiredAt === null && generation.offset > previous) state.lastActivityAt = now;
  return { state, events: [{ kind: 'voice.playback', data: { generation: generation.id, offset: generation.offset, status: generation.status, uncertain: generation.uncertain } }], value: generation };
}

export function scheduledOutput(state: import('./contracts.js').VoiceReadState): boolean {
  return Object.values(state.generations).some(g => g.retiredAt === null && g.status === 'playing' && g.offset < g.issued);
}
export function deriveListening(state: import('./contracts.js').VoiceReadState): boolean {
  return state.connection === 'ready' && !state.muted && (state.settings?.aecQualified === true || !scheduledOutput(state));
}
export function refreshVoicePlayback(state: VoiceState): void {
  state.speaking = scheduledOutput(state);
  state.listening = deriveListening(state);
}
