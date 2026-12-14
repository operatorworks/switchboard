import { createRealtimeAuthority } from './authority-runtime.js';
import type { VoiceHostClock } from '../clock.js';
import type { VoiceJson, VoiceJournal, VoiceProviderConnection, VoiceTransport, VoiceState, VoiceOperation, VoiceClock, VoicePreparationScope } from '../contracts.js';
import { retirePlayback } from '../playback.js';
import { responseKey as providerResponseKey, callKey, deliveryKey, revokeUnusedGrants, grantOf, setResponseStatus } from '../records.js';
import type { VoiceResponseState } from '../records.js';
import type { EligibleVoiceCall } from '../bridge.js';
import { boundedJson, canonical, identifier, integer, VoiceAdmissionError } from '../validation.js';
import { withVoiceDeadline, scheduleVoiceTimer } from '../recovery.js';
import { hostContextItem, realtimeEvent, realtimeSessionUpdate } from './protocol.js';
import type { RealtimeSettings } from './protocol.js';
class ReportedPromotionError extends Error {}
class PreparationExpiredError extends Error {}
class PromotionDeferredError extends Error {}
type Origin = 'input' | 'tool-result' | 'completion';
interface ResponseRef { ref: string; origin: Origin; prepared?: boolean; }
interface Lane {
  schema: 1; incarnation?: string; epoch: number; phase: 'idle' | 'preparing' | 'creating' | 'active' | 'cancelling' | 'unknown';
  current: ResponseRef | null; responseId: string | null; waiting: ResponseRef | null;
  deadline: number | null; interruptionId: string | null; interrupting: boolean; interruptedGenerations: string[]; asr: Record<string, string>; userSpeaking: boolean; inputPending: boolean; inputDeadline: number | null; deletions: Record<string, number>;
}
function freshLane(epoch: number, waiting: ResponseRef | null = null): Lane {
  return { schema: 1, epoch, phase: 'idle', current: null, responseId: null, waiting,
    deadline: null, interruptionId: null, interrupting: false, interruptedGenerations: [], asr: {}, userSpeaking: false, inputPending: false, inputDeadline: null, deletions: {} };
}
export function createRealtimeConnection(options: {
  transport: VoiceTransport; settings: RealtimeSettings; mode: 'relay' | 'sideband'; epoch: number;
  journal: VoiceJournal; fence: number; clock: VoiceClock; hostClock: VoiceHostClock; maxAudioBytes: number;
  /** Authorization policy only: admission and lane positions are committed by the library. */
  admitInput(itemId: string): Promise<'accepted' | 'overflow' | 'duplicate'>;
  onAudio(itemId: string, contentIndex: number, pcm: Uint8Array, responseId: string): void;
  onCaption(itemId: string, text: string, responseId: string): void; onGap(reason: string): void;
  onTool(call: EligibleVoiceCall): Promise<void>;
  /** Bind grants to this durable responseRef, before the provider assigns its response ID. */
  prepareResponse?(inputId: string, responseRef: string, scope: VoicePreparationScope): Promise<void>;
  stopRenderer(): void;
}) {
  integer(options.epoch, 1); integer(options.maxAudioBytes, 2, 1440000);
  let lastUtc = options.clock.utc(); let lastMono = options.clock.now();
  const utcNow = () => {
    const mono = options.clock.now();
    lastUtc = Math.max(options.clock.utc(), lastUtc + Math.max(0, mono - lastMono));
    lastMono = mono;
    if (!Number.isFinite(lastUtc)) throw new Error('Invalid host clock.');
    return lastUtc;
  };
  const hostNow = options.hostClock.now;
  const incarnation = globalThis.crypto.randomUUID();
  let authority: ReturnType<typeof createRealtimeAuthority>;
  let initialization: Promise<void> | undefined;
  function qualify(current: Readonly<VoiceState>): void {
    if (!current || current.fence !== options.fence || current.providerEpoch !== options.epoch) throw new Error('Realtime requires current-state fenced writer context.');
  }
  function initialize(): Promise<void> {
    initialization ??= (async () => {
      if (typeof options.journal.transactGuarded !== 'function') throw new Error('Realtime requires guarded journal commits.');
      await options.journal.withFence(options.fence, current => { qualify(current); });
      const sessionId = await options.journal.transact(options.fence, current => {
        const value = lane(current); value.incarnation = incarnation;
        return { state: current, events: [], value: current.descriptor.sessionId };
      });
      authority = createRealtimeAuthority({ ...options, incarnation, sessionId });
    })();
    return initialization;
  }
  let interruptRequests = 0;
  let retainedBytes = 0; let retainedCount = 0; let admissionBlocked = false;
  let audioBytes = 0; let fenced = true; let closed = false;
  const observedCalls = new Set<string>();
  const truncateWaiters = new Set<() => void>();
  const hasUnknownTruncation = (s: VoiceState) => Object.values(s.operations).some(op => op.id.startsWith(`truncate:${options.epoch}:`) && op.effect === 'unknown');
  type PendingCall = { event: Record<string, unknown>; expiresAt: number };
  const eligibilityKey = (id: string) => `eligibility:${options.epoch}:${id}`;
  const pendingCalls = (s: VoiceState) => Object.values(s.operations).filter(op => op.id.startsWith(`eligibility:${options.epoch}:`) && op.effect === 'unknown');
  let serial: Promise<unknown> = Promise.resolve();
  const ordered = <T>(work: () => Promise<T>) => { const next = serial.then(work); serial = next.catch(() => {}); return next; };
  const responseKey = (ref: string) => providerResponseKey(options.epoch, ref);
  function lane(s: VoiceState): Lane {
    if (s.providerEpoch !== options.epoch) throw new Error('Stale Realtime epoch.');
    if (s.providerState === null) s.providerState = freshLane(options.epoch) as unknown as VoiceJson;
    const value = s.providerState as unknown as Lane;
    if (value.schema !== 1 || value.epoch !== options.epoch) throw new Error('Provider reconciliation required.');
    return value;
  }
  async function update<T>(reduce: (s: VoiceState, l: Lane) => { value: T; events?: { kind: string; data: VoiceJson }[] }, scope?: VoicePreparationScope): Promise<T> {
    await initialize();
    const sampledHostTime = hostNow();
    const reduction = (s: VoiceState) => {
      const l = lane(s); const result = reduce(s, l); s.lastHostTime = Math.max(s.lastHostTime, sampledHostTime); s.version++;
      s.providerState = l as unknown as VoiceJson;
      return { state: s, events: result.events ?? [], value: result.value };
    };
    return scope ? options.journal.transactGuarded!(options.fence, reduction, current => authority.check(scope, current, 'commit'))
      : options.journal.transact(options.fence, reduction);
  }
  function operation(id: string, payload: VoiceJson): VoiceOperation {
    return { id, payload: canonical(payload), status: 'intent', effect: 'unknown', delivery: 'unknown', result: null };
  }
  async function send(event: unknown, assertWrite?: (current: Readonly<VoiceState>) => void): Promise<void> {
    await initialize();
    if (closed || options.transport.bufferedAmount > 256000) throw new Error('Realtime transport unavailable/pressured.');
    let active = true;
    try {
      await withVoiceDeadline(options.journal.withFence(options.fence, current => {
        qualify(current);
        if ((current.providerState as unknown as Lane).incarnation !== incarnation) throw new Error('Stale Realtime incarnation.');
        if (!active) throw new Error('Realtime write admission expired.');
        assertWrite?.(current); return options.transport.send(JSON.stringify(event));
      }), 2000, options.clock.schedule);
    } finally { active = false; }
  }
  async function intent(id: string, payload: VoiceJson, write: () => Promise<void>, check?: (s: VoiceState) => void, scope?: VoicePreparationScope): Promise<void> {
    const fresh = await update(s => {
      check?.(s);
      const previous = s.operations[id];
      if (previous) { if (previous.payload !== canonical(payload)) throw new Error('Provider operation changed.'); return { value: false }; }
      s.operations[id] = operation(id, payload);
      return { value: true, events: [{ kind: 'voice.operation', data: { id, status: 'intent' } }] };
    }, scope);
    if (!fresh) return;
    try { await write(); }
    catch (error) {
      if (error instanceof PreparationExpiredError || error instanceof VoiceAdmissionError) {
        await update(s => { const op = s.operations[id]!; op.status = 'rejected'; op.effect = 'none'; return { value: null }; });
        throw error;
      }
      options.onGap('provider-operation-unknown'); throw new Error('Provider operation requires reconciliation.');
    }
  }
  function cancelling(state: VoiceState, l: Lane): void {
    l.phase = 'cancelling'; l.deadline = utcNow() + 2000;
    if (l.current) setResponseStatus(state.operations[responseKey(l.current.ref)], 'cancelling');
  }
  async function acknowledge(id: string, result: VoiceJson): Promise<void> {
    await update(s => { const op = s.operations[id]; if (op) { op.status = 'accepted'; op.effect = 'complete'; op.delivery = 'delivered'; op.result = result; }
      const callId = (result as { callId?: string } | null)?.callId;
      if (callId && id === deliveryKey(options.epoch, callId)) { const followup = s.operations[`followup:${options.epoch}:${callId}`]; if (followup && followup.effect === 'unknown') followup.effect = 'none'; }
      return { value: null, events: [{ kind: 'voice.operation', data: { id, status: 'observed' } }] }; });
  }
  function queueResponse(s: VoiceState, l: Lane, next: ResponseRef): void {
    const id = responseKey(next.ref);
    if (s.operations[id]) return;
    s.operations[id] = { ...operation(id, next as unknown as VoiceJson), effect: 'none', result: { phase: 'queued', origin: next.origin } };
    l.waiting = next;
  }
  function revokeResponseGrants(s: VoiceState, ref: string): void {
    for (const op of Object.values(s.operations)) if (op.id.startsWith('grant:')) {
      const grant = grantOf(op)!; if (grant.responseRef === responseKey(ref) && grant.operation === null) grant.revoked = true;
    }
  }
  function truncationsComplete(s: VoiceState, l: Lane): boolean {
    return !hasUnknownTruncation(s) && l.interruptedGenerations.every(id => {
      const g = s.generations[id];
      return !g?.providerItem || s.operations[`truncate:${options.epoch}:${g.providerItem}:${g.contentIndex}`]?.effect === 'complete';
    });
  }
  async function promote(): Promise<void> {
    const next = await update((s, l) => {
      if (closed || admissionBlocked || interruptRequests || l.interrupting || l.phase !== 'idle' || l.userSpeaking || l.inputPending || Object.keys(l.deletions).length) return { value: null as ResponseRef | null };
      if (!l.waiting) {
        const pending = Object.values(s.operations).find(op => op.id.startsWith(`followup:${options.epoch}:`) && op.effect === 'none');
        if (pending) { l.waiting = pending.result as unknown as ResponseRef; pending.effect = 'complete'; queueResponse(s, l, l.waiting); }
      }
      if (!l.waiting) return { value: null as ResponseRef | null };
      const ref = l.waiting; const op = s.operations[responseKey(ref.ref)];
      if (!op || op.effect !== 'none') throw new Error('Unknown response cannot be resent.');
      op.effect = 'unknown'; op.result = { phase: 'preparing', origin: ref.origin } satisfies VoiceResponseState;
      l.waiting = null; l.current = ref; l.phase = 'preparing'; l.deadline = utcNow() + 2000;
      return { value: ref, events: [{ kind: 'voice.operation', data: { id: op.id, status: 'intent' } }] };
    });
    if (!next) return;
    if (!next.prepared && next.origin === 'input' && options.prepareResponse) {
      const scope = authority.prepare(responseKey(next.ref));
      try { await withVoiceDeadline(options.prepareResponse(next.ref, responseKey(next.ref), scope), 2000,
        (ms, cb) => (options.clock.schedule ?? scheduleVoiceTimer)(ms, () => { authority.release(scope); cb(); })); scope.assertActive(); }
      catch {
        authority.release(scope);
        await update((s, l) => {
          const op = s.operations[responseKey(next.ref)]!; op.status = 'rejected'; op.effect = 'none';
          op.result = { phase: 'preparation-failed', origin: next.origin } satisfies VoiceResponseState;
          revokeResponseGrants(s, next.ref);
          l.phase = 'idle'; l.current = null; l.deadline = null;
          return { value: null };
        });
        options.onGap('response-prepare-failed'); throw new ReportedPromotionError('Response preparation failed before provider write.');
      } finally { authority.release(scope); }
    }
    next.prepared = true;
    const defer = (s: VoiceState, l: Lane) => {
      const op = s.operations[responseKey(next.ref)]!;
      op.effect = 'none'; op.result = { phase: 'queued', origin: next.origin };
      l.waiting = next; l.current = null; l.phase = 'idle'; l.deadline = null;
    };
    try {
      const ready = await update((s, l) => {
        if (closed || admissionBlocked || interruptRequests || l.interrupting) { defer(s, l); return { value: false }; }
        s.operations[responseKey(next.ref)]!.result = { phase: 'creating', origin: next.origin };
        l.phase = 'creating'; l.deadline = utcNow() + 2000; return { value: true };
      });
      if (!ready) return;
      let enteredAt = 0;
      await send({ type: 'response.create', response: { metadata: { input_ref: next.ref, origin: next.origin } } }, () => {
        if (interruptRequests) throw new PromotionDeferredError();
        enteredAt = utcNow();
      });
      await update((_s, l) => { l.deadline = enteredAt + 2000; return { value: null }; });
    } catch (error) {
      if (error instanceof PromotionDeferredError) { await update((s, l) => { defer(s, l); return { value: null }; }); return; }
      await update((_s, l) => { l.phase = 'unknown'; return { value: null }; });
      options.onGap('response-create-unknown'); throw new ReportedPromotionError('Response requires host reconciliation.');
    }
  }
  async function noExecution(callId: string, reason: string): Promise<void> {
    const fresh = await update(state => {
      const key = callKey(options.epoch, callId); const delivery = deliveryKey(options.epoch, callId);
      if (state.operations[key] || state.operations[delivery]) return { value: false };
      state.operations[key] = { ...operation(key, { reason }), effect: 'none', result: { disposition: 'no-execution', reason } };
      state.operations[delivery] = operation(delivery, { reason });
      return { value: true };
    });
    if (!fresh) { options.onGap('tool-delivery-unknown'); return; }
    try { await send({ type: 'conversation.item.create', item: { type: 'function_call_output', call_id: callId,
      output: JSON.stringify({ status: 'not-executed', reason }) } }); }
    catch { options.onGap('tool-delivery-unknown'); }
  }
  const yes = { available: true, evidence: 'fixture-qualified' } as const;
  const no = { available: false, evidence: 'documented' } as const;
  const connection: VoiceProviderConnection = {
    capabilities: { commitInput: no, cancel: yes, clear: yes, truncate: options.mode === 'relay' ? yes : no,
      reattach: options.mode === 'sideband' ? yes : no, playback: options.mode === 'relay' ? 'sample-rendered' : 'provider-buffer' },
    attach: async () => {
      await initialize();
      await update(() => ({ value: null })); await send(realtimeSessionUpdate(options.settings)); const current = lane(await options.journal.read()); fenced = current.phase !== 'active' || current.interrupting; },
    capture: async pcm => {
      if (options.mode !== 'relay' || pcm.length % 2 || pcm.length > 24000) throw new Error('Invalid relay capture.');
      await send({ type: 'input_audio_buffer.append', audio: Buffer.from(pcm).toString('base64') });
    },
    commitInput: async () => { throw new Error('Server VAD commits input automatically.'); },
    cancel: () => ordered(async () => {
      fenced = true;
      const id = await update((state, l) => { if (l.phase !== 'idle' && l.phase !== 'unknown') cancelling(state, l); return { value: l.responseId }; });
      if (id) await intent(`cancel:${options.epoch}:${id}`, { id }, () => send({ type: 'response.cancel', response_id: id }));
    }),
    clear: interruptionId => {
      identifier(interruptionId); interruptRequests++; fenced = true; options.stopRenderer();
      return ordered(async () => {
        const id = await update((s, l) => {
          if (l.interrupting && l.interruptionId !== interruptionId) throw new Error('Interruption already in progress.');
          if (!l.interrupting) l.interruptedGenerations = Object.values(s.generations).filter(g => g.retiredAt === null).map(g => g.id);
          l.interruptionId = interruptionId; l.interrupting = true;
          if (l.phase !== 'idle' && l.phase !== 'unknown') cancelling(s, l);
          return { value: l.responseId };
        });
        if (id) await intent(`cancel:${options.epoch}:${id}`, { id }, () => send({ type: 'response.cancel', response_id: id }));
        if (options.mode === 'sideband') {
          await send({ type: 'output_audio_buffer.clear' });
          await update((_s, l) => { l.interrupting = false; return { value: null }; });
        }
      }).finally(() => { interruptRequests--; });
    },
    truncate: (item, contentIndex, milliseconds) => ordered(async () => {
      if (options.mode !== 'relay') throw new Error('WebRTC has no exact sample cutoff.');
      identifier(item); integer(contentIndex); integer(milliseconds);
      await intent(`truncate:${options.epoch}:${item}:${contentIndex}`, { item, contentIndex, milliseconds },
        () => send({ type: 'conversation.item.truncate', item_id: item, content_index: contentIndex, audio_end_ms: milliseconds }));
    }),
    finishInterrupt: async interruptionId => {
      identifier(interruptionId);
      let notify = () => {};
      const acknowledged = new Promise<void>(resolve => { notify = resolve; });
      try {
        await ordered(async () => {
          const state = await options.journal.read(); const current = lane(state);
          if (current.interruptionId === interruptionId && current.interrupting && !truncationsComplete(state, current)) truncateWaiters.add(notify);
          else notify();
        });
        // Receive must remain free to commit the evidence that releases this wait.
        await withVoiceDeadline(acknowledged, 2000, options.clock.schedule);
        await ordered(async () => {
          await update((s, l) => {
            if (l.interruptionId !== interruptionId || !l.interrupting) return { value: null };
            if (!truncationsComplete(s, l)) throw new Error('Truncation acknowledgement required.');
            const completed = l.interrupting;
            if (completed) retirePlayback(s, hostNow(), l.interruptedGenerations);
            l.interruptedGenerations = []; l.interrupting = false;
            return { value: null, events: completed ? [{ kind: 'voice.playback', data: { speaking: s.speaking, listening: s.listening } }] : [] }; });
          try { await promote(); } catch (error) { if (!(error instanceof ReportedPromotionError)) throw error; }
        });
      } finally { truncateWaiters.delete(notify); }
    },
    close: async () => { authority?.close(); closed = true; fenced = true; options.stopRenderer(); await options.transport.close(); },
  };
  return { connection,
    receive: (raw: unknown, epoch = options.epoch) => {
      let event: ReturnType<typeof realtimeEvent>;
      try { event = realtimeEvent(raw); } catch (error) { return Promise.reject(error); }
      const size = Buffer.byteLength(JSON.stringify(event));
      if (retainedCount >= 256 || retainedBytes + size > options.maxAudioBytes + 256000) { admissionBlocked = true; fenced = true; options.stopRenderer(); options.onGap('provider-event-overflow-replace-epoch'); void connection.close().catch(() => {}); return Promise.reject(new Error('Realtime event queue full.')); }
      retainedCount++; retainedBytes += size;
      return ordered(async () => {
      if (closed || epoch !== options.epoch) return;
      const s = await options.journal.read(); if (s.fence !== options.fence || s.providerEpoch !== epoch) throw new Error('Stale provider event.');
      const e = event;
      if (e.type === 'input_audio_buffer.speech_started' || e.type === 'input_audio_buffer.speech_stopped') {
        await update((_state, l) => { l.userSpeaking = e.type === 'input_audio_buffer.speech_started';
          if (l.userSpeaking) { l.inputPending = true; l.inputDeadline = null; } else if (l.inputPending) l.inputDeadline = utcNow() + 2000;
          return { value: null }; });
      } else if (e.type === 'input_audio_buffer.committed') {
        const item = identifier(e.item_id as string); let decision: 'accepted' | 'overflow' | 'duplicate';
        try { decision = await withVoiceDeadline(options.admitInput(item), 2000, options.clock.schedule); } catch { decision = 'overflow'; }
        let rejected: boolean;
        try { rejected = await update((state, l) => {
          l.inputPending = false; l.inputDeadline = null;
          if (Object.hasOwn(state.acceptedTurns, item) || state.operations[`delete:${epoch}:${item}`]) return { value: false };
          if (decision !== 'accepted' || l.waiting !== null) {
            if (Object.keys(l.deletions).length >= 16) throw new Error('Deletion barrier full; replace provider epoch.');
            l.deletions[item] = utcNow() + 2000;
            state.operations[`delete:${epoch}:${item}`] = operation(`delete:${epoch}:${item}`, { item });
            return { value: true, events: [{ kind: 'voice.input.rejected', data: { item, reason: 'overflow' } }] };
          }
          state.acceptedTurns[item] = l.asr[item] ?? '[audio input: transcription pending]'; delete l.asr[item]; state.lastActivityAt = hostNow();
          queueResponse(state, l, { ref: item, origin: 'input' });
          return { value: false, events: [{ kind: 'voice.input', data: { item, transcription: 'pending' } }] };
        }); } catch (error) { admissionBlocked = true; fenced = true; options.stopRenderer(); options.onGap('input-admission-unknown-replace-epoch'); void connection.close().catch(() => {}); throw error; }
        if (rejected) await send({ type: 'conversation.item.delete', item_id: item });
        await promote();
      } else if (e.type === 'conversation.item.input_audio_transcription.completed' || e.type === 'conversation.item.input_audio_transcription.failed') {
        const item = identifier(e.item_id as string);
        const text = e.type === 'conversation.item.input_audio_transcription.completed' && typeof e.transcript === 'string' ? e.transcript : '[audio input: transcription failed]';
        if (text.length > 100000) throw new Error('Transcription exceeds bounds.');
        await update((state, l) => {
          if (state.operations[`delete:${epoch}:${item}`]) return { value: null };
          if (!Object.hasOwn(state.acceptedTurns, item)) {
            if (Object.keys(l.asr).length >= 16) throw new Error('Pending ASR full.');
            l.asr[item] = text; return { value: null };
          }
          state.acceptedTurns[item] = text;
          return { value: null, events: [{ kind: 'voice.transcript.revised', data: { item, text } }] };
        });
      } else if (e.type === 'conversation.item.deleted') {
        const item = identifier(e.item_id as string);
        await update((_state, l) => { delete l.deletions[item]; return { value: null }; });
        await acknowledge(`delete:${epoch}:${item}`, { item }); await promote();
      } else if (e.type === 'response.created') {
        const value = e.response as { id: string; metadata?: { input_ref?: string } }; const id = identifier(value.id);
        const disposition = await update((state, l) => {
          if (l.responseId === id) return { value: l.phase === 'active' && !l.interrupting ? 'active' : 'duplicate' };
          if (!l.current || value.metadata?.input_ref !== l.current.ref || !['creating', 'cancelling', 'unknown'].includes(l.phase)) return { value: 'reject' };
          const op = state.operations[responseKey(l.current.ref)]!; op.status = 'accepted'; op.effect = 'complete'; op.delivery = 'delivered'; op.result = { responseId: id, status: 'active', origin: l.current.origin } satisfies VoiceResponseState;
          l.responseId = id; const interrupted = l.phase === 'cancelling' || l.interrupting;
          if (interrupted) cancelling(state, l); else { l.phase = 'active'; l.deadline = null; }
          return { value: interrupted ? 'cancel' : 'active' };
        });
        if (disposition === 'active') fenced = false;
        else if (disposition === 'cancel' || disposition === 'reject') await intent(`cancel:${epoch}:${id}`, { id }, () => send({ type: 'response.cancel', response_id: id }));
      } else if (e.type === 'response.output_audio.delta') {
        const current = lane(await options.journal.read());
        if (fenced || current.phase !== 'active' || e.response_id !== current.responseId) return;
        if (typeof e.delta !== 'string' || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(e.delta)) throw new TypeError('Invalid audio base64.');
        const pcm = new Uint8Array(Buffer.from(e.delta, 'base64'));
        if (pcm.length % 2 || audioBytes + pcm.length > options.maxAudioBytes) {
          fenced = true; options.stopRenderer(); options.onGap('realtime-audio-overflow');
          const id = current.responseId!; await update((state, l) => { cancelling(state, l); return { value: null }; });
          await intent(`cancel:${epoch}:${id}`, { id }, () => send({ type: 'response.cancel', response_id: id })); return;
        }
        audioBytes += pcm.length; options.onAudio(identifier(e.item_id as string), integer(e.content_index as number), pcm, current.responseId!);
      } else if (e.type === 'response.output_audio_transcript.delta') {
        const current = lane(await options.journal.read());
        if (fenced || current.phase !== 'active' || current.responseId !== e.response_id) return;
        if (typeof e.delta !== 'string') throw new TypeError('Invalid caption.'); options.onCaption(identifier(e.item_id as string), e.delta, current.responseId!);
      } else if (e.type === 'response.output_item.done') {
        const item = e.item as Record<string, unknown>;
        if (item?.type === 'function_call') {
          const id = identifier(item.call_id as string); const event = { ...item, response_id: e.response_id };
          const pending = await update(state => {
            const key = eligibilityKey(id); const prior = state.operations[key];
            if (prior && prior.payload !== canonical(event as VoiceJson)) throw new Error('Changed tool call.');
            if (prior && prior.effect !== 'unknown') return { value: false };
            if (!prior && pendingCalls(state).length >= 16) throw new Error('Pending tool limit.');
            state.operations[key] ??= { ...operation(key, event as VoiceJson), result: { event: event as VoiceJson, expiresAt: utcNow() + 2000 } };
            return { value: true };
          });
          if (pending) observedCalls.add(id);
        }
      } else if (e.type === 'response.done') {
        const value = e.response as { id: string; status: string; output?: Record<string, unknown>[] };
        const current = lane(await options.journal.read());
        await update(state => {
          if (current.responseId === value.id && current.current) {
            const op = state.operations[responseKey(current.current.ref)]!;
            op.status = 'accepted'; op.effect = 'complete'; op.result = { responseId: value.id, status: value.status, origin: current.current.origin };
          }
          return { value: null };
        });
        try {
          for (const operation of pendingCalls(await options.journal.read())) {
            const call = operation.result as unknown as PendingCall; if (call.event.response_id !== value.id) continue;
            const id = identifier(call.event.call_id as string);
            const eligible = current.responseId === value.id && current.phase === 'active' && observedCalls.has(id) && utcNow() < call.expiresAt
              && call.event.status === 'completed' && value.status === 'completed' && value.output?.some(item => item.type === 'function_call' && item.call_id === id && item.status === 'completed');
            if (eligible && call.event.name === 'run_agent' && typeof call.event.arguments === 'string') {
              await acknowledge(operation.id, { callId: id, responseId: value.id, eligibility: 'completed' });
              const input = { epoch, responseId: value.id, callId: id, name: 'run_agent', status: 'completed', arguments: call.event.arguments } as const;
              const eligibility = authority.tool(input, responseKey(current.current!.ref));
              try { await withVoiceDeadline(options.onTool({ ...input, eligibility }), 2000,
                (ms, cb) => (options.clock.schedule ?? scheduleVoiceTimer)(ms, () => { authority.release(eligibility); cb(); })); }
              catch { await noExecution(id, 'host-rejected'); }
              finally { authority.release(eligibility); }
            } else { options.onGap('tool-not-executed');
              await noExecution(id, !observedCalls.has(id) || utcNow() >= call.expiresAt ? 'eligibility-unknown' : 'ineligible-response');
            }
            await acknowledge(operation.id, { callId: id, responseId: value.id, eligibility: eligible ? 'completed' : 'unknown' }); observedCalls.delete(id);
          }
        } finally {
          await update((state, l) => {
            if (l.responseId === value.id && l.current) {
              const op = state.operations[responseKey(l.current.ref)]!; op.status = 'accepted'; op.effect = 'complete'; op.result = { responseId: value.id, status: value.status, origin: l.current.origin } satisfies VoiceResponseState;
              l.phase = 'idle'; l.current = null; l.responseId = null;
            }
            return { value: null };
          });
        }
        await promote();
      } else if (e.type === 'conversation.item.added' || e.type === 'conversation.item.created') {
        const item = e.item as { type?: string; call_id?: string };
        if (item?.type === 'function_call_output') { const callId = identifier(item.call_id!); await acknowledge(deliveryKey(epoch, callId), { callId }); await promote(); }
      } else if (e.type === 'conversation.item.truncated') {
        await acknowledge(`truncate:${epoch}:${identifier(e.item_id as string)}:${integer(e.content_index as number)}`, { truncated: true });
        if (!hasUnknownTruncation(await options.journal.read())) for (const notify of truncateWaiters) notify();
      } else if (e.type === 'error') { options.onGap('provider-error'); if ((e.error as { code?: string } | undefined)?.code === 'input_audio_buffer_commit_empty') return; await update((_s, l) => { if (l.phase === 'creating' || l.phase === 'cancelling') l.phase = 'unknown'; return { value: null }; }); }
    }).finally(() => { retainedCount--; retainedBytes -= size; });
    },
    async deliverFunctionOutput(callId: string, operationId: string, result: VoiceJson): Promise<void> {
      identifier(callId); identifier(operationId); boundedJson(result, 16000);
      const payload = { operationId, result }; const id = deliveryKey(options.epoch, callId);
      const fresh = await update(s => {
        const previous = s.operations[id];
        if (previous) { if (previous.payload !== canonical(payload)) throw new Error('Provider operation changed.'); return { value: false }; }
        s.operations[id] = operation(id, payload);
        const followup = `followup:${options.epoch}:${callId}`;
        s.operations[followup] = { ...operation(followup, { operationId }), result: { ref: `tool-result-${callId}`, origin: 'tool-result' } };
        return { value: true };
      });
      if (!fresh) return;
      try { await send({ type: 'conversation.item.create', item: { type: 'function_call_output', call_id: callId, output: JSON.stringify(result) } }); }
      catch { options.onGap('provider-operation-unknown'); throw new Error('Function output delivery requires reconciliation.'); }
    },
    reconcileFunctionOutput: (proof: { callId: string; delivered: true }) => ordered(async () => {
      identifier(proof.callId); if (proof.delivered !== true) throw new Error('Authoritative delivery evidence required.');
      await acknowledge(deliveryKey(options.epoch, proof.callId), { callId: proof.callId }); await promote();
    }),
    async insertGrantContext(requestRef: string, context: string, scope: VoicePreparationScope): Promise<void> {
      const check = (s: VoiceState) => {
        const grant = s.operations[`grant:${requestRef}`]?.result as { responseRef?: string; revoked?: boolean } | null;
        const current = lane(s);
        if (!grant || grant.revoked || grant.responseRef !== scope.responseRef || !current.current || responseKey(current.current.ref) !== scope.responseRef) throw new Error('Grant context lacks current preparation.');
      };
      await intent(`context:${options.epoch}:${identifier(requestRef)}`, { context },
        () => send(hostContextItem(`grant-${requestRef}`, context), current => authority.check(scope, current, 'writer')), check, scope);
    },
    completeAtQuietBoundary: (taskRef: string, revision: number, text: string, narrate: boolean): Promise<boolean> => ordered(async () => {
      const state = await options.journal.read(); const current = lane(state); identifier(taskRef); integer(revision, 1);
      if (current.phase !== 'idle' || current.waiting || current.userSpeaking || current.inputPending || Object.keys(current.deletions).length || state.connection !== 'ready' || !state.media) return false;
      await intent(`completion-context:${options.epoch}:${taskRef}:${revision}`, { text }, () => send(hostContextItem(`result-${taskRef}-${revision}`, text)));
      if (narrate) await intent(`narration:${taskRef}:${revision}`, { taskRef, revision }, async () => {
        await update((s, l) => { queueResponse(s, l, { ref: `completion-${taskRef}-${revision}`, origin: 'completion' }); return { value: null }; }); await promote();
      });
      return true;
    }),
    reconcileResponse: (proof: { ref: string; outcome: 'not-created' | 'active' | 'settled'; responseId?: string }) => ordered(async () => {
      await update((state, l) => {
        if (l.current?.ref !== proof.ref || !['unknown', 'preparing', 'creating', 'cancelling'].includes(l.phase)) throw new Error('No matching unknown response.');
        const op = state.operations[responseKey(proof.ref)]!;
        if (proof.outcome === 'active') { l.responseId = identifier(proof.responseId!); l.phase = 'active'; op.status = 'accepted'; op.effect = 'complete'; op.result = { responseId: l.responseId, status: 'active', origin: l.current.origin }; }
        else { op.status = proof.outcome === 'settled' ? 'accepted' : 'rejected'; op.effect = proof.outcome === 'settled' ? 'complete' : 'none'; l.phase = 'idle'; l.current = null; l.responseId = null; l.deadline = null; }
        return { value: null };
      }); const reconciled = lane(await options.journal.read()); fenced = reconciled.phase !== 'active' || reconciled.interrupting; await promote();
    }),
    tick: () => ordered(async () => {
      const expired = await update((_s, l) => { if (l.deadline !== null && utcNow() >= l.deadline && ['preparing', 'creating', 'cancelling'].includes(l.phase)) { l.phase = 'unknown'; return { value: true }; } return { value: false }; });
      if (expired) options.onGap('response-create-unknown');
      const current = lane(await options.journal.read());
      if (current.inputDeadline !== null && utcNow() >= current.inputDeadline) { options.onGap('input-commit-unconfirmed-replace-epoch'); await connection.close(); return; }
      if (Object.values(current.deletions).some(deadline => utcNow() >= deadline)) { options.onGap('input-delete-unconfirmed-replace-epoch'); await connection.close(); return; }
      for (const op of pendingCalls(await options.journal.read())) {
        const call = op.result as unknown as PendingCall; if (utcNow() < call.expiresAt) continue;
        const id = identifier(call.event.call_id as string); options.onGap('tool-eligibility-unknown');
        await noExecution(id, 'eligibility-unknown');
        await acknowledge(op.id, { callId: id, eligibility: 'unknown' }); observedCalls.delete(id);
      }
      await promote();
    }),
    drained(bytes: number): void { integer(bytes, 0, audioBytes); audioBytes -= bytes; },
  };
}

/** Call only after the host proves the old conversation is retired and restores context
 * for waiting inputs. Unknown prior effects remain in operations for reconciliation. */
export async function replaceRealtimeEpoch(journal: VoiceJournal, fence: number, proof: { epoch: number; oldConversationRetired: true }): Promise<void> {
  integer(proof.epoch, 1);
  if (proof.oldConversationRetired !== true) throw new Error('Authoritative retirement proof required.');
  await journal.transact(fence, s => {
    if (s.providerEpoch !== proof.epoch) throw new Error('Stale replacement epoch.');
    const old = s.providerState as unknown as Lane | null;
    if (!old || old.epoch === proof.epoch) return { state: s, events: [], value: null };
    if (old.current) { const op = s.operations[`response:${old.epoch}:${old.current.ref}`]; if (op) op.status = 'outcome-unknown'; }
    const waiting = old.waiting;
    if (waiting) {
      const id = `response:${proof.epoch}:${waiting.ref}`;
      s.operations[id] = { id, payload: canonical(waiting as unknown as VoiceJson), status: 'intent', effect: 'none', delivery: 'unknown', result: { phase: 'queued', origin: waiting.origin } };
    }
    revokeUnusedGrants(s, old.epoch);
    for (const op of Object.values(s.operations)) {
      if (op.id.startsWith(`followup:${old.epoch}:`) && op.effect === 'none') { const id = op.id.replace(`followup:${old.epoch}:`, `followup:${proof.epoch}:`); s.operations[id] = { ...op, id }; op.effect = 'complete'; }
    }
    s.providerState = freshLane(proof.epoch, waiting) as unknown as VoiceJson;
    return { state: s, events: [{ kind: 'voice.provider.replaced', data: { epoch: proof.epoch } }], value: null };
  });
}
