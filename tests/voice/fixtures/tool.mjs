/** Exercise eligibility through the actual adapter; never fabricate a live capability. */
export async function completeTool(adapter, call) {
  const item = { type: 'function_call', call_id: call.callId, name: call.name, status: call.status, arguments: call.arguments };
  await adapter.receive({ type: 'response.output_item.done', response_id: call.responseId, item });
  await adapter.receive({ type: 'response.done', response: { id: call.responseId, status: 'completed', output: [item] } });
}
