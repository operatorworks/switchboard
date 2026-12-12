import type { VoiceProviderConnection, VoiceTransport, SpeechClause } from '../contracts.js';
import type { AgentDriver, AgentDriverInput } from '../agent-driver.js';
import { createSpokenOutput } from '../agent-driver.js';
import { createAuraSink, auraDocumentedLimits } from './aura.js';
import type { AuraLimits } from './aura.js';
import { createDeepgramStt } from './stt.js';
import type { ConfirmedVoiceTurn } from './stt.js';
/** Factories hold credentials server-side; URLs contain only documented non-secret configuration. */
export function deepgramUrls(options: { mode: 'flux' | 'nova-3'; voice: string }) {
  if (!/^aura-2-[a-z-]+-en$/.test(options.voice)) throw new TypeError('Explicit Aura English voice required.');
  return { stt: options.mode === 'flux' ? 'wss://api.deepgram.com/v2/listen?model=flux-general-en&encoding=linear16&sample_rate=16000'
    : 'wss://api.deepgram.com/v1/listen?model=nova-3&encoding=linear16&sample_rate=16000&channels=1&interim_results=true&vad_events=true&endpointing=300',
    tts: `wss://api.deepgram.com/v1/speak?model=${options.voice}&encoding=linear16&sample_rate=24000&container=none` };
}
export function createDeepgramCascade(options: {
  stt: VoiceTransport; tts: VoiceTransport; replaceTts(epoch: number): Promise<VoiceTransport>; mode: 'flux' | 'nova-3'; epoch: number; now(): number;
  limits?: AuraLimits; onAudio(pcm: Uint8Array, group: { groupId: string; epoch: number }): void; onPartial(text: string): void;
  onTurn(turn: ConfirmedVoiceTurn): void; onSpeechStart(): void; onGap(reason: string): void;
}) {
  const aura = createAuraSink({ transport: options.tts, now: options.now, limits: options.limits ?? auraDocumentedLimits,
    onAudio: options.onAudio, onPressure: options.onGap, onProcessing: () => {} });
  const stt = createDeepgramStt({ ...options, transport: options.stt });
  const yes = { available: true, evidence: 'fixture-qualified' } as const;
  const no = { available: false, evidence: 'documented' } as const;
  const connection: VoiceProviderConnection = {
    capabilities: { commitInput: yes, cancel: no, clear: yes, truncate: no, reattach: no, playback: 'sample-rendered' },
    attach: async () => {}, capture: pcm => stt.capture(pcm), commitInput: () => stt.finalize(),
    cancel: async () => { throw new Error('Cascade task cancellation is a separate host control.'); },
    clear: () => aura.clear(), truncate: async () => { throw new Error('Aura context truncation unsupported.'); },
    close: async () => { await Promise.all([options.stt.close(), aura.clear()]); },
  };
  return { connection, stt, aura,
    /** Host must durably admit input/intent first; this method never admits or retries work. */
    async speakAgent<Result>(driver: AgentDriver<Result>, input: AgentDriverInput, speechPlan: { generationId: string; select(messageId: string): boolean; admitClause(clause: SpeechClause): Promise<boolean> }): Promise<Result> {
      if (!aura.active) aura.replace(await options.replaceTts(aura.epoch + 1));
      const sink = aura.beginGroup(speechPlan.generationId);
      const speech = createSpokenOutput({ sink: {
        submitClause: async clause => await speechPlan.admitClause(clause) ? sink.submitClause(clause) : 'omitted',
        finish: () => sink.finish(), clear: () => sink.clear(),
      }, select: speechPlan.select, onOmission: options.onGap });
      try {
        const result = await driver.run({ ...input, onText: e => { input.onText(e); speech.text(e); } });
        if (result && typeof result === 'object' && 'kind' in result && result.kind === 'failed') await speech.interrupt();
        else { try { await speech.finish(); } catch { options.onGap('speech-failed-task-preserved'); } }
        return result;
      } catch (error) { await speech.interrupt(); throw error; }
    },
  };
}
