import type { VoiceJson, VoiceJournal, VoiceProviderConnection, VoiceTransport, VoiceClock, VoicePreparationScope } from '../contracts.js';
import type { VoiceHostClock } from '../clock.js';
import type { EligibleVoiceCall } from '../bridge.js';
import type { RealtimeSettings } from './protocol.js';
import { realtimeEvent } from './protocol.js';
import { boundedJson, canonical, identifier, integer } from '../validation.js';
import { freshLane, fromSnapshot, snapshotOf } from './lane.js';
import { readRealtimeSnapshot, readInterruptPlan } from './state.js';
import { revokeUnusedGrants } from '../records.js';
import { createRealtimeRuntime } from './runtime.js';
export type RealtimeOptions = {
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
};
export function createRealtimeConnection(options: RealtimeOptions) {
  integer(options.epoch, 1); integer(options.maxAudioBytes, 2, 1440000);
  const runtime = createRealtimeRuntime(options);
  const yes = { available: true, evidence: 'fixture-qualified' } as const;
  const no = { available: false, evidence: 'documented' } as const;
  const request = <T = void>(action: Parameters<typeof runtime.request>[0]) => runtime.request(action) as Promise<T>;
  const connection: VoiceProviderConnection = {
    capabilities: { commitInput: no, cancel: yes, clear: yes, truncate: options.mode === 'relay' ? yes : no,
      reattach: options.mode === 'sideband' ? yes : no, playback: options.mode === 'relay' ? 'sample-rendered' : 'provider-buffer' },
    attach: () => request({ kind: 'attach', input: {} }),
    capture: pcm => {
      if (options.mode !== 'relay' || pcm.length % 2 || pcm.length > 24000) return Promise.reject(new Error('Invalid relay capture.'));
      return request({ kind: 'capture', input: { audio: Buffer.from(pcm).toString('base64') } });
    },
    commitInput: async () => { throw new Error('Server VAD commits input automatically.'); },
    cancel: () => request({ kind: 'cancel', input: {} }),
    clear: async id => { identifier(id); const plan = await request<VoiceJson>({ kind: 'clear', input: { id } }); return readInterruptPlan(plan, options.epoch); },
    truncate: (item, index, ms) => { identifier(item); integer(index); integer(ms); return request({ kind: 'truncate', input: { item, index, ms } }); },
    finishInterrupt: id => { identifier(id); return request({ kind: 'finish', input: { id } }); },
    close: runtime.close,
  };
  return { connection,
    receive(raw: unknown, epoch = options.epoch): Promise<void> {
      try {
        const frame = realtimeEvent(raw);
        if (epoch !== options.epoch) return Promise.resolve();
        return request({ kind: 'provider', input: { frame: frame as unknown as VoiceJson } });
      } catch (error) { runtime.dispatch({ kind: 'InvalidInput', reason: 'Invalid provider frame.' }); return Promise.reject(error); }
    },
    deliverFunctionOutput(callId: string, operationId: string, result: VoiceJson): Promise<void> {
      identifier(callId); identifier(operationId); boundedJson(result, 16000); return request({ kind: 'function-output', input: { callId, operationId, result } });
    },
    reconcileFunctionOutput(proof: { callId: string; delivered: true }): Promise<void> {
      identifier(proof.callId); if (proof.delivered !== true) return Promise.reject(new Error('Authoritative delivery evidence required.'));
      return request({ kind: 'reconcile-output', input: { callId: proof.callId } });
    },
    insertGrantContext(requestRef: string, context: string, scope: VoicePreparationScope): Promise<void> { identifier(requestRef); return runtime.context(scope, requestRef, context); },
    completeAtQuietBoundary(taskRef: string, revision: number, text: string, narrate: boolean): Promise<boolean> {
      identifier(taskRef); integer(revision, 1); return request<boolean>({ kind: 'complete', input: { taskRef, revision, text, narrate } });
    },
    reconcileResponse(proof: { ref: string; outcome: 'not-created' | 'active' | 'settled'; responseId?: string }): Promise<void> {
      identifier(proof.ref); if (proof.outcome === 'active') identifier(proof.responseId!); return request({ kind: 'reconcile', input: { ...proof } });
    },
    tick: (): Promise<void> => request({ kind: 'tick', input: {} }),
    drained(bytes: number): void { runtime.dispatch({ kind: 'Drained', bytes }); },
  };
}

/** Call only after the host proves the old conversation is retired and restores context
 * for waiting inputs. Unknown prior effects remain in operations for reconciliation. */
export async function replaceRealtimeEpoch(journal: VoiceJournal, fence: number, proof: { epoch: number; oldConversationRetired: true }): Promise<void> {
  integer(proof.epoch, 1);
  if (proof.oldConversationRetired !== true) throw new Error('Authoritative retirement proof required.');
  await journal.transact(fence, s => {
    if (s.providerEpoch !== proof.epoch) throw new Error('Stale replacement epoch.');
    const raw = s.providerState;
    const old = raw === null ? null : fromSnapshot(readRealtimeSnapshot(raw, (raw as { epoch: number }).epoch));
    if (old && old.epoch > proof.epoch) throw new Error('Replacement requires a strictly newer epoch.');
    if (!old || old.epoch === proof.epoch) return { state: s, events: [], value: null };
    if (old.current) { const op = s.operations[`response:${old.epoch}:${old.current.ref}`]; if (op && !['completed', 'cancelled', 'failed', 'incomplete'].includes((op.result as { status?: string } | null)?.status ?? '')) op.status = 'outcome-unknown'; }
    const waiting = old.waiting;
    if (waiting) {
      const id = `response:${proof.epoch}:${waiting.ref}`;
      s.operations[id] = { id, payload: canonical(waiting as unknown as VoiceJson), status: 'intent', effect: 'none', delivery: 'unknown', result: { phase: 'queued', origin: waiting.origin } };
    }
    revokeUnusedGrants(s, old.epoch);
    const retired = `epoch-retired:${old.epoch}`;
    s.operations[retired] = { id: retired, payload: canonical({ epoch: old.epoch }), status: 'accepted', effect: 'complete', delivery: 'unknown', result: { epoch: proof.epoch } };
    for (const op of Object.values(s.operations)) {
      if (op.id.startsWith(`followup:${old.epoch}:`) && op.effect === 'none') { const id = op.id.replace(`followup:${old.epoch}:`, `followup:${proof.epoch}:`); s.operations[id] = { ...op, id }; op.effect = 'complete'; }
    }
    const fresh = freshLane(proof.epoch, waiting); fresh.incarnation = old.incarnation;
    s.providerState = snapshotOf(fresh, s);
    return { state: s, events: [{ kind: 'voice.provider.replaced', data: { epoch: proof.epoch } }], value: null };
  });
}
