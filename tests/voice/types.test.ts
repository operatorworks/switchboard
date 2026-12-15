import type { VoiceCommand, VoiceSessionOptions, AgentVoiceCapabilities } from '@operatorworks/switchboard/voice';
import { VoiceResampler, voiceWorkletUrl } from '@operatorworks/switchboard/voice/browser';
import type { RealtimeSettings } from '@operatorworks/switchboard/voice/openai-realtime';
const command: VoiceCommand = { kind: 'interrupt-speech', operationId: 'op', fence: 1, version: 0 };
const capabilities: AgentVoiceCapabilities = { incrementalText: 'message', evidence: 'fixture-qualified', effectVisibility: 'opaque', speechInterruptSafety: 'unsafe', restore: false, hostInteractions: false };
const settings: RealtimeSettings = { model: 'gpt-realtime-2.1', voice: 'marin', maxOutputTokens: 512 };
const worklet: URL = voiceWorkletUrl;
const resampler = new VoiceResampler(48000, 16000);
declare const options: VoiceSessionOptions;
void [command, capabilities, settings, worklet, resampler, options];

// These negative consumer fixtures must fail if the time brands collapse.
/* oxlint-disable typescript/ban-ts-comment */
import type { HostTimestamp, ProviderDeadlineUtc, ElapsedTimestamp, VoiceConnectContext, VoiceInterruptPlan, VoicePreparationScope, VoiceJournal } from '@operatorworks/switchboard/voice';
import { retirePlayback, applyVoicePlayedAck } from '@operatorworks/switchboard/voice';
declare const host: HostTimestamp;
declare const provider: ProviderDeadlineUtc;
declare const elapsed: ElapsedTimestamp;
declare const state: Parameters<typeof retirePlayback>[0];
declare const ack: Parameters<typeof applyVoicePlayedAck>[1];
retirePlayback(state, host);
// @ts-expect-error Provider UTC cannot retire shared host playback.
retirePlayback(state, provider);
// @ts-expect-error Process elapsed time cannot enter the shared ACK retention domain.
applyVoicePlayedAck(state, ack, elapsed);
// @ts-expect-error A number does not establish a checked host time domain.
retirePlayback(state, 10);
// @ts-expect-error Host timestamps cannot serve as provider deadlines.
const badDeadline: ProviderDeadlineUtc = host;
// @ts-expect-error Provider deadlines cannot serve as process elapsed timestamps.
const badElapsed: ElapsedTimestamp = provider;
declare const context: VoiceConnectContext;
declare const plan: VoiceInterruptPlan;
declare const scope: VoicePreparationScope;
declare const journal: VoiceJournal;
void [badDeadline, badElapsed, context.hostClock.now(), plan.retirementIds, scope.attemptId, journal.transactGuarded];
import type { VoiceStrategy, VoiceToolEligibility } from '@operatorworks/switchboard/voice';
import { createRealtimeConnection } from '@operatorworks/switchboard/voice/openai-realtime';
declare const strategy: VoiceStrategy;
strategy.connect(context);
// @ts-expect-error Every connect call must supply the session-owned context.
strategy.connect();
declare const standalone: Omit<Parameters<typeof createRealtimeConnection>[0], 'hostClock'>;
// @ts-expect-error A standalone adapter cannot silently choose an independent host anchor.
createRealtimeConnection(standalone);
// @ts-expect-error Tool authority cannot be constructed structurally by a consumer.
const forgedEligibility: VoiceToolEligibility = {};
// @ts-expect-error Interrupt target membership is immutable.
plan.targets.push({ generationIds: [], item: 'item', contentIndex: 0 });
journal.withFence(1, current => {
  // @ts-expect-error Fenced writers cannot change the current descriptor.
  current.descriptor.ownerInstance = 'changed';
  // @ts-expect-error Fenced writers cannot change the current operation ledger.
  current.pendingTasks.push('task');
});
void forgedEligibility;
