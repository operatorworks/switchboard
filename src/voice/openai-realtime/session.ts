import type { VoiceJson, VoiceJournal, VoiceProviderConnection, VoiceTransport, PlaybackGeneration } from '../contracts.js';
import type { EligibleVoiceCall } from '../bridge.js';
import { boundedJson, canonical, identifier, integer } from '../validation.js';
import { providerCutoff } from '../playback.js';
import { hostContextItem, realtimeEvent, realtimeSessionUpdate } from './protocol.js';
import type { RealtimeSettings } from './protocol.js';
export function createRealtimeConnection(options: {
  transport: VoiceTransport; settings: RealtimeSettings; mode: 'relay' | 'sideband'; epoch: number;
  journal: VoiceJournal; fence: number; now(): number; maxAudioBytes: number;
  /** Host policy decision only; library commits input identity and response intent atomically. */
  admitInput(itemId: string): Promise<'accepted' | 'overflow' | 'duplicate'>;
  onAudio(itemId: string, contentIndex: number, pcm: Uint8Array): void;
  onCaption(itemId: string, text: string): void; onGap(reason: string): void;
  onTool(call: EligibleVoiceCall): Promise<void>;
  /** Journal/mint delegation grants and insert their context before the response write. */
  prepareResponse?(itemId: string): Promise<void>;
  /** Fences the local renderer/track immediately, before network cancellation. */
  stopRenderer(): void;
}) {
  integer(options.epoch, 1); integer(options.maxAudioBytes, 2, 1440000);
  let response: string | null = null; let pendingInput: string | null = null; let waitingInput: string | null = null;
  let audioBytes = 0; let fenced = false; let closed = false; let responseAllowed = false;
  const cancelledResponses = new Set<string>();
  let deletion: { item: string; expiresAt: number } | null = null;
  const calls = new Map<string, { event: Record<string, unknown>; expiresAt: number }>();
  let serial: Promise<unknown> = Promise.resolve();
  const ordered = <T>(work: () => Promise<T>) => { const next = serial.then(work); serial = next.catch(() => {}); return next; };
  async function send(event: unknown): Promise<void> {
    if (closed || options.transport.bufferedAmount > 256000) throw new Error('Realtime transport unavailable/pressured.');
    await options.transport.send(JSON.stringify(event));
  }
  async function intent(id: string, payload: VoiceJson, write: () => Promise<void>): Promise<void> {
    const text = canonical(payload);
    const fresh = await options.journal.transact(options.fence, s => {
      if (s.providerEpoch !== options.epoch) throw new Error('Stale Realtime owner/epoch.');
      const prior = s.operations[id]; if (prior) {
        if (prior.payload !== text) throw new Error('Realtime operation changed.');
        return { state: s, events: [], value: false };
      }
      if (id.startsWith(`response:${options.epoch}:`)) {
        const item = id.slice(`response:${options.epoch}:`.length);
        s.acceptedTurns[item] ??= '[audio input: transcription pending]';
      }
      s.operations[id] = { id, payload: text, status: 'intent', effect: 'unknown', delivery: 'unknown', result: null }; s.version++;
      return { state: s, events: [{ kind: 'voice.operation', data: { id, status: 'intent' } }], value: true };
    });
    if (fresh) {
      try { await write(); }
      catch { options.onGap('provider-operation-unknown'); throw new Error('Provider operation requires reconciliation.'); }
    }
  }
  async function createResponse(item: string): Promise<void> {
    if (response || pendingInput || deletion) throw new Error('Realtime response lane occupied.');
    pendingInput = item; responseAllowed = true;
    await intent(`response:${options.epoch}:${item}`, { item }, async () => {
      await options.prepareResponse?.(item);
      await send({ type: 'response.create', response: { metadata: { input_ref: item } } });
    });
  }
  async function noExecution(callId: string, reason: string): Promise<void> {
    await intent(`no-execution:${options.epoch}:${callId}`, { reason }, () => send({ type: 'conversation.item.create', item: {
      type: 'function_call_output', call_id: callId, output: JSON.stringify({ status: 'not-executed', reason }) } }));
  }
  const cap = { available: true, evidence: 'fixture-qualified' } as const;
  const no = { available: false, evidence: 'documented' } as const;
  const connection: VoiceProviderConnection = {
    capabilities: { commitInput: cap, cancel: cap, clear: cap, truncate: options.mode === 'relay' ? cap : no,
      reattach: options.mode === 'sideband' ? cap : no, playback: options.mode === 'relay' ? 'sample-rendered' : 'provider-buffer' },
    attach: () => send(realtimeSessionUpdate(options.settings)),
    capture: async pcm => { if (options.mode !== 'relay') throw new Error('WebRTC uses negotiated tracks.');
      if (pcm.length % 2 || pcm.length > 24000) throw new Error('Realtime capture exceeds bounds.');
      await send({ type: 'input_audio_buffer.append', audio: Buffer.from(pcm).toString('base64') }); },
    commitInput: () => send({ type: 'input_audio_buffer.commit' }),
    cancel: () => ordered(async () => { if (response) { const id = response; cancelledResponses.add(id); response = null; await send({ type: 'response.cancel', response_id: id }); } }),
    clear: () => ordered(async () => {
      options.stopRenderer(); fenced = true; responseAllowed = false;
      if (response) { const id = response; cancelledResponses.add(id); response = null; await send({ type: 'response.cancel', response_id: id }); }
      if (options.mode === 'sideband') await send({ type: 'output_audio_buffer.clear' });
      // Relay remains fenced until an explicitly admitted new generation; native tracks must retire on ambiguous clear.
    }),
    truncate: (item, contentIndex, milliseconds) => ordered(async () => {
      if (options.mode !== 'relay') throw new Error('WebRTC has no exact sample cutoff.');
      identifier(item); integer(contentIndex); integer(milliseconds);
      await intent(`truncate:${options.epoch}:${item}:${contentIndex}`, { item, contentIndex, milliseconds },
        () => send({ type: 'conversation.item.truncate', item_id: item, content_index: contentIndex, audio_end_ms: milliseconds }));
    }),
    close: async () => { closed = true; options.stopRenderer(); await options.transport.close(); },
  };
  return { connection,
    receive: (raw: unknown, epoch = options.epoch) => ordered(async () => {
      if (closed || epoch !== options.epoch) return;
      const s = await options.journal.read(); if (s.fence !== options.fence || s.providerEpoch !== epoch) throw new Error('Stale Realtime event.');
      const e = realtimeEvent(raw);
      if (e.type === 'input_audio_buffer.committed') {
        const item = identifier(e.item_id as string);
        const admitted = await options.admitInput(item);
        if (admitted === 'overflow') {
          deletion = { item, expiresAt: options.now() + 2000 };
          await intent(`delete:${epoch}:${item}`, { item }, () => send({ type: 'conversation.item.delete', item_id: item }));
        } else if (admitted === 'accepted') {
          if (response || pendingInput) {
            if (waitingInput) { options.onGap('response-lane-overflow'); throw new Error('Response lane overflow.'); }
            waitingInput = item;
          } else await createResponse(item);
        }
      } else if (e.type === 'conversation.item.input_audio_transcription.completed' || e.type === 'conversation.item.input_audio_transcription.failed') {
        const item = identifier(e.item_id as string);
        await options.journal.transact(options.fence, current => {
          if (current.providerEpoch !== epoch || !Object.hasOwn(current.acceptedTurns, item)) return { state: current, events: [], value: null };
          const text = e.type === 'conversation.item.input_audio_transcription.completed' && typeof e.transcript === 'string' ? e.transcript : '[audio input: transcription failed]';
          if (text.length > 100000) throw new Error('Transcription exceeds bounds.');
          current.acceptedTurns[item] = text; current.version++;
          return { state: current, events: [{ kind: 'voice.transcript.revised', data: { item, text } }], value: null };
        });
      } else if (e.type === 'conversation.item.deleted') {
        if (e.item_id === deletion?.item) deletion = null;
      } else if (e.type === 'response.created') {
        const value = e.response as { id?: string; metadata?: { input_ref?: string } };
        const id = identifier(value.id!);
        if (response === id) return;
        if (!pendingInput || !responseAllowed || value.metadata?.input_ref !== pendingInput) {
          cancelledResponses.add(id); if (cancelledResponses.size > 4096) throw new Error('Cancelled response ledger full.');
          await send({ type: 'response.cancel', response_id: id }); options.onGap('unadmitted-response-cancelled'); return;
        }
        response = id; pendingInput = null; responseAllowed = false; fenced = false; audioBytes = 0;
      } else if (e.type === 'response.output_audio.delta') {
        if (fenced || !response || e.response_id !== response) return;
        if (typeof e.delta !== 'string' || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(e.delta)) throw new TypeError('Invalid audio base64.');
        const pcm = new Uint8Array(Buffer.from(e.delta, 'base64'));
        if (pcm.length % 2 || audioBytes + pcm.length > options.maxAudioBytes) {
          options.stopRenderer(); fenced = true; options.onGap('realtime-audio-overflow'); await send({ type: 'response.cancel', response_id: response }); response = null; return;
        }
        audioBytes += pcm.length; options.onAudio(identifier(e.item_id as string), integer(e.content_index as number), pcm);
      } else if (e.type === 'response.output_audio_transcript.delta') {
        if (typeof e.delta !== 'string') throw new TypeError('Invalid caption.');
        options.onCaption(identifier(e.item_id as string), e.delta);
      } else if (e.type === 'response.output_item.done') {
        const item = e.item as Record<string, unknown>;
        if (item?.type === 'function_call') {
          if (calls.size >= 16) throw new Error('Realtime pending tool limit.');
          const id = identifier(item.call_id as string);
          const prior = calls.get(id);
          const event = { ...item, response_id: e.response_id };
          if (prior && canonical(prior.event as VoiceJson) !== canonical(event as VoiceJson)) throw new Error('Changed tool call.');
          calls.set(id, { event, expiresAt: options.now() + 2000 });
        }
      } else if (e.type === 'response.done') {
        const value = e.response as { id: string; status: string; output?: Record<string, unknown>[] };
        for (const [id, call] of calls) if (call.event.response_id === value.id) {
          calls.delete(id);
          const eligible = value.output?.some(item => item.type === 'function_call' && item.call_id === id && item.status === 'completed');
          if (!cancelledResponses.has(value.id) && value.status === 'completed' && eligible && call.event.name === 'run_agent' && typeof call.event.arguments === 'string') {
            try { await options.onTool({ epoch, responseId: value.id, callId: id, name: 'run_agent', status: 'completed', arguments: call.event.arguments }); }
            catch { options.onGap('tool-rejected'); await noExecution(id, 'host-rejected'); }
          } else { options.onGap('tool-not-executed'); await noExecution(id, 'ineligible-response'); }
        }
        if (response === value.id) response = null;
        if (waitingInput && !deletion) { const next = waitingInput; waitingInput = null; await createResponse(next); }
      } else if (e.type === 'error') options.onGap('provider-error');
    }),
    async interrupt(generation: PlaybackGeneration): Promise<void> {
      options.stopRenderer(); await connection.clear();
      if (options.mode === 'relay' && generation.providerItem) await connection.truncate(generation.providerItem, generation.contentIndex, providerCutoff(generation));
    },
    async deliverFunctionOutput(callId: string, operationId: string, result: VoiceJson): Promise<void> {
      identifier(callId); identifier(operationId); boundedJson(result, 16000);
      await intent(`delivery:${options.epoch}:${callId}`, { operationId, result }, () => send({ type: 'conversation.item.create', item: { type: 'function_call_output', call_id: callId, output: JSON.stringify(result) } }));
    },
    async insertGrantContext(requestRef: string, context: string): Promise<void> {
      await intent(`context:${options.epoch}:${identifier(requestRef)}`, { context }, () => send(hostContextItem(`grant-${requestRef}`, context)));
    },
    async completeAtQuietBoundary(taskRef: string, revision: number, text: string, narrate: boolean): Promise<boolean> {
      const s = await options.journal.read(); identifier(taskRef); integer(revision, 1);
      if (response || pendingInput || waitingInput || s.connection !== 'ready' || !s.media) return false;
      await intent(`completion-context:${options.epoch}:${taskRef}:${revision}`, { text }, () => send(hostContextItem(`result-${taskRef}-${revision}`, text)));
      // Audible narration is a logical completion operation, not a per-epoch retry.
      if (narrate) await intent(`narration:${taskRef}:${revision}`, { taskRef, revision }, () => createResponse(`completion-${taskRef}-${revision}`));
      return true;
    },
    async tick(): Promise<void> {
      if (deletion && options.now() >= deletion.expiresAt) { fenced = true; options.stopRenderer(); options.onGap('input-delete-unconfirmed-replace-epoch'); void connection.close(); }
      for (const [id, call] of calls) if (options.now() >= call.expiresAt) { calls.delete(id); options.onGap('tool-eligibility-unknown'); await noExecution(id, 'eligibility-unknown'); }
    },
    drained(bytes: number): void { integer(bytes, 0, audioBytes); audioBytes -= bytes; },
  };
}
