import type { RunObservation, RunObservationListener } from '../core/run-observation.js';
import type { HostAdapter, HostSegmentRequest, HostSegmentResult } from '../core/host-adapter.js';
import type { SpeechClause, SpeechSink } from './contracts.js';
import { identifier, integer } from './validation.js';
import { createSpeechParser } from './speech.js';
export interface AgentVoiceCapabilities {
  incrementalText: 'token' | 'message' | 'final'; evidence: 'documented' | 'fixture-qualified';
  effectVisibility: 'observed' | 'opaque'; speechInterruptSafety: 'qualified-replaceable' | 'unsafe';
  restore: boolean; hostInteractions: boolean;
}
export interface AgentDriverInput {
  operationId: string; text: string; signal: AbortSignal;
  recordIntent: HostSegmentRequest['recordIntent'];
  onObservation: RunObservationListener;
  onText(event: { messageId: string; text: string; delta: string; revision: number; revised: boolean }): void;
}
export interface AgentDriver<Result = unknown> {
  readonly capabilities: AgentVoiceCapabilities;
  run(input: AgentDriverInput): Promise<Result>;
  interruptSpeech(): Promise<void>;
}
/** Normalize observations once. Does not claim native tool parity or manufacture token cadence. */
export function createAgentDriver<Result>(options: {
  capabilities: AgentVoiceCapabilities;
  execute(input: AgentDriverInput, observe: RunObservationListener): Promise<Result>;
  interrupt?: () => Promise<void>;
  maxTextBytes?: number;
}): AgentDriver<Result> {
  const max = integer(options.maxTextBytes ?? 100000, 1);
  let busy = false;
  return {
    capabilities: Object.freeze({ ...options.capabilities }),
    async run(input) {
      identifier(input.operationId);
      if (busy) throw new Error('Agent execution lane occupied.');
      busy = true;
      const texts = new Map<string, { text: string; revision: number }>(); let bytes = 0;
      try {
        return await options.execute(input, (event: RunObservation) => {
          if (event.kind === 'text') {
            identifier(event.messageId);
            const prior = texts.get(event.messageId) ?? { text: '', revision: 0 };
            const next = event.mode === 'delta' ? prior.text + event.text : event.text;
            bytes += new TextEncoder().encode(next).length - new TextEncoder().encode(prior.text).length;
            if (bytes > max || texts.size >= 128 && !texts.has(event.messageId)) throw new Error('Agent text exceeds voice bounds.');
            const revised = !next.startsWith(prior.text);
            const revision = prior.revision + (revised ? 1 : 0);
            texts.set(event.messageId, { text: next, revision });
            input.onText({ messageId: event.messageId, text: next, delta: revised ? '' : next.slice(prior.text.length), revision, revised });
          }
          input.onObservation(event);
        });
      } finally { busy = false; }
    },
    async interruptSpeech() {
      if (options.capabilities.speechInterruptSafety === 'qualified-replaceable' && options.capabilities.effectVisibility === 'observed') await options.interrupt?.();
    },
  };
}
/** Host adapter keeps its recordIntent, continuation batches, error/effect/delivery and native binding intact. */
export function createHostAgentDriver(adapter: HostAdapter, capabilities: AgentVoiceCapabilities): AgentDriver<HostSegmentResult> {
  return createAgentDriver({ capabilities,
    execute: (input, onObservation) => adapter.run({ hostOperationId: input.operationId, prompt: input.text,
      signal: input.signal, recordIntent: input.recordIntent, onObservation }),
    interrupt: async () => { await adapter.interrupt({ timeoutMs: 1000 }); },
  });
}
/** Connect normalized text to speech with explicit host content selection and bounded pending work. */
export function createSpokenOutput(options: {
  sink: SpeechSink; select(messageId: string): boolean; maxBytes?: number;
  onClause?(clause: SpeechClause): void; onOmission(reason: string): void;
}) {
  const parsers = new Map<string, ReturnType<typeof createSpeechParser>>();
  let chain: Promise<unknown> = Promise.resolve(); let pendingBytes = 0; let fenced = false; let failure: unknown;
  function submit(clause: SpeechClause): void {
    const bytes = new TextEncoder().encode(clause.text).length;
    if (fenced || pendingBytes + bytes > (options.maxBytes ?? 100000)) { options.onOmission('speech-backpressure'); return; }
    pendingBytes += bytes;
    chain = chain.then(async () => { if (!fenced) {
      const pressure = await options.sink.submitClause(clause);
      if (pressure !== 'accepted') options.onOmission(pressure); else options.onClause?.(clause);
    } }).catch(async error => { failure = error; fenced = true; options.onOmission('synthesis-failed'); await options.sink.clear(); }).finally(() => { pendingBytes -= bytes; });
    void chain.catch(() => {});
  }
  return {
    text(event: { messageId: string; delta: string; revision: number; revised: boolean }) {
      if (!options.select(event.messageId) || fenced) return;
      if (event.revised) { fenced = true; const cleared = options.sink.clear();
        chain = Promise.all([chain, cleared]); void chain.catch(() => {}); options.onOmission('source-revision'); return; }
      let parser = parsers.get(event.messageId);
      if (!parser) { if (parsers.size >= 128) { options.onOmission('message-limit'); return; }
        parser = createSpeechParser(event.messageId, event.revision, options.onOmission); parsers.set(event.messageId, parser); }
      for (const clause of parser.push(event.delta)) submit(clause);
    },
    async finish() {
      for (const parser of parsers.values()) for (const clause of parser.finish()) submit(clause);
      await chain; if (failure) throw failure; if (!fenced) await options.sink.finish();
    },
    async interrupt() { fenced = true; await options.sink.clear(); },
  };
}
