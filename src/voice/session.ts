import { createVoiceHostClock, addHostDuration, durationMs, hostTimestamp, hostReached, hostBefore, latestHostTimestamp } from './clock.js';
import type { HostTimestamp } from './clock.js';
import type { MediaAttachment, PlayedAck, PlaybackGeneration, VoiceCommand, VoiceDescriptor, VoiceOperation, VoiceProviderConnection, VoiceSessionOptions, VoiceState, VoiceCommit } from './contracts.js';
import { boundedJson, canonical, identifier, integer, VoiceAdmissionError, VoiceLeaseLostError } from './validation.js';
import { voiceDefaults } from './contracts.js';
import { retirePlayback, providerCutoff, deriveListening, refreshVoicePlayback } from './playback.js';
import { withVoiceDeadline, voiceRecoveryDelay } from './recovery.js';

export function initialVoiceState(descriptor: VoiceDescriptor, fence: number, now: HostTimestamp): VoiceState {
  for (const key of ['sessionId', 'conversationId', 'principal', 'scope', 'authorityRepo', 'ownerInstance'] as const) identifier(descriptor[key]);
  integer(fence, 1); integer(now);
  return { schema: 1, descriptor: boundedJson(descriptor), fence, version: 0, controlVersion: 0, sequence: 0,
    connection: 'opening', listening: false, speaking: false, backendWorking: false, muted: false,
    startedAt: now, lastActivityAt: now, lastHostTime: now, reconnectExpiresAt: null, reconnectAttempts: 0, media: null, providerEpoch: 1, mediaEpochHighWater: 0, rendererLeaseHighWater: 0,
    settings: null, providerState: null, generationIds: [], retiredEvidence: {},
    operations: {}, generations: {}, acceptedTurns: {}, pending: [], pendingTasks: [], materialized: null };
}
/** One local writer; cross-process ordering and durability are supplied by the qualified host journal. */
export function createVoiceSession(options: VoiceSessionOptions) {
  const { journal, clock, fence } = options;
  const hostClock = createVoiceHostClock(clock);
  const utcNow = hostClock.now;
  const descriptor = boundedJson(options.descriptor);
  const budgets = boundedJson(options.budgets); const aecQualified = options.aecQualified;
  const connectProvider = options.strategy.connect.bind(options.strategy);
  const settings = boundedJson({ strategy: options.strategy.kind, model: options.strategy.model, voice: options.strategy.voice, captureRate: options.captureRate, budgets: { ...budgets }, aecQualified: aecQualified });
  for (const key of ['sessionId', 'conversationId', 'principal', 'scope', 'authorityRepo', 'ownerInstance'] as const) identifier(descriptor[key]);
  integer(fence, 1);
  integer(options.captureRate, 16000, 24000);
  if (![16000, 24000].includes(options.captureRate)) throw new TypeError('Explicit capture rate required.');
  const captureBytesPerMs = options.captureRate * 2 / 1000;
  for (const key of ['currency', 'usage', 'journalBytes', 'retentionMs', 'captureMs', 'clientAudioMs', 'hostAudioMs', 'textBytes'] as const) if (!Object.hasOwn(budgets, key)) throw new TypeError('Missing voice budget.');
  for (const value of Object.values(budgets)) if (!Number.isFinite(value) || value <= 0) throw new TypeError('Finite positive voice budgets and retention are required.');
  if (typeof options.strategy.model !== 'string' || !options.strategy.model.trim() || options.strategy.model.length > 256 || typeof options.strategy.voice !== 'string' || !options.strategy.voice.trim() || options.strategy.voice.length > 256 || !['cascade', 'speech-to-speech'].includes(options.strategy.kind)) throw new TypeError('Explicit voice strategy/model/voice required.');
  let provider: VoiceProviderConnection | undefined;
  let chain: Promise<unknown> = Promise.resolve();
  let blocked = false; let captureStamp = 0; let captureBytes = 0; let captureCount = 0; let captureTail: Promise<unknown> = Promise.resolve();
  async function transact<T>(reduce: (state: VoiceState) => VoiceCommit<T>): Promise<T> {
    try { return await journal.transact(fence, reduce); }
    catch (error) { if (!(error instanceof VoiceAdmissionError)) { blocked = true; options.stopRenderer(); } throw error; }
  }
  const serialize = <T>(work: () => Promise<T>): Promise<T> => {
    const next = chain.then(work); chain = next.catch(() => {}); return next;
  };
  async function change(kind: string, mutate: (s: VoiceState) => void): Promise<void> {
    await transact(s => {
        if (s.schema !== 1 || canonical(s.descriptor as unknown as import('./contracts.js').VoiceJson) !== canonical(descriptor as unknown as import('./contracts.js').VoiceJson)) throw new Error('Voice descriptor mismatch.');
        mutate(s); refreshVoicePlayback(s); s.lastHostTime = latestHostTimestamp(hostTimestamp(s.lastHostTime), utcNow()); s.version++;
        return { state: s, events: [{ kind, data: { connection: s.connection, listening: s.listening, speaking: s.speaking, backendWorking: s.backendWorking, controlVersion: s.controlVersion, fence: s.fence } }], value: undefined };
      });
  }
  async function connect(): Promise<void> {
    if (provider) throw new Error('Voice provider is already attached.');
    if (blocked) throw new Error('Journal reconciliation required.');
    const state = await journal.read();
    if (!Number.isFinite(state.lastHostTime) || hostBefore(utcNow(), hostTimestamp(state.lastHostTime)) || state.fence !== fence || (hostReached(utcNow(), addHostDuration(hostTimestamp(state.startedAt), durationMs(voiceDefaults.logicalMs))) || (state.reconnectExpiresAt !== null && hostReached(utcNow(), hostTimestamp(state.reconnectExpiresAt))))) throw new Error('Voice ownership or deadline expired.');
    if (state.reconnectExpiresAt !== null && state.reconnectAttempts >= voiceDefaults.attempts) throw new VoiceAdmissionError('Automatic recovery exhausted.');
    if (!await options.reconcile(state)) throw new Error('Voice reconciliation pending.');
    await change('voice.session', s => {
      if (s.settings !== null && canonical(s.settings) !== canonical(settings)) throw new Error('Stored voice settings mismatch; open a new logical session.');
      s.settings = settings; s.connection = 'opening'; if (s.reconnectExpiresAt !== null) s.reconnectAttempts++;
    });
    let expired = false;
    const creating = journal.withFence(fence, current => connectProvider({ hostClock, providerEpoch: current.providerEpoch, fence }));
    void creating.then(next => { if (expired) void next.close().catch(() => {}); }, () => {});
    let next: VoiceProviderConnection;
    try { next = await withVoiceDeadline(creating, 2000, clock.schedule); }
    catch (error) { expired = true; throw error; }
    try { await withVoiceDeadline(journal.withFence(fence, () => next.attach()), 2000, clock.schedule); await change('voice.session', s => { if (hostReached(utcNow(), addHostDuration(hostTimestamp(s.startedAt), durationMs(voiceDefaults.logicalMs))) || (s.reconnectExpiresAt !== null && hostReached(utcNow(), hostTimestamp(s.reconnectExpiresAt)))) throw new Error('Attach deadline expired.'); s.connection = 'ready'; s.controlVersion++; s.reconnectExpiresAt = null;  }); }
    catch (error) { void next.close().catch(() => {}); throw error; }
    provider = next;
  }
  async function shutdown(reason: string): Promise<void> {
    if ((await journal.read()).connection === 'closed') return;
    captureStamp++; options.stopRenderer();
    try { await change('voice.session', s => { retirePlayback(s, utcNow()); s.connection = 'closed'; s.media = null; s.providerEpoch++; }); }
    finally { const prior = provider; provider = undefined; if (prior) await withVoiceDeadline(prior.close(), 2000, clock.schedule); }
    void reason;
  }
  const effect = <T>(write: () => T | Promise<T>) => withVoiceDeadline(journal.withFence(fence, write), 2000, clock.schedule);
  async function command(raw: VoiceCommand): Promise<VoiceOperation> {
    const command = boundedJson(raw, 8192);
    identifier(command.operationId); integer(command.fence, 1); integer(command.version);
    if (command.fence !== fence) throw new VoiceAdmissionError('Stale voice control fence.');
    const payload = canonical(Object.fromEntries(Object.entries(command).filter(([key]) => key !== 'version' && key !== 'fence')));
    const admission = await transact(s => {
      const existing = s.operations[`control:${command.operationId}`];
      if (existing) {
        if (existing.payload !== payload) throw new VoiceAdmissionError('Voice operation payload changed.');
        return { state: s, events: [], value: { fresh: false, operation: existing, playback: [] as PlaybackGeneration[], retirementIds: [] as string[] } };
      }
      if (blocked || !provider || s.controlVersion !== command.version || s.connection !== 'ready') throw new VoiceAdmissionError('Voice control precondition rejected.');
      const capability = command.kind === 'commit-input' ? provider?.capabilities.commitInput
        : command.kind === 'interrupt-speech' ? provider?.capabilities.clear : undefined;
      if (capability && !capability.available) throw new VoiceAdmissionError('Unsupported voice control.');
      if (!['mute', 'commit-input', 'interrupt-speech', 'request-task-cancel', 'finish'].includes(command.kind)) throw new VoiceAdmissionError('Unsupported voice control.');
      if (command.kind === 'request-task-cancel' && !options.requestTaskCancel) throw new VoiceAdmissionError('Task cancellation unsupported.');
      if (command.kind === 'mute' && typeof command.muted !== 'boolean') throw new VoiceAdmissionError('Invalid mute.');
      if (command.kind === 'request-task-cancel') identifier(command.taskRef);
      const op: VoiceOperation = { id: command.operationId, payload, status: 'intent', effect: 'unknown', delivery: 'unknown', result: null };
      s.operations[`control:${op.id}`] = op; s.version++; s.controlVersion++;
      const playback = Object.values(s.generations).filter(g => g.retiredAt === null && g.status !== 'drained' && g.offset < g.issued && g.providerItem !== null);
      return { state: s, events: [{ kind: 'voice.operation', data: { id: op.id, status: 'intent', controlVersion: s.controlVersion } }], value: { fresh: true, operation: op, playback, retirementIds: Object.values(s.generations).filter(g => g.retiredAt === null).map(g => g.id) } };
    });
    // Intent-only/unknown replay never crosses an effect boundary again.
    if (!admission.fresh) return admission.operation;
    let result: import('./contracts.js').VoiceJson = null;
    let status: VoiceOperation['status'] = 'accepted';
    let retirementIds: readonly string[] = admission.retirementIds ?? [];
    let providerRetired = false;
    try {
      if (command.kind === 'mute') { captureStamp++; await change('voice.media', s => { s.muted = command.muted;  }); }
      else if (command.kind === 'commit-input') await effect(() => provider!.commitInput());
      else if (command.kind === 'interrupt-speech') {
        captureStamp++; options.stopRenderer(); const plan = await (provider!.finishInterrupt ? provider!.clear(command.operationId) : effect(() => provider!.clear(command.operationId)));
        if (plan) {
          if (plan.interruptionId !== command.operationId || plan.providerEpoch !== (await journal.read()).providerEpoch) throw new VoiceAdmissionError('Mismatched interrupt plan.');
          retirementIds = plan.retirementIds; providerRetired = !!provider!.finishInterrupt;
        }
        const targets = plan?.targets ?? admission.playback.map(g => ({ generationIds: [g.id], item: g.providerItem!, contentIndex: g.contentIndex }));
        if (provider!.capabilities.truncate.available) for (const target of targets) {
          const current = await journal.read();
          const cutoffs = target.generationIds.map(id => {
            const latest = current.generations[id];
            if (!latest || latest.providerItem !== target.item || latest.contentIndex !== target.contentIndex) throw new VoiceAdmissionError('Interrupt target identity changed.');
            return providerCutoff(latest);
          });
          const truncate = current.operations[`truncate:${plan?.providerEpoch}:${target.item}:${target.contentIndex}`];
          if (!truncate || truncate.status === 'rejected' && truncate.effect === 'none') {
            if (provider!.finishInterrupt && plan) await provider!.truncate(target.item, target.contentIndex, truncate ? (JSON.parse(truncate.payload) as { milliseconds: number }).milliseconds : Math.min(...cutoffs));
            else await effect(() => provider!.truncate(target.item, target.contentIndex, Math.min(...cutoffs)));
          }
        }
        await provider!.finishInterrupt?.(command.operationId);
      } else if (command.kind === 'request-task-cancel') result = boundedJson(await effect(() => options.requestTaskCancel!(command.taskRef)));
      else await shutdown('finish');
    } catch { status = 'outcome-unknown'; }
    return transact(s => {
        const op = s.operations[`control:${command.operationId}`]!;
        if (status === 'accepted' && command.kind === 'interrupt-speech' && !providerRetired) { retirePlayback(s, utcNow(), retirementIds); refreshVoicePlayback(s); }
        op.status = status; op.effect = status === 'accepted' ? 'complete' : 'unknown'; op.result = result; s.version++;
        return { state: s, events: [{ kind: 'voice.operation', data: { id: op.id, status: op.status, controlVersion: s.controlVersion } }], value: op };
      });
  }
  return {
    open: () => serialize(async () => {
      if ((await journal.read()).connection === 'closed') throw new VoiceAdmissionError('Intentional close requires manual Resume.');
      await connect();
    }),
    command: (c: VoiceCommand) => serialize(() => command(c)),
    attachMedia: (raw: MediaAttachment) => serialize(async () => {
      const media = boundedJson(raw); identifier(media.rendererId); integer(media.rendererLease, 1); integer(media.mediaEpoch, 1); integer(media.renderRate, 8000, 192000);
      await change('voice.media', s => {
        if (s.connection !== 'ready' || (media.mediaEpoch <= s.mediaEpochHighWater || media.rendererLease <= s.rendererLeaseHighWater)) throw new VoiceAdmissionError('Stale media attachment.');
        retirePlayback(s, utcNow()); s.media = media; s.mediaEpochHighWater = media.mediaEpoch; s.rendererLeaseHighWater = media.rendererLease; s.controlVersion++;
      }); captureStamp++;
    }),
    capture: (raw: Uint8Array, source: import('./contracts.js').VoiceCaptureSource): Promise<boolean> => {
      if (captureCount >= 256 || !source || source.fence !== fence || !raw.length || raw.length % 2 || raw.length > budgets.captureMs * captureBytesPerMs || captureBytes + raw.length > budgets.captureMs * captureBytesPerMs) return Promise.resolve(false);
      const identity = boundedJson(source); const stamp = captureStamp; const capturedAt = clock.now(); const pcm = new Uint8Array(raw); captureBytes += pcm.length; captureCount++;
      const eligible = (s: import('./contracts.js').VoiceReadState) => stamp === captureStamp && !blocked && s.fence === fence && s.connection === 'ready' && s.media !== null
        && deriveListening(s)
        && identity.rendererId === s.media.rendererId && identity.rendererLease === s.media.rendererLease && identity.mediaEpoch === s.media.mediaEpoch;
      // Receipt-time gating is independent of a held capture write. Never replay echo after drain.
      const admission = journal.read().then(eligible).catch(() => { blocked = true; options.stopRenderer(); return false; });
      const work = captureTail.then(async () => {
        if (!await admission || clock.now() - capturedAt > budgets.captureMs || !eligible(await journal.read())) return false;
        const current = provider; if (!current) return false;
        const epoch = (await journal.read()).providerEpoch;
        const fresh = () => stamp === captureStamp && !blocked && clock.now() - capturedAt <= budgets.captureMs;
        const physicalAdmission: import('./contracts.js').VoiceCaptureAdmission = Object.assign(
          (state?: import('./contracts.js').VoiceReadState) => fresh() && (!state || eligible(state) && state.providerEpoch === epoch),
          { enter: (write: () => void | Promise<void>) => journal.withFence(fence, state => {
            if (!fresh() || !eligible(state) || state.providerEpoch !== epoch) throw new VoiceAdmissionError('Capture retired before physical entry.');
            return write();
          }) });
        try { await withVoiceDeadline(journal.withFence(fence, state => {
          if (!physicalAdmission(state)) throw new VoiceAdmissionError('Capture retired before write entry.');
          return current.capture(pcm, physicalAdmission);
        }), 2000, clock.schedule); return true; }
        catch (error) { if (error instanceof VoiceAdmissionError) return false; blocked = true; options.stopRenderer(); throw error; }
      }).finally(() => { captureBytes -= pcm.length; captureCount--; });
      captureTail = work.catch(() => {}); return work;
    },
    issuePlayback: (raw: PlaybackGeneration) => serialize(async () => {
      const g = boundedJson(raw); identifier(g.id); integer(g.issued); integer(g.sourceSamples); integer(g.providerRate, 8000, 192000);
      await change('voice.playback', s => {
        const media = s.media;
        if (blocked || !media || s.connection !== 'ready' || g.offset !== 0 || g.retiredAt !== null || g.status !== 'playing'
          || g.rendererId !== media.rendererId || g.rendererLease !== media.rendererLease || g.mediaEpoch !== media.mediaEpoch || g.renderRate !== media.renderRate
          || s.generationIds.includes(g.id) || s.generationIds.length >= 4096 || g.issued / g.renderRate * 1000 > budgets.hostAudioMs) throw new VoiceAdmissionError('Playback admission rejected.');
        s.generations[g.id] = g; s.generationIds.push(g.id);
      });
    }),
    advancePlayback: (id: string, samples: number, sourceSamples: number) => serialize(() => change('voice.playback', s => {
      const g = s.generations[identifier(id)]; integer(samples, 1); integer(sourceSamples, 1);
      if (blocked || s.connection !== 'ready' || !g || g.retiredAt !== null || g.status !== 'playing' || !s.media || g.mediaEpoch !== s.media.mediaEpoch
        || (g.issued + samples - g.offset) / g.renderRate * 1000 > budgets.hostAudioMs) throw new VoiceAdmissionError('Issued range rejected.');
      g.issued = integer(g.issued + samples); g.sourceSamples = integer(g.sourceSamples + sourceSamples);
    })),
    played: async (raw: PlayedAck) => {
      try { return await journal.mergePlayedAck(fence, boundedJson(raw), utcNow()); }
      catch (error) { if (error instanceof VoiceLeaseLostError) { blocked = true; options.stopRenderer(); } throw error; }
    },
    acceptTurn: (input: { id: string; text: string; source: { kind: 'provider'; epoch: number } | { kind: 'manual' } }) => serialize(async () => {
      const { id, text, source } = boundedJson(input, budgets.textBytes * 6 + 8192); identifier(id);
      if (!source || (source.kind !== 'manual' && source.kind !== 'provider')) throw new VoiceAdmissionError('Input source required.');
      if (source.kind === 'provider') integer(source.epoch, 1); if (typeof text !== 'string' || new TextEncoder().encode(text).length > budgets.textBytes) throw new TypeError('Turn exceeds bounds.');
      return transact(s => {
        if (source.kind === 'provider' && source.epoch !== s.providerEpoch) throw new VoiceAdmissionError('Stale input provider epoch.');
        if (Object.hasOwn(s.acceptedTurns, id)) {
          if (s.acceptedTurns[id] !== text) throw new VoiceAdmissionError('Changed accepted turn.');
          return { state: s, events: [], value: 'duplicate' as const };
        }
        if (blocked || s.connection !== 'ready' || s.pending.length >= voiceDefaults.laneDepth) return { state: s, events: [{ kind: 'voice.gap', data: { turn: id, reason: 'overflow' } }], value: 'overflow' as const };
        s.acceptedTurns[id] = text; s.pending.push(id); s.backendWorking = true; s.lastActivityAt = utcNow(); s.version++;
        return { state: s, events: [{ kind: 'voice.input', data: { turn: id, text, source } }], value: 'accepted' as const };
      });
    }),
    settleTurn: (id: string) => serialize(() => change('voice.task', s => { s.pending = s.pending.filter(x => x !== id); s.backendWorking = s.pending.length > 0 || s.pendingTasks.length > 0; })),
    observe: async (after: number, limit = 256) => {
      const replay = await journal.replay(integer(after), integer(limit, 1, 1024));
      const snapshot = replay.snapshot;
      return boundedJson({ snapshot: snapshot ? { schema: snapshot.schema, sequence: snapshot.sequence, materialized: snapshot.materialized, playback: snapshot.playback } : null, envelopes: replay.envelopes }, budgets.journalBytes);
    },
    transportLost: (sourceEpoch: number) => serialize(async () => {
      const current = await journal.read(); integer(sourceEpoch, 1);
      if (current.connection !== 'ready' || sourceEpoch !== current.providerEpoch) return;
      captureStamp++;
      options.stopRenderer(); const prior = provider; provider = undefined;
      try { await change('voice.gap', s => { retirePlayback(s, utcNow()); s.connection = 'reconnecting'; s.listening = false;
        s.reconnectExpiresAt = addHostDuration(utcNow(), durationMs(voiceDefaults.reconnectMs)); s.reconnectAttempts = 0; s.media = null; s.providerEpoch++; s.controlVersion++; }); } finally { void prior?.close().catch(() => {}); }
    }),
    nextRetry: async () => {
      const state = await journal.read();
      if (!['reconnecting', 'opening'].includes(state.connection) || state.reconnectExpiresAt === null || state.reconnectAttempts >= voiceDefaults.attempts) return null;
      const delay = voiceRecoveryDelay(state.reconnectAttempts, (options.recoveryJitter ?? Math.random)());
      if (delay === null) return null;
      return hostBefore(addHostDuration(utcNow(), durationMs(delay)), hostTimestamp(state.reconnectExpiresAt)) ? delay : null;
    },
    resume: (trigger: 'manual' | 'automatic') => serialize(async () => { const s = await journal.read();
      if (trigger !== 'manual' && trigger !== 'automatic') throw new VoiceAdmissionError('Explicit resume trigger required.');
      if (trigger === 'automatic' && s.connection === 'closed') throw new VoiceAdmissionError('Intentional close requires manual Resume.');
      if (s.connection === 'ready' && provider && !blocked) return;
      if (s.connection === 'failed' || hostReached(utcNow(), addHostDuration(hostTimestamp(s.startedAt), durationMs(voiceDefaults.logicalMs)))) throw new Error('Logical voice session expired.');
      if (trigger === 'automatic' && s.reconnectExpiresAt !== null && hostReached(utcNow(), hostTimestamp(s.reconnectExpiresAt))) throw new Error('Automatic reconnect grace expired.');
      if (blocked) { captureStamp++; const prior = provider; provider = undefined;
        try { await change('voice.gap', state => { retirePlayback(state, utcNow()); state.media = null; state.providerEpoch++; state.controlVersion++; state.connection = 'reconnecting'; state.reconnectExpiresAt ??= addHostDuration(utcNow(), durationMs(voiceDefaults.reconnectMs)); }); } finally { void prior?.close().catch(() => {}); }
      }
      blocked = false;
      if (trigger === 'manual') await change('voice.resumed', state => { state.lastActivityAt = utcNow(); state.reconnectExpiresAt = addHostDuration(utcNow(), durationMs(voiceDefaults.reconnectMs)); state.reconnectAttempts = 0; });
      await connect();
      if (s.connection === 'closed') await change('voice.resumed', state => { state.lastActivityAt = utcNow(); });
    }),
    tick: () => serialize(async () => { const s = await journal.read();
      if (hostReached(utcNow(), addHostDuration(hostTimestamp(s.startedAt), durationMs(voiceDefaults.logicalMs))) || hostReached(utcNow(), addHostDuration(hostTimestamp(s.lastActivityAt), durationMs(voiceDefaults.idleMs)))) await shutdown('deadline');
    }),
    close: () => serialize(() => shutdown('close')),
  };
}
export type VoiceSession = ReturnType<typeof createVoiceSession>;
