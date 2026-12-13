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
export function realtimeEvent(raw: unknown): Record<string, unknown> {
  const event = boundedJson(raw, 256000) as Record<string, unknown>;
  if (!event || typeof event !== 'object' || typeof event.type !== 'string') throw new TypeError('Invalid Realtime event.');
  return event;
}
export function hostContextItem(id: string, text: string) {
  identifier(id); if (typeof text !== 'string' || text.length > 16000) throw new TypeError('Realtime context exceeds bounds.');
  return { type: 'conversation.item.create', item: { id, type: 'message', role: 'system', content: [{ type: 'input_text', text }] } };
}
