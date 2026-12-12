import type { VoiceJson, VoiceJournal, VoiceProviderConnection, VoiceTransport, PlaybackGeneration, VoiceState, VoiceOperation, VoiceClock } from '../contracts.js';
import type { EligibleVoiceCall } from '../bridge.js';
import { boundedJson, canonical, identifier, integer } from '../validation.js';
import { providerCutoff } from '../playback.js';
import { hostContextItem, realtimeEvent, realtimeSessionUpdate } from './protocol.js';
import type { RealtimeSettings } from './protocol.js';
type Origin = 'input' | 'tool-result' | 'completion';
interface ResponseRef { ref: string; origin: Origin; }
interface Lane {
  schema: 1; epoch: number; phase: 'idle' | 'creating' | 'active' | 'cancelling' | 'unknown';
  current: ResponseRef | null; responseId: string | null; waiting: ResponseRef | null;
  userSpeaking: boolean; deletions: Record<string, number>;
}
export function createRealtimeConnection(options: {
  transport: VoiceTransport; settings: RealtimeSettings; mode: 'relay' | 'sideband'; epoch: number;
  journal: VoiceJournal; fence: number; clock: VoiceClock; maxAudioBytes: number;
  /** Authorization policy only: admission and lane positions are committed by the library. */
  admitInput(itemId: string): Promise<'accepted' | 'overflow' | 'duplicate'>;
  onAudio(itemId: string, contentIndex: number, pcm: Uint8Array): void;
  onCaption(itemId: string, text: string): void; onGap(reason: string): void;
  onTool(call: EligibleVoiceCall): Promise<void>;
  /** Bind grants to this durable responseRef, before the provider assigns its response ID. */
  prepareResponse?(inputId: string, responseRef: string): Promise<void>;
  stopRenderer(): void;
}) {
  integer(options.epoch, 1); integer(options.maxAudioBytes, 2, 1440000);
  let audioBytes = 0; let fenced = true; let closed = false;
  const calls = new Map<string, { event: Record<string, unknown>; expiresAt: number }>();
  let serial: Promise<unknown> = Promise.resolve();
  const ordered = <T>(work: () => Promise<T>) => { const next = serial.then(work); serial = next.catch(() => {}); return next; };
  const responseKey = (ref: string) => `response:${options.epoch}:${ref}`;
  function lane(s: VoiceState): Lane {
    if (s.providerEpoch !== options.epoch) throw new Error('Stale Realtime epoch.');
    if (s.providerState === null) s.providerState = { schema: 1, epoch: options.epoch, phase: 'idle', current: null, responseId: null, waiting: null, userSpeaking: false, deletions: {} };
    const value = s.providerState as unknown as Lane;
    if (value.schema !== 1 || value.epoch !== options.epoch) throw new Error('Provider reconciliation required.');
    return value;
  }
  async function update<T>(reduce: (s: VoiceState, l: Lane) => { value: T; events?: { kind: string; data: VoiceJson }[] }): Promise<T> {
    return options.journal.transact(options.fence, s => {
      const l = lane(s); const result = reduce(s, l); s.lastHostTime = Math.max(s.lastHostTime, options.clock.utc()); s.version++;
      s.providerState = l as unknown as VoiceJson;
      return { state: s, events: result.events ?? [], value: result.value };
    });
  }
  function operation(id: string, payload: VoiceJson): VoiceOperation {
    return { id, payload: canonical(payload), status: 'intent', effect: 'unknown', delivery: 'unknown', result: null };
  }
  async function send(event: unknown): Promise<void> {
    if (closed || options.transport.bufferedAmount > 256000) throw new Error('Realtime transport unavailable/pressured.');
    await options.transport.send(JSON.stringify(event));
  }
  async function intent(id: string, payload: VoiceJson, write: () => Promise<void>): Promise<void> {
    const fresh = await update(s => {
      const previous = s.operations[id];
      if (previous) { if (previous.payload !== canonical(payload)) throw new Error('Provider operation changed.'); return { value: false }; }
      s.operations[id] = operation(id, payload);
      return { value: true, events: [{ kind: 'voice.operation', data: { id, status: 'intent' } }] };
    });
    if (!fresh) return;
    try { await write(); }
    catch { options.onGap('provider-operation-unknown'); throw new Error('Provider operation requires reconciliation.'); }
  }
  async function acknowledge(id: string, result: VoiceJson): Promise<void> {
    await update(s => { const op = s.operations[id]; if (op) { op.status = 'accepted'; op.effect = 'complete'; op.delivery = 'delivered'; op.result = result; }
      return { value: null, events: [{ kind: 'voice.operation', data: { id, status: 'observed' } }] }; });
  }
  function queueResponse(s: VoiceState, l: Lane, next: ResponseRef): void {
    const id = responseKey(next.ref);
    if (s.operations[id]) return;
    s.operations[id] = { ...operation(id, next as unknown as VoiceJson), effect: 'none', result: { phase: 'queued', origin: next.origin } };
    l.waiting = next;
  }
  async function promote(): Promise<void> {
    const next = await update((s, l) => {
      if (!l.waiting) {
        const pending = Object.values(s.operations).find(op => op.id.startsWith(`followup:${options.epoch}:`) && op.effect === 'none');
        if (pending) { l.waiting = pending.result as unknown as ResponseRef; pending.effect = 'complete'; queueResponse(s, l, l.waiting); }
      }
      if (l.phase !== 'idle' || l.userSpeaking || Object.keys(l.deletions).length || !l.waiting) return { value: null as ResponseRef | null };
      const ref = l.waiting; const op = s.operations[responseKey(ref.ref)];
      if (!op || op.effect !== 'none') throw new Error('Unknown response cannot be resent.');
      op.effect = 'unknown'; op.result = { phase: 'creating', origin: ref.origin };
      l.waiting = null; l.current = ref; l.phase = 'creating';
      return { value: ref, events: [{ kind: 'voice.operation', data: { id: op.id, status: 'intent' } }] };
    });
    if (!next) return;
    try {
      if (next.origin === 'input') await options.prepareResponse?.(next.ref, responseKey(next.ref));
      await send({ type: 'response.create', response: { metadata: { input_ref: next.ref, origin: next.origin } } });
    } catch {
      await update((_s, l) => { l.phase = 'unknown'; return { value: null }; });
      options.onGap('response-create-unknown'); throw new Error('Response requires host reconciliation.');
    }
  }
  async function noExecution(callId: string, reason: string): Promise<void> {
    await intent(`no-execution:${options.epoch}:${callId}`, { reason }, () => send({ type: 'conversation.item.create', item: {
      type: 'function_call_output', call_id: callId, output: JSON.stringify({ status: 'not-executed', reason }) } }));
  }
  const yes = { available: true, evidence: 'fixture-qualified' } as const;
  const no = { available: false, evidence: 'documented' } as const;
  const connection: VoiceProviderConnection = {
    capabilities: { commitInput: yes, cancel: yes, clear: yes, truncate: options.mode === 'relay' ? yes : no,
      reattach: options.mode === 'sideband' ? yes : no, playback: options.mode === 'relay' ? 'sample-rendered' : 'provider-buffer' },
    attach: async () => { await update(() => ({ value: null })); await send(realtimeSessionUpdate(options.settings)); },
    capture: async pcm => {
      if (options.mode !== 'relay' || pcm.length % 2 || pcm.length > 24000) throw new Error('Invalid relay capture.');
      await send({ type: 'input_audio_buffer.append', audio: Buffer.from(pcm).toString('base64') });
    },
    commitInput: () => send({ type: 'input_audio_buffer.commit' }),
    cancel: () => ordered(async () => {
      fenced = true;
      const id = await update((_s, l) => { if (l.phase !== 'idle' && l.phase !== 'unknown') l.phase = 'cancelling'; return { value: l.responseId }; });
      if (id) await intent(`cancel:${options.epoch}:${id}`, { id }, () => send({ type: 'response.cancel', response_id: id }));
    }),
    clear: async () => {
      options.stopRenderer(); await connection.cancel();
      if (options.mode === 'sideband') await send({ type: 'output_audio_buffer.clear' });
    },
    truncate: (item, contentIndex, milliseconds) => ordered(async () => {
      if (options.mode !== 'relay') throw new Error('WebRTC has no exact sample cutoff.');
      identifier(item); integer(contentIndex); integer(milliseconds);
      await intent(`truncate:${options.epoch}:${item}:${contentIndex}`, { item, contentIndex, milliseconds },
        () => send({ type: 'conversation.item.truncate', item_id: item, content_index: contentIndex, audio_end_ms: milliseconds }));
    }),
    close: async () => { closed = true; fenced = true; options.stopRenderer(); await options.transport.close(); },
  };
  return { connection,
    receive: (raw: unknown, epoch = options.epoch) => ordered(async () => {
      if (closed || epoch !== options.epoch) return;
      const s = await options.journal.read(); if (s.fence !== options.fence || s.providerEpoch !== epoch) throw new Error('Stale provider event.');
      const e = realtimeEvent(raw);
      if (e.type === 'input_audio_buffer.speech_started' || e.type === 'input_audio_buffer.speech_stopped') {
        await update((_state, l) => { l.userSpeaking = e.type === 'input_audio_buffer.speech_started'; return { value: null }; });
      } else if (e.type === 'input_audio_buffer.committed') {
        const item = identifier(e.item_id as string); const decision = await options.admitInput(item);
        const rejected = await update((state, l) => {
          if (Object.hasOwn(state.acceptedTurns, item) || state.operations[`delete:${epoch}:${item}`]) return { value: false };
          if (decision !== 'accepted' || l.waiting !== null) {
            if (Object.keys(l.deletions).length >= 16) throw new Error('Deletion barrier full; replace provider epoch.');
            l.deletions[item] = options.clock.now() + 2000;
            state.operations[`delete:${epoch}:${item}`] = operation(`delete:${epoch}:${item}`, { item });
            return { value: true, events: [{ kind: 'voice.input.rejected', data: { item, reason: 'overflow' } }] };
          }
          state.acceptedTurns[item] = '[audio input: transcription pending]'; state.lastActivityAt = options.clock.utc();
          queueResponse(state, l, { ref: item, origin: 'input' });
          return { value: false, events: [{ kind: 'voice.input', data: { item, transcription: 'pending' } }] };
        });
        if (rejected) await send({ type: 'conversation.item.delete', item_id: item });
        await promote();
      } else if (e.type === 'conversation.item.input_audio_transcription.completed' || e.type === 'conversation.item.input_audio_transcription.failed') {
        const item = identifier(e.item_id as string);
        const text = e.type === 'conversation.item.input_audio_transcription.completed' && typeof e.transcript === 'string' ? e.transcript : '[audio input: transcription failed]';
        if (text.length > 100000) throw new Error('Transcription exceeds bounds.');
        await update(state => { if (Object.hasOwn(state.acceptedTurns, item)) state.acceptedTurns[item] = text;
          return { value: null, events: [{ kind: 'voice.transcript.revised', data: { item, text } }] }; });
      } else if (e.type === 'conversation.item.deleted') {
        const item = identifier(e.item_id as string);
        await update((_state, l) => { delete l.deletions[item]; return { value: null }; });
        await acknowledge(`delete:${epoch}:${item}`, { item }); await promote();
      } else if (e.type === 'response.created') {
        const value = e.response as { id: string; metadata?: { input_ref?: string } }; const id = identifier(value.id);
        const disposition = await update((state, l) => {
          if (l.responseId === id) return { value: 'duplicate' };
          if (!l.current || value.metadata?.input_ref !== l.current.ref || !['creating', 'cancelling'].includes(l.phase)) return { value: 'reject' };
          const op = state.operations[responseKey(l.current.ref)]!; op.status = 'accepted'; op.effect = 'complete'; op.delivery = 'delivered'; op.result = { responseId: id, status: 'active', origin: l.current.origin };
          l.responseId = id; const cancelling = l.phase === 'cancelling'; if (!cancelling) l.phase = 'active';
          return { value: cancelling ? 'cancel' : 'active' };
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
          const id = current.responseId!; await update((_state, l) => { l.phase = 'cancelling'; return { value: null }; });
          await intent(`cancel:${epoch}:${id}`, { id }, () => send({ type: 'response.cancel', response_id: id })); return;
        }
        audioBytes += pcm.length; options.onAudio(identifier(e.item_id as string), integer(e.content_index as number), pcm);
      } else if (e.type === 'response.output_audio_transcript.delta') {
        if (typeof e.delta !== 'string') throw new TypeError('Invalid caption.'); options.onCaption(identifier(e.item_id as string), e.delta);
      } else if (e.type === 'response.output_item.done') {
        const item = e.item as Record<string, unknown>;
        if (item?.type === 'function_call') {
          const id = identifier(item.call_id as string); const event = { ...item, response_id: e.response_id };
          const prior = calls.get(id); if (prior && canonical(prior.event as VoiceJson) !== canonical(event as VoiceJson)) throw new Error('Changed tool call.');
          if (!prior && calls.size >= 16) throw new Error('Pending tool limit.');
          if (!prior) calls.set(id, { event, expiresAt: options.clock.now() + 2000 });
        }
      } else if (e.type === 'response.done') {
        const value = e.response as { id: string; status: string; output?: Record<string, unknown>[] };
        const current = lane(await options.journal.read());
        for (const [id, call] of calls) if (call.event.response_id === value.id) {
          calls.delete(id);
          const eligible = current.responseId === value.id && current.phase === 'active' && options.clock.now() < call.expiresAt
            && value.status === 'completed' && value.output?.some(item => item.type === 'function_call' && item.call_id === id && item.status === 'completed');
          if (eligible && call.event.name === 'run_agent' && typeof call.event.arguments === 'string') {
            try { await options.onTool({ epoch, responseId: value.id, callId: id, name: 'run_agent', status: 'completed', arguments: call.event.arguments }); }
            catch { await noExecution(id, 'host-rejected'); }
          } else { options.onGap('tool-not-executed'); await noExecution(id, options.clock.now() >= call.expiresAt ? 'eligibility-unknown' : 'ineligible-response'); }
        }
        await update((state, l) => {
          if (l.responseId === value.id && l.current) {
            const op = state.operations[responseKey(l.current.ref)]!; op.status = 'accepted'; op.effect = 'complete'; op.result = { responseId: value.id, status: value.status, origin: l.current.origin };
            l.phase = 'idle'; l.current = null; l.responseId = null;
          }
          return { value: null };
        });
        await promote();
      } else if (e.type === 'conversation.item.created') {
        const item = e.item as { type?: string; call_id?: string };
        if (item?.type === 'function_call_output' && item.call_id) await acknowledge(`delivery:${epoch}:${item.call_id}`, { callId: item.call_id });
      } else if (e.type === 'error') options.onGap('provider-error');
    }),
    async interrupt(generation: PlaybackGeneration): Promise<void> {
      options.stopRenderer(); await connection.clear();
      if (options.mode === 'relay' && generation.providerItem) await connection.truncate(generation.providerItem, generation.contentIndex, providerCutoff(generation));
    },
    async deliverFunctionOutput(callId: string, operationId: string, result: VoiceJson): Promise<void> {
      identifier(callId); identifier(operationId); boundedJson(result, 16000);
      await intent(`delivery:${options.epoch}:${callId}`, { operationId, result }, () => send({ type: 'conversation.item.create', item: { type: 'function_call_output', call_id: callId, output: JSON.stringify(result) } }));
      await update(s => { const id = `followup:${options.epoch}:${callId}`;
        s.operations[id] ??= { ...operation(id, { operationId }), effect: 'none', result: { ref: `tool-result-${callId}`, origin: 'tool-result' } }; return { value: null }; });
      // During response.done, promotion happens after all tool callbacks settle; outside it the host calls tick.
    },
    async insertGrantContext(requestRef: string, context: string): Promise<void> {
      await intent(`context:${options.epoch}:${identifier(requestRef)}`, { context }, () => send(hostContextItem(`grant-${requestRef}`, context)));
    },
    completeAtQuietBoundary: (taskRef: string, revision: number, text: string, narrate: boolean): Promise<boolean> => ordered(async () => {
      const state = await options.journal.read(); const current = lane(state); identifier(taskRef); integer(revision, 1);
      if (current.phase !== 'idle' || current.waiting || current.userSpeaking || Object.keys(current.deletions).length || state.connection !== 'ready' || !state.media) return false;
      await intent(`completion-context:${options.epoch}:${taskRef}:${revision}`, { text }, () => send(hostContextItem(`result-${taskRef}-${revision}`, text)));
      if (narrate) await intent(`narration:${taskRef}:${revision}`, { taskRef, revision }, async () => {
        await update((s, l) => { queueResponse(s, l, { ref: `completion-${taskRef}-${revision}`, origin: 'completion' }); return { value: null }; }); await promote();
      });
      return true;
    }),
    reconcileResponse: (proof: { ref: string; outcome: 'not-created' | 'active' | 'settled'; responseId?: string }) => ordered(async () => {
      await update((state, l) => {
        if (l.current?.ref !== proof.ref || l.phase !== 'unknown') throw new Error('No matching unknown response.');
        const op = state.operations[responseKey(proof.ref)]!;
        if (proof.outcome === 'active') { l.responseId = identifier(proof.responseId!); l.phase = 'active'; op.status = 'accepted'; op.effect = 'complete'; op.result = { responseId: l.responseId, status: 'active', origin: l.current.origin }; }
        else { op.status = proof.outcome === 'settled' ? 'accepted' : 'rejected'; op.effect = proof.outcome === 'settled' ? 'complete' : 'none'; l.phase = 'idle'; l.current = null; l.responseId = null; }
        return { value: null };
      }); await promote();
    }),
    tick: () => ordered(async () => {
      const current = lane(await options.journal.read());
      if (Object.values(current.deletions).some(deadline => options.clock.now() >= deadline)) { options.onGap('input-delete-unconfirmed-replace-epoch'); await connection.close(); return; }
      for (const [id, call] of calls) if (options.clock.now() >= call.expiresAt) { calls.delete(id); options.onGap('tool-eligibility-unknown'); await noExecution(id, 'eligibility-unknown'); }
      await promote();
    }),
    drained(bytes: number): void { integer(bytes, 0, audioBytes); audioBytes -= bytes; },
  };
}
