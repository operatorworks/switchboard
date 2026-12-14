import { VoiceAuthorityRefusedError } from '../authority.js';
import type { VoiceReadState } from '../contracts.js';
import { freshRealtimeSnapshot, readRealtimeSnapshot, writeRealtimeSnapshot, readInterruptPlan } from './state.js';
import type { RealtimeSnapshot } from './state.js';
import { captureInterruptPlan } from './interrupt-plan.js';
import { createRealtimeAuthority } from './authority-runtime.js';
import { addProviderDuration, durationMs, providerDeadlineUtc, providerReached, latestHostTimestamp, hostTimestamp } from '../clock.js';
import type { ProviderDeadlineUtc, VoiceHostClock } from '../clock.js';
import type { VoiceJson, VoiceJournal, VoiceProviderConnection, VoiceTransport, VoiceState, VoiceOperation, VoiceClock, VoicePreparationScope, VoiceInterruptPlan } from '../contracts.js';
import { retirePlayback } from '../playback.js';
import { responseKey as providerResponseKey, callKey, deliveryKey, revokeUnusedGrants, grantOf, setResponseStatus } from '../records.js';
import type { VoiceResponseState } from '../records.js';
import type { EligibleVoiceCall } from '../bridge.js';
import { boundedJson, canonical, identifier, integer, VoiceAdmissionError } from '../validation.js';
import { withVoiceDeadline, scheduleVoiceTimer } from '../recovery.js';
import { hostContextItem, realtimeEvent, realtimeSessionUpdate } from './protocol.js';
import type { RealtimeSettings } from './protocol.js';
class ReportedPromotionError extends Error {}
class PromotionDeferredError extends Error {}
type Origin = 'input' | 'tool-result' | 'completion';
interface ResponseRef { ref: string; origin: Origin; }
interface Lane {
  incarnation: string; epoch: number; revision: number; phase: 'idle' | 'preparing' | 'creating' | 'active' | 'cancelling' | 'unknown';
  plan: VoiceInterruptPlan | null;
  current: ResponseRef | null; responseId: string | null; invoked: boolean; waiting: ResponseRef | null;
  deadline: ProviderDeadlineUtc | null; interruptionId: string | null; interrupting: boolean; interruptedGenerations: string[]; asr: Record<string, string>; userSpeaking: boolean; inputPending: boolean; inputDeadline: ProviderDeadlineUtc | null; deletions: Record<string, ProviderDeadlineUtc>;
}
function freshLane(epoch: number, waiting: ResponseRef | null = null): Lane {
  return { incarnation: '', epoch, revision: 0, phase: 'idle', plan: null, current: null, responseId: null, invoked: false, waiting,
    deadline: null, interruptionId: null, interrupting: false, interruptedGenerations: [], asr: {}, userSpeaking: false, inputPending: false, inputDeadline: null, deletions: {} };
}
function fromSnapshot(snapshot: RealtimeSnapshot): Lane {
  const current = snapshot.response?.response ?? null;
  return { incarnation: snapshot.incarnation, epoch: snapshot.epoch, revision: snapshot.revision,
    phase: snapshot.reconciliation.kind === 'required' ? 'unknown' : snapshot.protocol.cancelRequested ? 'cancelling'
      : snapshot.phase === 'interrupting' ? current ? 'cancelling' : 'idle' : snapshot.phase,
    current: current ? { ...current } : null, responseId: snapshot.response?.responseId ?? null, invoked: snapshot.response?.invoked ?? false, waiting: snapshot.waiting ? { ...snapshot.waiting } : null,
    deadline: snapshot.providerDeadline, plan: snapshot.interruptPlan, interruptionId: snapshot.interruptPlan?.interruptionId ?? null,
    interrupting: snapshot.interruptPlan !== null, interruptedGenerations: [...(snapshot.interruptPlan?.retirementIds ?? [])],
    asr: { ...snapshot.protocol.asr }, userSpeaking: snapshot.protocol.userSpeaking, inputPending: snapshot.protocol.inputPending,
    inputDeadline: snapshot.protocol.inputDeadline, deletions: { ...snapshot.protocol.deletions } };
}
function snapshotOf(lane: Lane, state?: VoiceState): VoiceJson {
  const receipt = lane.current && state?.operations[providerResponseKey(lane.epoch, lane.current.ref)];
  const status = receipt ? (receipt.result as { status?: string } | null)?.status : undefined;
  const terminal = status && ['completed', 'cancelled', 'failed', 'incomplete'].includes(status) ? status : null;
  const phase = lane.interrupting ? 'interrupting' : lane.phase === 'cancelling' ? 'creating' : lane.phase === 'unknown' ? lane.current ? 'creating' : 'idle' : lane.phase;
  return writeRealtimeSnapshot({ schema: 2, epoch: lane.epoch, revision: lane.revision + 1, incarnation: lane.incarnation,
    phase, response: lane.current ? { response: { ref: lane.current.ref, origin: lane.current.origin }, responseId: lane.responseId,
      invoked: lane.invoked, terminal } : null,
    waiting: lane.waiting ? { ref: lane.waiting.ref, origin: lane.waiting.origin } : null,
    reconciliation: lane.phase === 'unknown' ? { kind: 'required', reason: 'provider-outcome-unknown', responseRef: lane.current?.ref ?? null, priorPhase: phase } : { kind: 'clear' },
    providerDeadline: lane.deadline, interruptPlan: lane.interrupting ? lane.plan : null,
    protocol: { asr: lane.asr, userSpeaking: lane.userSpeaking, inputPending: lane.inputPending, inputDeadline: lane.inputDeadline,
      deletions: lane.deletions, cancelRequested: lane.phase === 'cancelling' } });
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
  const hostNow = options.hostClock.now;
  const incarnation = globalThis.crypto.randomUUID();
  let authority: ReturnType<typeof createRealtimeAuthority>;
  let initialization: Promise<void> | undefined;
  function qualify(current: VoiceReadState): void {
    if (!current || current.fence !== options.fence || current.providerEpoch !== options.epoch) throw new Error('Realtime requires current-state fenced writer context.');
  }
  function initialize(): Promise<void> {
    initialization ??= (async () => {
      if (typeof options.journal.transactGuarded !== 'function') throw new Error('Realtime requires guarded journal commits.');
      await options.journal.withFence(options.fence, current => { qualify(current); });
      const ownership = await options.journal.transact(options.fence, current => {
        const value = lane(current);
        const recovered = value.incarnation !== incarnation && value.current !== null;
        if (recovered) value.phase = 'unknown';
        value.incarnation = incarnation; current.providerState = snapshotOf(value, current);
        return { state: current, events: [], value: { sessionId: current.descriptor.sessionId, recovered } };
      });
      authority = createRealtimeAuthority({ ...options, incarnation, sessionId: ownership.sessionId, onFault(reason) {
        options.onGap(`journal-${reason}-requires-reconciliation`); void connection.close().catch(() => {});
      } });
      if (ownership.recovered) options.onGap('response-create-unknown');
    })();
    return initialization;
  }
  let interruptRequests = 0;
  let retainedBytes = 0; let retainedCount = 0; let admissionBlocked = false;
  let audioBytes = 0; let fenced = true; let closed = false;
  const observedCalls = new Set<string>();
  const truncateWaiters = new Set<() => void>();
  type PendingCall = { event: Record<string, unknown>; expiresAt: ProviderDeadlineUtc };
  function pendingCall(op: VoiceOperation): PendingCall {
    const value = boundedJson(op.result) as unknown as PendingCall;
    if (!value || typeof value.event !== 'object') throw new TypeError('Invalid persisted tool eligibility.');
    return { event: value.event, expiresAt: providerDeadlineUtc(value.expiresAt) };
  }
  const eligibilityKey = (id: string) => `eligibility:${options.epoch}:${id}`;
  const pendingCalls = (s: VoiceState) => Object.values(s.operations).filter(op => op.id.startsWith(`eligibility:${options.epoch}:`) && op.effect === 'unknown');
  let serial: Promise<unknown> = Promise.resolve();
  const ordered = <T>(work: () => Promise<T>) => { const next = serial.then(work); serial = next.catch(() => {}); return next; };
  const responseKey = (ref: string) => providerResponseKey(options.epoch, ref);
  function lane(s: VoiceState): Lane {
    if (s.providerEpoch !== options.epoch) throw new Error('Stale Realtime epoch.');
    const snapshot = s.providerState === null ? freshRealtimeSnapshot(options.epoch, incarnation) : readRealtimeSnapshot(s.providerState, options.epoch);
    return fromSnapshot(snapshot);
  }
  async function update<T>(reduce: (s: VoiceState, l: Lane, time: { host: ReturnType<VoiceHostClock['now']>; provider: ProviderDeadlineUtc }) => { value: T; events?: { kind: string; data: VoiceJson }[] }): Promise<T> {
    await initialize();
    const time = { host: hostNow(), provider: authority.now() };
    const reduction = (s: VoiceState) => {
      const l = lane(s); const result = reduce(s, l, time); s.lastHostTime = latestHostTimestamp(hostTimestamp(s.lastHostTime), time.host); s.version++;
      s.providerState = snapshotOf(l, s);
      return { state: s, events: result.events ?? [], value: result.value };
    };
    return options.journal.transact(options.fence, reduction);
  }
  function operation(id: string, payload: VoiceJson): VoiceOperation {
    return { id, payload: canonical(payload), status: 'intent', effect: 'unknown', delivery: 'unknown', result: null };
  }
  async function send(event: unknown, assertWrite?: (current: VoiceReadState) => void): Promise<void> {
    await initialize();
    if (closed || options.transport.bufferedAmount > 256000) throw new Error('Realtime transport unavailable/pressured.');
    let active = true;
    try {
      await withVoiceDeadline(options.journal.withFence(options.fence, current => {
        qualify(current);
        if (readRealtimeSnapshot(current.providerState, options.epoch).incarnation !== incarnation) throw new Error('Stale Realtime incarnation.');
        if (!active) throw new Error('Realtime write admission expired.');
        assertWrite?.(current); return options.transport.send(JSON.stringify(event));
      }), 2000, options.clock.schedule);
    } finally { active = false; }
  }
  async function intent(id: string, payload: VoiceJson, write: () => Promise<void>, check?: (s: VoiceState) => void): Promise<void> {
    const fresh = await update(s => {
      check?.(s);
      const previous = s.operations[id];
      if (previous) { if (previous.payload !== canonical(payload)) throw new Error('Provider operation changed.'); return { value: false }; }
      s.operations[id] = operation(id, payload);
      return { value: true, events: [{ kind: 'voice.operation', data: { id, status: 'intent' } }] };
    });
    if (!fresh) return;
    try { await write(); }
    catch {
      options.onGap('provider-operation-unknown'); throw new Error('Provider operation requires reconciliation.');
    }
  }
  function cancelling(state: VoiceState, l: Lane, now: ProviderDeadlineUtc): void {
    l.phase = 'cancelling'; l.deadline = addProviderDuration(now, durationMs(2000));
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
    return !!l.plan && l.plan.targets.every(target =>
      s.operations[`truncate:${options.epoch}:${target.item}:${target.contentIndex}`]?.effect === 'complete');
  }
  async function promote(): Promise<void> {
    const next = await update((s, l, time) => {
      if (closed || admissionBlocked || interruptRequests || l.interrupting || l.phase !== 'idle' || l.userSpeaking || l.inputPending || Object.keys(l.deletions).length) return { value: null as ResponseRef | null };
      if (!l.waiting) {
        const pending = Object.values(s.operations).find(op => op.id.startsWith(`followup:${options.epoch}:`) && op.effect === 'none');
        if (pending) { l.waiting = pending.result as unknown as ResponseRef; pending.effect = 'complete'; queueResponse(s, l, l.waiting); }
      }
      if (!l.waiting) return { value: null as ResponseRef | null };
      const ref = l.waiting; const op = s.operations[responseKey(ref.ref)];
      if (!op || op.effect !== 'none') throw new Error('Unknown response cannot be resent.');
      op.effect = 'unknown'; op.result = { phase: 'preparing', origin: ref.origin } satisfies VoiceResponseState;
      l.waiting = null; l.current = ref; l.invoked = false; l.phase = 'preparing'; l.deadline = addProviderDuration(time.provider, durationMs(2000));
      return { value: ref, events: [{ kind: 'voice.operation', data: { id: op.id, status: 'intent' } }] };
    });
    if (!next) return;
    if (!authority.isPrepared(responseKey(next.ref)) && next.origin === 'input' && options.prepareResponse) {
      const scope = authority.prepare(responseKey(next.ref));
      try { await withVoiceDeadline(options.prepareResponse(next.ref, responseKey(next.ref), scope), 2000,
        (ms, cb) => (options.clock.schedule ?? scheduleVoiceTimer)(ms, () => { authority.release(scope); cb(); })); scope.assertActive(); authority.prepared(scope); }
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
    const defer = (s: VoiceState, l: Lane) => {
      const op = s.operations[responseKey(next.ref)]!;
      op.effect = 'none'; op.result = { phase: 'queued', origin: next.origin };
      l.waiting = next; l.current = null; l.phase = 'idle'; l.deadline = null;
    };
    try {
      const ready = await update((s, l, time) => {
        if (closed || admissionBlocked || interruptRequests || l.interrupting) { defer(s, l); return { value: false }; }
        s.operations[responseKey(next.ref)]!.result = { phase: 'creating', origin: next.origin };
        l.phase = 'creating'; l.deadline = addProviderDuration(time.provider, durationMs(2000)); return { value: true };
      });
      if (!ready) return;
      let enteredAt = providerDeadlineUtc(0);
      await send({ type: 'response.create', response: { metadata: { input_ref: next.ref, origin: next.origin } } }, () => {
        if (interruptRequests) throw new PromotionDeferredError();
        enteredAt = authority.now();
      });
      await update((_s, l) => { l.invoked = true; l.deadline = addProviderDuration(enteredAt, durationMs(2000)); return { value: null }; });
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
      const id = await update((state, l, time) => { if (l.phase !== 'idle' && l.phase !== 'unknown') cancelling(state, l, time.provider); return { value: l.responseId }; });
      if (id) await intent(`cancel:${options.epoch}:${id}`, { id }, () => send({ type: 'response.cancel', response_id: id }));
    }),
    clear: interruptionId => {
      identifier(interruptionId); interruptRequests++; fenced = true; options.stopRenderer();
      return ordered(async () => {
        const captured = await update((s, l, time) => {
          if (l.interrupting && l.interruptionId !== interruptionId) throw new Error('Interruption already in progress.');
          if (!l.interrupting) { l.plan = captureInterruptPlan(s, options.epoch, interruptionId); l.interruptedGenerations = [...l.plan.retirementIds]; }
          l.interruptionId = interruptionId; l.interrupting = true;
          if (l.phase !== 'idle' && l.phase !== 'unknown') cancelling(s, l, time.provider);
          return { value: { id: l.responseId, plan: l.plan! } };
        });
        const { id, plan } = captured;
        if (id) await intent(`cancel:${options.epoch}:${id}`, { id }, () => send({ type: 'response.cancel', response_id: id }));
        if (options.mode === 'sideband') {
          await send({ type: 'output_audio_buffer.clear' });
          await update((s, l, time) => { retirePlayback(s, time.host, l.interruptedGenerations); l.interrupting = false; return { value: null }; });
        }
        return readInterruptPlan(plan, options.epoch);
      }).finally(() => { interruptRequests--; });
    },
    truncate: (item, contentIndex, milliseconds) => ordered(async () => {
      if (options.mode !== 'relay') throw new Error('WebRTC has no exact sample cutoff.');
      identifier(item); integer(contentIndex); integer(milliseconds);
      const current = lane(await options.journal.read());
      if (!current.interrupting || !current.plan?.targets.some(target => target.item === item && target.contentIndex === contentIndex)) throw new VoiceAdmissionError('Truncate is outside the confirmed interrupt plan.');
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
          await update((s, l, time) => {
            if (l.interruptionId !== interruptionId || !l.interrupting) return { value: null };
            if (!truncationsComplete(s, l)) throw new Error('Truncation acknowledgement required.');
            const completed = l.interrupting;
            if (completed) retirePlayback(s, time.host, l.interruptedGenerations);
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
        await update((_state, l, time) => { l.userSpeaking = e.type === 'input_audio_buffer.speech_started';
          if (l.userSpeaking) { l.inputPending = true; l.inputDeadline = null; } else if (l.inputPending) l.inputDeadline = addProviderDuration(time.provider, durationMs(2000));
          return { value: null }; });
      } else if (e.type === 'input_audio_buffer.committed') {
        const item = identifier(e.item_id as string); let decision: 'accepted' | 'overflow' | 'duplicate';
        try { decision = await withVoiceDeadline(options.admitInput(item), 2000, options.clock.schedule); } catch { decision = 'overflow'; }
        let rejected: boolean;
        try { rejected = await update((state, l, time) => {
          l.inputPending = false; l.inputDeadline = null;
          if (Object.hasOwn(state.acceptedTurns, item) || state.operations[`delete:${epoch}:${item}`]) return { value: false };
          if (decision !== 'accepted' || l.waiting !== null) {
            if (Object.keys(l.deletions).length >= 16) throw new Error('Deletion barrier full; replace provider epoch.');
            l.deletions[item] = addProviderDuration(time.provider, durationMs(2000));
            state.operations[`delete:${epoch}:${item}`] = operation(`delete:${epoch}:${item}`, { item });
            return { value: true, events: [{ kind: 'voice.input.rejected', data: { item, reason: 'overflow' } }] };
          }
          state.acceptedTurns[item] = l.asr[item] ?? '[audio input: transcription pending]'; delete l.asr[item]; state.lastActivityAt = time.host;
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
        const disposition = await update((state, l, time) => {
          if (l.responseId === id) return { value: l.phase === 'active' && !l.interrupting ? 'active' : 'duplicate' };
          if (!l.current || value.metadata?.input_ref !== l.current.ref || !['creating', 'cancelling', 'unknown'].includes(l.phase)) return { value: 'reject' };
          const op = state.operations[responseKey(l.current.ref)]!; op.status = 'accepted'; op.effect = 'complete'; op.delivery = 'delivered'; op.result = { responseId: id, status: 'active', origin: l.current.origin } satisfies VoiceResponseState;
          l.responseId = id; l.invoked = true; const interrupted = l.phase === 'cancelling' || l.interrupting;
          if (interrupted) cancelling(state, l, time.provider); else { l.phase = 'active'; l.deadline = null; }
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
          const id = current.responseId!; await update((state, l, time) => { cancelling(state, l, time.provider); return { value: null }; });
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
          const pending = await update((state, _lane, time) => {
            const key = eligibilityKey(id); const prior = state.operations[key];
            if (prior && prior.payload !== canonical(event as VoiceJson)) throw new Error('Changed tool call.');
            if (prior && prior.effect !== 'unknown') return { value: false };
            if (!prior && pendingCalls(state).length >= 16) throw new Error('Pending tool limit.');
            state.operations[key] ??= { ...operation(key, event as VoiceJson), result: { event: event as VoiceJson, expiresAt: addProviderDuration(time.provider, durationMs(2000)) } };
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
            const call = pendingCall(operation); if (call.event.response_id !== value.id) continue;
            const id = identifier(call.event.call_id as string);
            const eligible = current.responseId === value.id && current.phase === 'active' && observedCalls.has(id) && !providerReached(authority.now(), call.expiresAt)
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
              await noExecution(id, !observedCalls.has(id) || providerReached(authority.now(), call.expiresAt) ? 'eligibility-unknown' : 'ineligible-response');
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
        const state = await options.journal.read();
        if (truncationsComplete(state, lane(state))) for (const notify of truncateWaiters) notify();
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
      identifier(requestRef); const frame = hostContextItem(`grant-${requestRef}`, context);
      await initialize();
      const fresh = await authority.context(scope, requestRef, context);
      if (!fresh) return;
      try { await send(frame, current => authority.check(scope, current, 'writer')); }
      catch (error) {
        if (error instanceof VoiceAuthorityRefusedError) {
          await update(s => { const op = s.operations[`context:${options.epoch}:${requestRef}`]!; op.status = 'rejected'; op.effect = 'none'; return { value: null }; });
        } else options.onGap('provider-operation-unknown');
        throw error;
      }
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
      const expired = await update((_s, l, time) => { if (l.deadline !== null && providerReached(time.provider, l.deadline) && ['preparing', 'creating', 'cancelling'].includes(l.phase)) { l.phase = 'unknown'; return { value: true }; } return { value: false }; });
      if (expired) options.onGap('response-create-unknown');
      const current = lane(await options.journal.read());
      if (current.inputDeadline !== null && providerReached(authority.now(), current.inputDeadline)) { options.onGap('input-commit-unconfirmed-replace-epoch'); await connection.close(); return; }
      if (Object.values(current.deletions).some(deadline => providerReached(authority.now(), deadline))) { options.onGap('input-delete-unconfirmed-replace-epoch'); await connection.close(); return; }
      for (const op of pendingCalls(await options.journal.read())) {
        const call = pendingCall(op); if (!providerReached(authority.now(), call.expiresAt)) continue;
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
    if (proof.epoch === s.providerEpoch + 1) s.providerEpoch = proof.epoch;
    else if (s.providerEpoch !== proof.epoch) throw new Error('Stale replacement epoch.');
    const raw = s.providerState;
    const old = raw === null ? null : fromSnapshot(readRealtimeSnapshot(raw, (raw as { epoch: number }).epoch));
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
    const fresh = freshLane(proof.epoch, waiting); fresh.incarnation = old.incarnation;
    s.providerState = snapshotOf(fresh, s);
    return { state: s, events: [{ kind: 'voice.provider.replaced', data: { epoch: proof.epoch } }], value: null };
  });
}
