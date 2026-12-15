import { createVoiceHostClock } from '@operatorworks/switchboard/voice';
import { initialVoiceState } from '@operatorworks/switchboard/voice';
import { createVoiceTestJournal } from '@operatorworks/switchboard/testkit';
import { createRealtimeConnection } from '@operatorworks/switchboard/voice/openai-realtime';
export function makeRealtimeFixture(extra = {}) {
  let time = 0; const sent = []; const gaps = [];
  const store = createVoiceTestJournal(initialVoiceState({ sessionId: 'session', conversationId: 'conversation', principal: 'principal', scope: 'scope', authorityRepo: 'host', ownerInstance: 'owner' }, 1, 0));
  const transport = { bufferedAmount: 0, send: async raw => { sent.push(JSON.parse(raw)); }, close: async () => {} };
  const clock = extra.clock ?? { now: () => time, utc: () => time, schedule: extra.schedule };
  const r = createRealtimeConnection({ hostClock: createVoiceHostClock(clock), transport, settings: { model: 'gpt-realtime-2.1', voice: 'marin', maxOutputTokens: 512 }, mode: 'relay', epoch: 1,
    journal: store.journal, fence: 1, clock, maxAudioBytes: 1440000,
    admitInput: async () => 'accepted', onAudio() {}, onCaption() {}, onGap: gap => gaps.push(gap), onTool: async () => {}, stopRenderer() {}, ...extra });
  return { r, store, transport, sent, gaps, advance: ms => { time += ms; },
    commit: item_id => r.receive({ type: 'input_audio_buffer.committed', item_id }),
    created: (ref, id = 'r') => r.receive({ type: 'response.created', response: { id, metadata: { input_ref: ref } } }),
    done: (id = 'r', status = 'completed', output = []) => r.receive({ type: 'response.done', response: { id, status, output } }),
  };
}
