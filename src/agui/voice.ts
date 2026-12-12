import { EventType } from '@ag-ui/core';
import type { MessagesSnapshotEvent } from '@ag-ui/core';
import { createProjection, encodeBasic } from './basic.js';
import type { BasicFact, ProjectionOptions } from './basic.js';
import { encodeAdvanced } from './advanced.js';
import { encodeTerminals } from './terminals.js';
import type { Json } from './internal.js';
import { boundedJson, identifier, integer } from '../voice/validation.js';
export type VoiceFact = BasicFact | { kind: 'voice'; name: `voice.${string}`; data: Json };
/** Orchestration source only. The selected native/text source alone owns generated assistant TEXT. */
export function createVoiceProjection(options: ProjectionOptions) {
  const result = createProjection<VoiceFact>(options, (fact: Json, scope) => {
    const value = fact as { kind: string; name?: string; data?: Json };
    if (value.kind === 'voice') {
      if (typeof value.name !== 'string' || !/^voice\.[a-z][a-z.-]{0,63}$/.test(value.name)) throw new TypeError('Invalid voice fact name.');
      return encodeAdvanced({ kind: 'custom', namespace: 'operatorworks.voice', schemaVersion: '1', name: value.name, publicPayload: value.data! }, scope);
    }
    if (value.kind === 'run-finished' || value.kind === 'run-failed') return encodeTerminals(fact, scope);
    return encodeBasic(fact, scope);
  });
  if (result.kind !== 'ok') return result;
  const projection = result.value; let terminal = false;
  return { ...result, value: { ...projection, accept(fact: VoiceFact) {
    if (terminal) { projection.close(); return projection.accept(fact); }
    const mapped = projection.accept(fact);
    if (mapped.kind === 'mapped' && (fact.kind === 'run-finished' || fact.kind === 'run-failed')) terminal = true;
    return mapped;
  } } };
}
/** Host supplies the complete canonical message set and stored public IDs; never re-key another source. */
export async function voiceConversationSnapshot(messages: MessagesSnapshotEvent['messages']): Promise<MessagesSnapshotEvent> {
  const event: MessagesSnapshotEvent = boundedJson({ type: EventType.MESSAGES_SNAPSHOT, messages }, 1000000);
  const { MessagesSnapshotEventSchema } = await import('@ag-ui/core/schemas');
  MessagesSnapshotEventSchema.parse(event);
  return event;
}
export interface MultiplexedVoiceEvent { sequence: number; sourceKey: string; runId: string; event: Json; }
export function voiceEnvelope(sequence: number, sourceKey: string, runId: string, event: Json): MultiplexedVoiceEvent {
  integer(sequence, 1); identifier(sourceKey); identifier(runId);
  return boundedJson({ sequence, sourceKey, runId, event }, 1100000, 20010);
}
