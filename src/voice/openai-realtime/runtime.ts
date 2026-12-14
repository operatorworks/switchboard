import { VoiceAuthorityRefusedError } from '../authority.js';
import { canonical, VoiceAdmissionError, VoiceJournalNotificationLostError, VoiceLeaseLostError } from '../validation.js';
import { elapsedTimestamp, providerDeadlineUtc } from '../clock.js';
import { scheduleVoiceTimer, withVoiceDeadline } from '../recovery.js';
import type { VoiceJson, VoicePreparationScope } from '../contracts.js';
import type { RealtimeEvent, RealtimeEffect, RealtimeState } from './state.js';
import type { AdapterRequest, AdapterWork, DurableResult } from './engine-state.js';
import { freshEngine } from './engine-state.js';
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
  const scopes = new Map<string, VoicePreparationScope>();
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
    if (draining) return false; // BusyNotInvoked: caller retries admission only.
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
    port: { dispatch: decide, submit, state: () => state } });
  function cancel(id: string) { timers.get(id)?.(); timers.delete(id); }
  function timer(id: string, callback: () => void) { cancel(id); timers.set(id, schedule(2000, callback)); }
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
        reason: error instanceof StaleAdmissionError ? 'stale-admission' : error instanceof VoiceAdmissionError ? 'admission-refused' : error instanceof VoiceLeaseLostError ? 'lease-lost' : 'storage' });
    }
  }
  function writer(id: string, frame: VoiceJson) {
    const serialized = JSON.stringify(frame);
    // withFence releases its lock on synchronous return; completion is observed separately.
    void options.journal.withFence(options.fence, current => {
      if (!current) throw new Error('Realtime requires current-state fenced writer context.');
      if (options.transport.bufferedAmount > 256000 || !decide({ kind: 'WriterEntryRequested', id, current })) {
        cancel(`writer:${id}`); dispatch({ kind: 'WriterSettled', id, outcome: 'refused' }); dispatch({ kind: 'WriterAdvanced', id }); return;
      }
      if (!decide({ kind: 'WriterInvoking', id })) { cancel(`writer:${id}`); dispatch({ kind: 'WriterSettled', id, outcome: 'refused' }); dispatch({ kind: 'WriterAdvanced', id }); return; }
      let completion: void | Promise<void>;
      try { completion = options.transport.send(serialized); }
      catch (error) { dispatch({ kind: 'WriterSettled', id, outcome: 'failed', reason: error instanceof Error ? error.message : 'Transport invocation unknown.' }); dispatch({ kind: 'WriterAdvanced', id }); return; }
      dispatch({ kind: 'WriterAdvanced', id });
      Promise.resolve(completion).then(() => { cancel(`writer:${id}`); dispatch({ kind: 'WriterSettled', id, outcome: 'completed' }); }, error => { cancel(`writer:${id}`); dispatch({ kind: 'WriterSettled', id, outcome: 'failed', reason: error instanceof Error ? error.message : 'Transport completion unknown.' }); });
    }).catch(error => { cancel(`writer:${id}`); dispatch({ kind: 'WriterSettled', id, outcome: 'refused', reason: error instanceof Error ? error.message : 'Writer refused.' }); });
  }
  function publish(effect: Extract<RealtimeEffect, { kind: 'PublishMedia' }>) {
    void options.journal.withFence(options.fence, current => {
      if (!decide({ kind: 'PublishAdmission', id: effect.id, current })) return;
      const e = realtimeEvent(effect.frame);
      if (e.type !== 'response.output_audio.delta' && e.type !== 'response.output_audio_transcript.delta') return;
      if (e.type === 'response.output_audio.delta') options.onAudio(e.item_id, e.content_index, new Uint8Array(Buffer.from(e.delta, 'base64')), e.response_id);
      else options.onCaption(e.item_id, e.delta, e.response_id);
    }).catch(() => {}).finally(() => dispatch({ kind: 'PublishCompleted', id: effect.id, requestId: effect.requestId }));
  }
  function runWork(requestId: string, work: AdapterWork, generation: number) {
    switch (work.kind) {
      case 'Request': follow(requestId, work.action); return;
      case 'Policy':
        void withVoiceDeadline(Promise.resolve().then(() => options.admitInput(work.item)), 2000, schedule).then(decision => follow(requestId, { kind: 'policy', input: { item: work.item, decision } }), () => follow(requestId, { kind: 'policy', input: { item: work.item, decision: 'overflow' } })); return;
      case 'SessionUpdate': dispatch({ kind: 'AdapterWork', requestId, work: { kind: 'Write', id: null, positive: true, frame: realtimeSessionUpdate(options.settings) } }); settled(requestId); return;
      case 'Preparation': {
        const ref = `response:${options.epoch}:${work.response.ref}`;
        const done = (scope: object | null, success: boolean) => dispatch({ kind: 'PreparationFinished', requestId, scope, success });
        if (generation !== state.safetyGeneration || state.closed) { done(null, true); return; }
        if (work.response.origin !== 'input' || !options.prepareResponse || authority.isPrepared(ref)) { done(null, true); return; }
        const scope = authority.prepare(ref); scopes.set(requestId, scope);
        timer(`prepare:${requestId}`, () => done(scope, false));
        Promise.resolve().then(() => options.prepareResponse!(work.response.ref, ref, scope)).then(() => done(scope, true), () => done(scope, false)); return;
      }
      case 'Tool': {
        if (generation !== state.safetyGeneration || state.closed) { follow(requestId, { kind: 'no-execution', input: { callId: work.call.callId, reason: 'eligibility-unknown' } }); return; }
        const eligibility = authority.tool(work.call, work.responseRef);
        void withVoiceDeadline(Promise.resolve().then(() => options.onTool({ ...work.call, eligibility })), 2000, schedule).then(() => { authority.release(eligibility); dispatch({ kind: 'ToolFinished', requestId, callId: work.call.callId, failed: false }); }, () => { authority.release(eligibility); dispatch({ kind: 'ToolFinished', requestId, callId: work.call.callId, failed: true }); }); return;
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
      case 'CancelPreparation': cancel(`prepare:${effect.requestId}`); scopes.delete(effect.requestId); break;
      case 'WriterTimer': timer(`writer:${effect.id}`, () => dispatch({ kind: 'WriterSettled', id: effect.id, outcome: 'failed', reason: 'Writer deadline exceeded.' })); break;
      case 'RequestTimer': timer(effect.requestId, () => dispatch({ kind: 'RequestExpired', requestId: effect.requestId })); break;
      case 'CancelRequestTimer': cancel(effect.requestId); break;
      case 'StopRenderer': options.stopRenderer(); break;
      case 'Gap': options.onGap(effect.reason); break;
      case 'AuthorityFault': options.onGap(`journal-${effect.reason}-requires-reconciliation`); dispatch({ kind: 'LocalClose', requestId: 'fault' }); break;
      case 'Cleanup': for (const stop of timers.values()) stop(); timers.clear(); scopes.clear(); void Promise.resolve(options.transport.close()).catch(() => {}); break;
      case 'Resolve': case 'Reject': {
        const r = requests.get(effect.requestId); if (!r) break; requests.delete(effect.requestId);
        if (effect.kind === 'Resolve') r.resolve(effect.value); else r.reject(effect.error ?? new VoiceAuthorityRefusedError(effect.reason)); break;
      }
    }
  }
  return { request, dispatch, authority,
    close: () => submit<void>({ kind: 'LocalClose', requestId: `close:${++sequence}` }),
    context: async (scope: VoicePreparationScope, requestRef: string, context: string) => {
      const fresh = await authority.context(scope, requestRef, context); if (!fresh) return;
      // The committed context operation is rechecked at physical entry by the reducer.
      await submit({ kind: 'ContextWriteRequested', requestId: `context-send:${++sequence}`, scope, requestRef, context });
    },
  };
}
