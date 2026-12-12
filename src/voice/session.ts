import type { MediaAttachment, PlayedAck, PlaybackGeneration, VoiceCommand, VoiceDescriptor, VoiceOperation, VoiceProviderConnection, VoiceSessionOptions, VoiceState } from './contracts.js';
import { boundedJson, canonical, identifier, integer } from './validation.js';
import { retirePlayback } from './playback.js';
import { VoiceRecovery } from './recovery.js';

export function initialVoiceState(descriptor: VoiceDescriptor, fence: number, now: number): VoiceState {
  for (const value of Object.values(descriptor)) identifier(value);
  integer(fence, 1); integer(now);
  return { schema: 1, descriptor: boundedJson(descriptor), fence, version: 0, sequence: 0,
    connection: 'opening', listening: false, speaking: false, backendWorking: false, muted: false,
    startedAt: now, lastActivityAt: now, reconnectExpiresAt: null, media: null, providerEpoch: 1, mediaEpochHighWater: 0, rendererLeaseHighWater: 0,
    settings: null, generationIds: [], retiredEvidence: {},
    operations: {}, generations: {}, acceptedTurns: {}, pending: [], materialized: null };
}
/** One local writer; cross-process ordering and durability are supplied by the qualified host journal. */
export function createVoiceSession(options: VoiceSessionOptions) {
  const { journal, clock, fence } = options;
  const descriptor = boundedJson(options.descriptor);
  const settings = boundedJson({ strategy: options.strategy.kind, model: options.strategy.model, voice: options.strategy.voice, budgets: { ...options.budgets }, aecQualified: options.aecQualified });
  for (const value of Object.values(descriptor)) identifier(value);
  integer(fence, 1);
  for (const value of Object.values(options.budgets)) if (!Number.isFinite(value) || value <= 0) throw new TypeError('Finite positive voice budgets and retention are required.');
  if (!options.strategy.model || !options.strategy.voice || !['cascade', 'speech-to-speech'].includes(options.strategy.kind)) throw new TypeError('Explicit voice strategy/model/voice required.');
  let provider: VoiceProviderConnection | undefined;
  let chain: Promise<unknown> = Promise.resolve();
  let recovery: VoiceRecovery | undefined;
  let blocked = false;
  const serialize = <T>(work: () => Promise<T>): Promise<T> => {
    const next = chain.then(work); chain = next.catch(() => {}); return next;
  };
  async function change(kind: string, mutate: (s: VoiceState) => void): Promise<void> {
    try {
      await journal.transact(fence, s => {
        if (s.schema !== 1 || canonical(s.descriptor as unknown as import('./contracts.js').VoiceJson) !== canonical(descriptor as unknown as import('./contracts.js').VoiceJson)) throw new Error('Voice descriptor mismatch.');
        mutate(s); s.version++;
        return { state: s, events: [{ kind, data: { connection: s.connection, listening: s.listening, speaking: s.speaking, backendWorking: s.backendWorking } }], value: undefined };
      });
    } catch (error) { blocked = true; options.stopRenderer(); throw error; }
  }
  async function connect(): Promise<void> {
    if (provider) throw new Error('Voice provider is already attached.');
    if (blocked) throw new Error('Journal reconciliation required.');
    const state = await journal.read();
    if (state.fence !== fence || clock.utc() >= state.startedAt + 2700000) throw new Error('Voice ownership or deadline expired.');
    if (!await options.reconcile(state)) throw new Error('Voice reconciliation pending.');
    await change('voice.session', s => {
      if (s.settings !== null && canonical(s.settings) !== canonical(settings)) throw new Error('Stored voice settings mismatch; open a new logical session.');
      s.settings = settings; s.connection = 'opening';
    });
    const next = await options.strategy.connect();
    try { await next.attach(); await change('voice.session', s => { s.connection = 'ready'; s.reconnectExpiresAt = null; s.listening = !s.muted; }); }
    catch (error) { await next.close(); throw error; }
    provider = next;
  }
  async function shutdown(reason: string): Promise<void> {
    recovery?.stop(); options.stopRenderer();
    try { await change('voice.session', s => { retirePlayback(s, clock.utc()); s.connection = 'closed'; s.listening = false; s.media = null; }); }
    finally { const prior = provider; provider = undefined; await prior?.close(); }
    void reason;
  }
  async function command(raw: VoiceCommand): Promise<VoiceOperation> {
    const command = boundedJson(raw, 8192);
    identifier(command.operationId); integer(command.fence, 1); integer(command.version);
    if (command.fence !== fence) throw new Error('Stale voice control fence.');
    const payload = canonical(Object.fromEntries(Object.entries(command).filter(([key]) => key !== 'version')));
    const admission = await journal.transact(fence, s => {
      const existing = s.operations[command.operationId];
      if (existing) {
        if (existing.payload !== payload) throw new Error('Voice operation payload changed.');
        return { state: s, events: [], value: { fresh: false, operation: existing } };
      }
      if (blocked || s.version !== command.version || s.connection !== 'ready') throw new Error('Voice control precondition rejected.');
      const capability = command.kind === 'commit-input' ? provider?.capabilities.commitInput
        : command.kind === 'interrupt-speech' ? provider?.capabilities.clear : undefined;
      if (capability && !capability.available) throw new Error('Unsupported voice control.');
      if (!['mute', 'commit-input', 'interrupt-speech', 'request-task-cancel', 'finish'].includes(command.kind)) throw new Error('Unsupported voice control.');
      if (command.kind === 'request-task-cancel' && !options.requestTaskCancel) throw new Error('Task cancellation unsupported.');
      if (command.kind === 'mute' && typeof command.muted !== 'boolean') throw new TypeError('Invalid mute.');
      if (command.kind === 'request-task-cancel') identifier(command.taskRef);
      const op: VoiceOperation = { id: command.operationId, payload, status: 'intent', effect: 'unknown', delivery: 'unknown', result: null };
      s.operations[op.id] = op; s.version++;
      if (command.kind === 'interrupt-speech' || command.kind === 'finish') retirePlayback(s, clock.utc());
      return { state: s, events: [{ kind: 'voice.operation', data: { id: op.id, status: 'intent' } }], value: { fresh: true, operation: op } };
    });
    // Intent-only/unknown replay never crosses an effect boundary again.
    if (!admission.fresh) return admission.operation;
    let result: import('./contracts.js').VoiceJson = null;
    let status: VoiceOperation['status'] = 'accepted';
    try {
      if (command.kind === 'mute') await change('voice.media', s => { s.muted = command.muted; s.listening = !command.muted && (options.aecQualified || !s.speaking); });
      else if (command.kind === 'commit-input') await provider!.commitInput();
      else if (command.kind === 'interrupt-speech') {
        options.stopRenderer(); await provider!.clear();
      } else if (command.kind === 'request-task-cancel') result = boundedJson(await options.requestTaskCancel!(command.taskRef));
      else await shutdown('finish');
    } catch { status = 'outcome-unknown'; }
    try {
      return await journal.transact(fence, s => {
        const op = s.operations[command.operationId]!;
        op.status = status; op.effect = status === 'accepted' ? 'complete' : 'unknown'; op.result = result; s.version++;
        return { state: s, events: [{ kind: 'voice.operation', data: { id: op.id, status: op.status } }], value: op };
      });
    } catch (error) { blocked = true; options.stopRenderer(); throw error; }
  }
  return {
    open: () => serialize(connect),
    command: (c: VoiceCommand) => serialize(() => command(c)),
    attachMedia: (raw: MediaAttachment) => serialize(async () => {
      const media = boundedJson(raw); identifier(media.rendererId); integer(media.rendererLease, 1); integer(media.mediaEpoch, 1); integer(media.renderRate, 8000, 192000);
      await change('voice.media', s => {
        if (s.connection !== 'ready' || (media.mediaEpoch <= s.mediaEpochHighWater || media.rendererLease <= s.rendererLeaseHighWater)) throw new Error('Stale media attachment.');
        retirePlayback(s, clock.utc()); s.media = media; s.mediaEpochHighWater = media.mediaEpoch; s.rendererLeaseHighWater = media.rendererLease;
      });
    }),
    capture: (pcm: Uint8Array) => serialize(async () => {
      const s = await journal.read();
      if (blocked || s.fence !== fence || s.connection !== 'ready' || !s.media || s.muted
        || (!options.aecQualified && s.speaking)) return false;
      if (pcm.length % 2 || pcm.length > options.budgets.captureMs * 48) throw new Error('Capture exceeds negotiated bounds.');
      await provider!.capture(pcm.slice()); return true;
    }),
    issuePlayback: (raw: PlaybackGeneration) => serialize(async () => {
      const g = boundedJson(raw); identifier(g.id); integer(g.issued); integer(g.sourceSamples); integer(g.providerRate, 8000, 192000);
      await change('voice.playback', s => {
        const media = s.media;
        if (blocked || !media || s.connection !== 'ready' || g.offset !== 0 || g.retiredAt !== null || g.status !== 'playing'
          || g.rendererId !== media.rendererId || g.rendererLease !== media.rendererLease || g.mediaEpoch !== media.mediaEpoch || g.renderRate !== media.renderRate
          || s.generationIds.includes(g.id) || s.generationIds.length >= 4096 || g.issued / g.renderRate * 1000 > options.budgets.hostAudioMs) throw new Error('Playback admission rejected.');
        s.generations[g.id] = g; s.generationIds.push(g.id); s.speaking = true; s.listening = options.aecQualified && !s.muted;
      });
    }),
    played: (raw: PlayedAck) => serialize(async () => {
      try { return await journal.mergePlayedAck(fence, boundedJson(raw), clock.utc()); }
      catch (error) { options.stopRenderer(); throw error; }
    }),
    acceptTurn: (id: string, text: string) => serialize(async () => {
      identifier(id); if (typeof text !== 'string' || text.length > options.budgets.textBytes) throw new TypeError('Turn exceeds bounds.');
      return journal.transact(fence, s => {
        if (Object.hasOwn(s.acceptedTurns, id)) {
          if (s.acceptedTurns[id] !== text) throw new Error('Changed accepted turn.');
          return { state: s, events: [], value: 'duplicate' as const };
        }
        if (blocked || s.connection !== 'ready' || s.pending.length >= 2) return { state: s, events: [{ kind: 'voice.gap', data: { turn: id, reason: 'overflow' } }], value: 'overflow' as const };
        s.acceptedTurns[id] = text; s.pending.push(id); s.backendWorking = true; s.lastActivityAt = clock.utc(); s.version++;
        return { state: s, events: [{ kind: 'voice.input', data: { turn: id, text } }], value: 'accepted' as const };
      });
    }),
    settleTurn: (id: string) => serialize(() => change('voice.task', s => { s.pending = s.pending.filter(x => x !== id); s.backendWorking = s.pending.length > 0; })),
    observe: (after: number, limit = 256) => journal.replay(integer(after), integer(limit, 1, 1024)),
    transportLost: () => serialize(async () => {
      options.stopRenderer(); const prior = provider; provider = undefined; await prior?.close();
      await change('voice.gap', s => { retirePlayback(s, clock.utc()); s.connection = 'reconnecting'; s.listening = false;
        s.reconnectExpiresAt ??= clock.utc() + 30000; s.media = null; s.providerEpoch++; });
      const s = await journal.read(); recovery = new VoiceRecovery(s.reconnectExpiresAt!, () => 0.5);
    }),
    nextRetry: () => recovery?.next(clock.utc()) ?? null,
    resume: () => serialize(async () => { const s = await journal.read();
      if (s.connection === 'failed' || clock.utc() >= s.startedAt + 2700000) throw new Error('Logical voice session expired.');
      if (s.connection === 'reconnecting' && clock.utc() >= (s.reconnectExpiresAt ?? 0)) throw new Error('Automatic reconnect grace expired.');
      blocked = false; await connect();
    }),
    tick: () => serialize(async () => { const s = await journal.read();
      if (clock.utc() >= s.startedAt + 2700000 || clock.utc() >= s.lastActivityAt + 300000) await shutdown('deadline');
    }),
    close: () => serialize(() => shutdown('close')),
  };
}
export type VoiceSession = ReturnType<typeof createVoiceSession>;
