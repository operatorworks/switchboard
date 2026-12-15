export { realtimeSessionUpdate, hostContextItem, realtimeEvent } from './protocol.js';
export type { RealtimeSettings } from './protocol.js';
export { createRealtimeConnection, replaceRealtimeEpoch } from './session.js';
/** Host broker makes the authenticated POST /v1/realtime/calls and retains returned call ownership. */
export async function brokerRealtimeSdp(offer: string, broker: (offer: string) => Promise<{ answer: string; callId: string }>) {
  if (typeof offer !== 'string' || !offer.startsWith('v=0') || offer.length > 100000) throw new TypeError('Invalid SDP offer.');
  const result = await broker(offer);
  if (!result.answer.startsWith('v=0') || result.answer.length > 100000 || !/^[A-Za-z0-9_-]{1,256}$/.test(result.callId)) throw new TypeError('Invalid brokered Realtime call.');
  return { answer: result.answer, callId: result.callId };
}
export function realtimeSidebandUrl(ownedCallId: string): string {
  if (!/^[A-Za-z0-9_-]{1,256}$/.test(ownedCallId)) throw new TypeError('Invalid owned call ID.');
  return `wss://api.openai.com/v1/realtime?call_id=${ownedCallId}`;
}
