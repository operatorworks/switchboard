import { VoiceAuthorityRefusedError } from '../authority.js';
import { canonical, VoiceAdmissionError, VoiceJournalNotificationLostError, VoiceLeaseLostError } from '../validation.js';
import { elapsedTimestamp, providerDeadlineUtc } from '../clock.js';
import { scheduleVoiceTimer } from '../recovery.js';
import type { VoiceJson, VoicePreparationScope, VoiceReadState } from '../contracts.js';
import type { RealtimeEvent, RealtimeEffect, RealtimeState } from './state.js';
import type { AdapterRequest, AdapterWork, DurableResult } from './engine-state.js';
import { BusyNotInvokedError, freshEngine } from './engine-state.js';
import { reduceRealtime } from './machine.js';
import { reduceDurable } from './durable.js';
import { createRealtimeAuthority } from './authority-runtime.js';
import { realtimeSessionUpdate, realtimeEvent } from './protocol.js';
import type { RealtimeOptions } from './session.js';
class StaleAdmissionError extends VoiceAdmissionError {}
export type RealtimeInput = RealtimeEvent extends infer E ? E extends RealtimeEvent ? Omit<E, 'sequence' | 'time' | 'epoch' | 'fence'> : never : never;

/** One assignable machine state, one FIFO, and one deferred effect launcher.
 * All continuations below dispatch data; only drain assigns protocol state. */
export function createRealtimeRuntime(options: RealtimeOptions) {
  const incarnation = globalThis.crypto.randomUUID();
  let state: RealtimeState = { engine: freshEngine(), maxAudioBytes: options.maxAudioBytes, phase: { kind: 'idle', waiting: null }, reconciliation: { kind: 'clear' }, safetyGeneration: 0,
    epoch: options.epoch, fence: options.fence, incarnation, providerTime: null, closed: false, capabilities: [], preparedProofs: [], pending: null, backlog: [], retainedBytes: 0, retainedCount: 0, audioBytes: 0 };
  let sequence = 0; let draining = false; let scheduled = false; let launching = false; let initialized = false;
  const queue: RealtimeEvent[] = []; const effects: RealtimeEffect[] = [];
  const requests = new Map<string, { resolve(value: VoiceJson): void; reject(error: unknown): void }>();
  const timers = new Map<string, () => void>();
  const captures = new Map<string, (current: VoiceReadState) => boolean>();
  const writerPayloads = new Map<string, string>();
  const mediaPayloads = new Map<string, VoiceJson>();
  const schedule = options.clock.schedule ?? scheduleVoiceTimer;
  const sample = () => ({ host: options.hostClock.now(), elapsed: elapsedTimestamp(options.clock.now()), provider: providerDeadlineUtc(options.clock.utc()) });
  function dispatch(input: RealtimeInput): boolean {
    const event = { ...input, sequence: ++sequence, epoch: options.epoch, fence: options.fence, time: sample() } as RealtimeEvent;
    queue.push(event); if (draining) return false;
    draining = true; let allowed = false; let refusal: string | null = null;
    try {
      while (queue.length) {
        const next = queue.shift()!; const result = reduceRealtime(state, next); state = result.state;
        for (const effect of result.effects) {
          if (effect.kind === 'Decision') { if (next === event) allowed = effect.allowed; }
          else if (next === event && (effect.kind === 'Resolve' || effect.kind === 'Reject') && !requests.has(effect.requestId)) {
            if (effect.kind === 'Reject') refusal = effect.reason; else allowed = effect.value === true;
          } else effects.push(effect);
        }
      }
    } finally { draining = false; }
    defer();
    if (refusal && ['BoundaryRequested', 'CapabilityMinted', 'PreparationCompleted', 'Drained'].includes(input.kind)) throw new VoiceAuthorityRefusedError(refusal);
    return allowed;
  }
  function decide(input: RealtimeInput): boolean {
    if (draining) throw new BusyNotInvokedError('Reentrant boundary is not invoked.');
    return dispatch(input);
  }
  function defer() {
    if (scheduled || launching || !effects.length) return;
    scheduled = true; queueMicrotask(launch);
  }
  function launch() {
    scheduled = false; launching = true;
    try { while (effects.length) {
      const effect = effects.shift()!;
      try { run(effect); } catch (error) {
        if ('requestId' in effect) dispatch({ kind: 'AdapterSettled', requestId: effect.requestId, error: error instanceof Error ? error.message : 'Effect failed.' });
      }
    } } finally { launching = false; defer(); }
  }
  function submit<T>(input: RealtimeInput & { requestId: string }): Promise<T> {
    return new Promise<VoiceJson>((resolve, reject) => {
      requests.set(input.requestId, { resolve, reject });
      try { dispatch(input); } catch (error) { requests.delete(input.requestId); reject(error); }
    }) as Promise<T>;
  }
  const authority = createRealtimeAuthority({ ...options, incarnation, sessionId: () => state.engine.sessionId,
    port: { dispatch: decide, submit } });
  function cancel(id: string) { timers.get(id)?.(); timers.delete(id); }
  function timer(id: string, callback: () => void, delay = 2000) { cancel(id); timers.set(id, schedule(delay, callback)); }
  function settled(requestId: string, error?: unknown) { dispatch({ kind: 'AdapterSettled', requestId, ...(error ? { error: error instanceof Error ? error.message : 'Effect failed.' } : {}) }); }
  function request(action: AdapterRequest): Promise<VoiceJson> {
    if (!initialized) { initialized = true; void submit({ kind: 'AdapterRequested', requestId: 'initialize', action: { kind: 'initialize', input: {} } }).catch(() => {}); }
    return submit({ kind: 'AdapterRequested', requestId: `api:${++sequence}`, action: structuredClone(action) });
  }
  function follow(requestId: string, action: AdapterRequest) { dispatch({ kind: 'AdapterRequested', requestId, action }); }
  async function persist(effect: Extract<RealtimeEffect, { kind: 'Persist' }>) {
    if (effect.event.kind !== 'AdapterRequested') { await authority.persist(effect); return; }
    const event = effect.event;
    try {
      if (typeof options.journal.transactGuarded !== 'function') throw new Error('Realtime requires guarded journal commits.');
      let value: unknown;
      try { value = await options.journal.transactGuarded(options.fence, current => reduceDurable(current, event, incarnation, options.mode), current => {
        if (!decide({ kind: 'CommitAdmissionRequested', effectId: effect.effectId, generation: effect.safetyGeneration, current, recovery: ['fault', 'invoked', 'write-failed', 'prepared'].includes(event.action.kind) })) throw new StaleAdmissionError('Stale adapter candidate.');
      }); } catch (error) {
        if (!(error instanceof VoiceJournalNotificationLostError)) throw error;
        const current = await options.journal.read();
        const receipt = current.operations[`realtime-receipt:${options.epoch}`];
        if (!receipt || receipt.payload !== canonical({ sequence: event.sequence, incarnation }) || receipt.effect !== 'complete') throw error;
        const saved = receipt.result as unknown as { transition: DurableResult; acceptedMedia: boolean };
        value = saved.acceptedMedia ? { ...saved.transition, work: [...saved.transition.work, { kind: 'Media', frame: (event.action.input as { frame: VoiceJson }).frame }] } : saved.transition;
      }
      dispatch({ kind: 'JournalCommitted', requestId: event.requestId, effectId: effect.effectId, safetyGeneration: effect.safetyGeneration, current: await options.journal.read(), value: value as VoiceJson });
    } catch (error) {
      dispatch({ kind: 'JournalFailed', requestId: event.requestId, effectId: effect.effectId, error,
        reason: error instanceof StaleAdmissionError || error instanceof BusyNotInvokedError ? 'stale-admission' : error instanceof VoiceAdmissionError ? 'admission-refused' : error instanceof VoiceLeaseLostError ? 'lease-lost' : 'storage' });
    }
  }
  function writer(id: string, frame: VoiceJson) {
    writerPayloads.set(id, JSON.stringify(frame));
    // withFence releases its lock on synchronous return; completion is observed separately.
    void options.journal.withFence(options.fence, current => {
      if (!current) throw new Error('Realtime requires current-state fenced writer context.');
      const captureRef = state.engine.writes.find(w => w.id === id)?.captureRef;
      const captureAllowed = !captureRef || captures.get(captureRef)?.(current) === true;
      if (!decide({ kind: 'WriterEntryRequested', id, current, captureAllowed, bufferedAmount: options.transport.bufferedAmount })) {
        if (decide({ kind: 'WriterParkRequested', id })) return;
        cancel(`writer:${id}`); writerPayloads.delete(id); dispatch({ kind: 'WriterSettled', id, outcome: 'refused' }); dispatch({ kind: 'WriterAdvanced', id }); return;
      }
      const serialized = writerPayloads.get(id);
      if (serialized === undefined || !decide({ kind: 'WriterInvoking', id })) { cancel(`writer:${id}`); writerPayloads.delete(id); dispatch({ kind: 'WriterSettled', id, outcome: 'refused' }); dispatch({ kind: 'WriterAdvanced', id }); return; }
      writerPayloads.delete(id);
      let completion: void | Promise<void>;
      try { completion = options.transport.send(serialized); }
      catch (error) { dispatch({ kind: 'WriterSettled', id, outcome: 'failed', reason: error instanceof Error ? error.message : 'Transport invocation unknown.' }); dispatch({ kind: 'WriterAdvanced', id }); return; }
      dispatch({ kind: 'WriterAdvanced', id });
      Promise.resolve(completion).then(() => { cancel(`writer:${id}`); writerPayloads.delete(id); dispatch({ kind: 'WriterSettled', id, outcome: 'completed' }); }, error => { cancel(`writer:${id}`); writerPayloads.delete(id); dispatch({ kind: 'WriterSettled', id, outcome: 'failed', reason: error instanceof Error ? error.message : 'Transport completion unknown.' }); });
    }).catch(error => { if (error instanceof BusyNotInvokedError) { dispatch({ kind: 'WriterEntryDeferred', id }); return; } cancel(`writer:${id}`); writerPayloads.delete(id); dispatch({ kind: 'WriterSettled', id, outcome: 'refused', reason: error instanceof Error ? error.message : 'Writer refused.' }); });
  }
  function publish(effect: Extract<RealtimeEffect, { kind: 'PublishMedia' }>) {
    const { id, requestId } = effect; mediaPayloads.set(id, effect.frame);
    void options.journal.withFence(options.fence, current => {
      if (!decide({ kind: 'PublishAdmission', id, current })) return;
      const frame = mediaPayloads.get(id); if (!frame) return;
      const e = realtimeEvent(frame);
      if (e.type !== 'response.output_audio.delta' && e.type !== 'response.output_audio_transcript.delta') return;
      if (e.type === 'response.output_audio.delta') options.onAudio(e.item_id, e.content_index, new Uint8Array(Buffer.from(e.delta, 'base64')), e.response_id);
      else options.onCaption(e.item_id, e.delta, e.response_id);
    }).then(() => { mediaPayloads.delete(id); dispatch({ kind: 'PublishCompleted', id, requestId }); }, error => { mediaPayloads.delete(id); dispatch({ kind: error instanceof BusyNotInvokedError ? 'PublicationDeferred' : 'PublishCompleted', id, requestId }); });
  }
  function runWork(requestId: string, work: AdapterWork, generation: number) {
    switch (work.kind) {
      case 'Request': follow(requestId, work.action); return;
      case 'Promotion': void request({ kind: 'promote', input: {} }).then(() => settled(requestId), () => settled(requestId)); return;
      case 'Policy':
        if (!decide({ kind: 'WorkAdmissionRequested', requestId, generation, work })) { dispatch({ kind: 'PolicyFinished', requestId, item: work.item, decision: 'overflow' }); return; }
        timer(`policy:${requestId}:${work.item}`, () => dispatch({ kind: 'PolicyFinished', requestId, item: work.item, decision: 'overflow' }));
        Promise.resolve().then(() => options.admitInput(work.item)).then(decision => dispatch({ kind: 'PolicyFinished', requestId, item: work.item, decision }), () => dispatch({ kind: 'PolicyFinished', requestId, item: work.item, decision: 'overflow' })); return;
      case 'SessionUpdate': dispatch({ kind: 'AdapterWork', requestId, work: { kind: 'Write', id: null, positive: true, frame: realtimeSessionUpdate(options.settings) } }); settled(requestId); return;
      case 'Preparation': {
        const ref = `response:${options.epoch}:${work.response.ref}`;
        const done = (scope: object | null, success: boolean) => dispatch({ kind: 'PreparationFinished', requestId, scope, success });
        if (!decide({ kind: 'WorkAdmissionRequested', requestId, generation, work })) { done(null, false); return; }
        if (work.response.origin !== 'input' || !options.prepareResponse || authority.isPrepared(ref)) { done(null, true); return; }
        const scope = authority.prepare(ref);
        timer(`prepare:${requestId}`, () => done(scope, false));
        Promise.resolve().then(() => options.prepareResponse!(work.response.ref, ref, scope)).then(() => done(scope, true), () => done(scope, false)); return;
      }
      case 'Tool': {
        if (!decide({ kind: 'WorkAdmissionRequested', requestId, generation, work })) { dispatch({ kind: 'ToolFinished', requestId, callId: work.call.callId, failed: true }); return; }
        const eligibility = authority.tool(work.call, work.responseRef);
        timer(`tool:${requestId}:${work.call.callId}`, () => dispatch({ kind: 'ToolFinished', requestId, callId: work.call.callId, failed: true }));
        Promise.resolve().then(() => options.onTool({ ...work.call, eligibility })).then(() => dispatch({ kind: 'ToolFinished', requestId, callId: work.call.callId, failed: false }), () => dispatch({ kind: 'ToolFinished', requestId, callId: work.call.callId, failed: true })); return;
      }
      default: settled(requestId);
    }
  }
  function run(effect: RealtimeEffect) {
    switch (effect.kind) {
      case 'Persist': void persist(effect); break;
      case 'RunWork': runWork(effect.requestId, effect.work, effect.generation); break;
      case 'EnterWriter': writer(effect.id, effect.frame); break;
      case 'PublishMedia': publish(effect); break;
      case 'ProviderTimer': cancel('provider-ack'); timers.set('provider-ack', schedule(effect.delay, () => dispatch({ kind: 'ProviderExpired', token: effect.token }))); break;
      case 'CancelProviderTimer': cancel('provider-ack'); break;
      case 'CancelWriter': cancel(`writer:${effect.id}`); writerPayloads.delete(effect.id); break;
      case 'CancelTool': cancel(`tool:${effect.requestId}:${effect.callId}`); break;
      case 'CancelPolicy': cancel(`policy:${effect.requestId}:${effect.item}`); break;
      case 'CancelPreparation': cancel(`prepare:${effect.requestId}`); break;
      case 'WriterTimer': timer(`writer:${effect.id}`, () => { writerPayloads.delete(effect.id); dispatch({ kind: 'WriterExpired', id: effect.id, stage: effect.stage }); }, effect.delay); break;
      case 'RequestTimer': timer(effect.requestId, () => dispatch({ kind: 'RequestExpired', requestId: effect.requestId, token: effect.token }), effect.delay); break;
      case 'CancelRequestTimer': cancel(effect.requestId); break;
      case 'StopRenderer': options.stopRenderer(); break;
      case 'Gap': options.onGap(effect.reason); break;
      case 'AuthorityFault': options.onGap(`journal-${effect.reason}-requires-reconciliation`); dispatch({ kind: 'LocalClose', requestId: 'fault' }); break;
      case 'Cleanup': captures.clear(); for (const stop of timers.values()) stop(); timers.clear(); writerPayloads.clear(); mediaPayloads.clear(); void Promise.resolve(options.transport.close()).catch(() => {}); break;
      case 'Resolve': case 'Reject': {
        const r = requests.get(effect.requestId); if (!r) break; requests.delete(effect.requestId);
        if (effect.kind === 'Resolve') r.resolve(effect.value); else r.reject(effect.error ?? new VoiceAuthorityRefusedError(effect.reason)); break;
      }
    }
  }
  return { request, dispatch, authority,
    capture: (audio: string, admission?: (current?: VoiceReadState) => boolean): Promise<void> => {
      const ref = `capture:${++sequence}`;
      captures.set(ref, admission ?? (() => true));
      return request({ kind: 'capture', input: { audio, ref } }).then(() => {}).finally(() => captures.delete(ref));
    },
    close: () => submit<void>({ kind: 'LocalClose', requestId: `close:${++sequence}` }),
    context: (scope: VoicePreparationScope, requestRef: string, context: string): Promise<void> => authority.context(scope, requestRef, context),
  };
}
