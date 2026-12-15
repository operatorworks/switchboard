/** Exercise eligibility through the actual adapter; never fabricate a live capability. */
export async function completeTool(adapter, call) {
  const item = { type: 'function_call', call_id: call.callId, name: call.name, status: call.status, arguments: call.arguments };
  await adapter.receive({ type: 'response.output_item.done', response_id: call.responseId, item });
  await adapter.receive({ type: 'response.done', response: { id: call.responseId, status: 'completed', output: [item] } });
}
export async function addPlayback(journal, overrides = {}) {
  await journal.transact(1, state => {
    state.generations.g = { id: 'g', rendererId: 'sink', rendererLease: 1, mediaEpoch: 1, renderRate: 24000,
      issued: 48000, sourceSamples: 48000, providerRate: 24000, offset: 0, status: 'playing', retiredAt: null,
      uncertain: false, providerItem: 'item', contentIndex: 0, ...overrides };
    return { state, events: [], value: null };
  });
}
