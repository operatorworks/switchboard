import type { VoiceJson, VoiceJournal, VoiceProviderConnection, VoiceTransport, VoiceClock, VoicePreparationScope } from '../contracts.js';
import type { VoiceHostClock } from '../clock.js';
import type { EligibleVoiceCall } from '../bridge.js';
import type { RealtimeSettings } from './protocol.js';
import { realtimeEvent, hostContextItem } from './protocol.js';
import { boundedJson, identifier, integer } from '../validation.js';
import { readInterruptPlan } from './state.js';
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
    capture: (pcm, admission) => {
      if (options.mode !== 'relay' || pcm.length % 2 || pcm.length > 24000) return Promise.reject(new Error('Invalid relay capture.'));
      return runtime.capture(Buffer.from(pcm).toString('base64'), admission);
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
        if (epoch !== options.epoch || frame.type === 'unknown') return Promise.resolve();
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
      identifier(taskRef); integer(revision, 1); hostContextItem(`result-${taskRef}-${revision}`, text); return request<boolean>({ kind: 'complete', input: { taskRef, revision, text, narrate } });
    },
    reconcileResponse(proof: { ref: string; outcome: 'not-created' | 'active' | 'settled'; responseId?: string }): Promise<void> {
      identifier(proof.ref); if (!['not-created', 'active', 'settled'].includes(proof.outcome)) throw new TypeError('Invalid reconciliation outcome.'); if (proof.outcome === 'active') identifier(proof.responseId!); return request({ kind: 'reconcile', input: { ...proof } });
    },
    tick: (): Promise<void> => request({ kind: 'tick', input: {} }),
    drained(bytes: number): void { runtime.dispatch({ kind: 'Drained', bytes }); },
  };
}

export { replaceRealtimeEpoch } from './replacement.js';
