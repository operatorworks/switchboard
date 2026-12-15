export function realtimeEvidence() {
  const continuations = new Map(); const outputCalls = new Set(); const acknowledged = new Set(); const requested = new Map();
  let acknowledgedAt;
  return {
    sent(event) {
      if (event.item?.type === 'function_call_output') outputCalls.add(event.item.call_id);
      const metadata = event.response?.metadata;
      if (event.type === 'response.create' && metadata?.origin === 'tool-result') {
        for (const call of outputCalls) if (metadata.input_ref === `tool-result-${call}`) requested.set(metadata.input_ref, call);
      }
    },
    receive(frame, arrivedAt) {
      if ((frame.type === 'conversation.item.added' || frame.type === 'conversation.item.created') && frame.item?.type === 'function_call_output' && outputCalls.has(frame.item.call_id)) {
        acknowledged.add(frame.item.call_id); acknowledgedAt ??= arrivedAt;
      }
      const response = frame.response;
      const call = requested.get(response?.metadata?.input_ref);
      if (frame.type === 'response.created' && response.metadata?.origin === 'tool-result' && call) {
        if (!continuations.has(response.id)) continuations.set(response.id, { call, audio: 0, captions: 0, completed: false });
      }
      const continuation = continuations.get(response?.id);
      if (frame.type === 'response.done' && continuation) continuation.completed = response.status === 'completed';
    },
    audio(responseId, bytes) { const response = continuations.get(responseId); if (response) response.audio += bytes; },
    caption(responseId, text) { const response = continuations.get(responseId); if (response) response.captions += text.length; },
    get acknowledgedAt() { return acknowledgedAt; },
    get complete() { return [...continuations.values()].some(r => acknowledged.has(r.call) && r.audio > 0 && r.captions > 0 && r.completed); },
  };
}
