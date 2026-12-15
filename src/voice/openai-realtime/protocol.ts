import { boundedJson, identifier, integer } from '../validation.js';
export interface RealtimeSettings { model: 'gpt-realtime-2.1' | 'gpt-realtime-2.1-mini'; voice: string; maxOutputTokens: number; transcriptionModel?: 'gpt-4o-mini-transcribe' | 'gpt-4o-transcribe'; }
export function realtimeSessionUpdate(settings: RealtimeSettings) {
  if (!['gpt-realtime-2.1', 'gpt-realtime-2.1-mini'].includes(settings.model)) throw new TypeError('Explicit GA Realtime 2.1 model required.');
  identifier(settings.voice); integer(settings.maxOutputTokens, 1, 4096);
  const transcriptionModel = settings.transcriptionModel ?? 'gpt-4o-mini-transcribe';
  if (!['gpt-4o-mini-transcribe', 'gpt-4o-transcribe'].includes(transcriptionModel)) throw new TypeError('Unsupported input transcription model.');
  return { type: 'session.update', session: { type: 'realtime', model: settings.model, output_modalities: ['audio'], max_output_tokens: settings.maxOutputTokens,
    audio: { input: { transcription: { model: transcriptionModel }, format: { type: 'audio/pcm', rate: 24000 }, turn_detection: { type: 'server_vad', create_response: false, interrupt_response: false } },
      output: { format: { type: 'audio/pcm', rate: 24000 }, voice: settings.voice } },
    tools: [{ type: 'function', name: 'run_agent', description: 'Delegate only with a host-issued requestRef; references never grant authority.',
      parameters: { type: 'object', additionalProperties: false, required: ['requestRef', 'agentId', 'request'], properties: {
        requestRef: { type: 'string' }, agentId: { type: 'string' }, request: { type: 'string' }, operationRef: { type: 'string' } } } }] } };
}
/** Bounded, owned provider input. Unknown protocol additions cannot enter a known branch. */
type Item = Record<string, unknown> & { type: string };
type Response = { id: string; metadata?: { input_ref?: string }; status?: string; output?: Item[] };
export type RealtimeProviderEvent =
  | { type: 'input_audio_buffer.speech_started' | 'input_audio_buffer.speech_stopped'; item_id?: string }
  | { type: 'input_audio_buffer.committed' | 'conversation.item.deleted'; item_id: string }
  | { type: 'conversation.item.input_audio_transcription.completed'; item_id: string; transcript: string }
  | { type: 'conversation.item.input_audio_transcription.failed'; item_id: string }
  | { type: 'response.created' | 'response.done'; response: Response }
  | { type: 'response.output_audio.delta' | 'response.output_audio_transcript.delta'; response_id: string; item_id: string; content_index: number; delta: string }
  | { type: 'response.output_item.done'; response_id: string; item: Item }
  | { type: 'conversation.item.added' | 'conversation.item.created'; item: Item }
  | { type: 'conversation.item.truncated'; item_id: string; content_index: number; audio_end_ms: number }
  | { type: 'output_audio_buffer.started' | 'output_audio_buffer.stopped' | 'output_audio_buffer.cleared'; response_id: string }
  | { type: 'error'; error: { code?: string; event_id?: string } }
  | { type: 'unknown'; providerType: string };
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('Invalid Realtime object.');
  return value as Record<string, unknown>;
}
function text(value: unknown, limit: number): string {
  if (typeof value !== 'string' || value.length > limit) throw new TypeError('Invalid Realtime text.');
  return value;
}
function item(value: unknown): Item {
  const result = object(value); text(result.type, 128);
  if (result.id !== undefined) identifier(result.id as string);
  if (result.type === 'function_call' || result.type === 'function_call_output') identifier(result.call_id as string);
  if (result.type === 'function_call') {
    identifier(result.name as string); text(result.arguments, 20000);
    if (result.status !== undefined && !['in_progress', 'completed', 'incomplete'].includes(result.status as string)) throw new TypeError('Invalid function status.');
  }
  return result as Item;
}
export function realtimeEvent(raw: unknown): RealtimeProviderEvent {
  const e = object(boundedJson(raw, 256000)); const type = text(e.type, 128);
  switch (type) {
    case 'input_audio_buffer.speech_started': case 'input_audio_buffer.speech_stopped': return { type, ...(e.item_id === undefined ? {} : { item_id: identifier(e.item_id as string) }) };
    case 'input_audio_buffer.committed': case 'conversation.item.deleted':
    case 'conversation.item.input_audio_transcription.failed': return { type, item_id: identifier(e.item_id as string) };
    case 'conversation.item.input_audio_transcription.completed': return { type, item_id: identifier(e.item_id as string), transcript: text(e.transcript, 100000) };
    case 'response.created': case 'response.done': {
      const r = object(e.response); const response: Response = { id: identifier(r.id as string) };
      if (r.metadata !== undefined && r.metadata !== null) {
        const metadata = object(r.metadata);
        if (metadata.input_ref !== undefined) response.metadata = { input_ref: identifier(metadata.input_ref as string) };
      }
      if (type === 'response.done') {
        if (!['completed', 'cancelled', 'failed', 'incomplete'].includes(r.status as string)) throw new TypeError('Invalid response terminal status.');
        response.status = r.status as string;
      }
      if (r.output !== undefined) {
        if (!Array.isArray(r.output) || r.output.length > 256) throw new TypeError('Invalid response output.');
        response.output = r.output.map(item);
      }
      return { type, response };
    }
    case 'response.output_audio.delta': case 'response.output_audio_transcript.delta': {
      const delta = text(e.delta, 256000);
      if (type === 'response.output_audio.delta' && (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(delta)
        || (delta.length / 4 * 3 - (delta.endsWith('==') ? 2 : delta.endsWith('=') ? 1 : 0)) % 2)) throw new TypeError('Invalid PCM base64.');
      return { type, response_id: identifier(e.response_id as string), item_id: identifier(e.item_id as string), content_index: integer(e.content_index as number), delta };
    }
    case 'response.output_item.done': return { type, response_id: identifier(e.response_id as string), item: item(e.item) };
    case 'conversation.item.added': case 'conversation.item.created': return { type, item: item(e.item) };
    case 'conversation.item.truncated': return { type, item_id: identifier(e.item_id as string), content_index: integer(e.content_index as number), audio_end_ms: integer(e.audio_end_ms as number) };
    case 'output_audio_buffer.started': case 'output_audio_buffer.stopped': case 'output_audio_buffer.cleared': return { type, response_id: identifier(e.response_id as string) };
    case 'error': {
      const input = object(e.error); const error: { code?: string; event_id?: string } = {};
      if (input.code !== undefined && input.code !== null) error.code = text(input.code, 256);
      if (input.event_id !== undefined && input.event_id !== null) error.event_id = identifier(input.event_id as string);
      return { type, error };
    }
    default: return { type: 'unknown', providerType: type };
  }
}
export function hostContextItem(id: string, text: string) {
  identifier(id); if (typeof text !== 'string' || text.length > 16000) throw new TypeError('Realtime context exceeds bounds.');
  return { type: 'conversation.item.create', item: { id, type: 'message', role: 'system', content: [{ type: 'input_text', text }] } };
}
