import './fixtures/source-loader.mjs';
import './fixtures/offline.mjs';
import assert from 'node:assert/strict';
import { regressionTest } from './fixtures/realtime-regression-register.mjs';
const test = regressionTest(import.meta.url);
import { appendFileSync } from 'node:fs';
import { EventSchema } from '@ag-ui/core/schemas';
const { createVoiceProjection, voiceConversationSnapshot, voiceEnvelope, createAguiProjection } = await import('@operatorworks/switchboard/agui');
const bounds = { maxEntities: 256, maxPayloadBytes: 100000, maxJsonDepth: 32, maxJsonNodes: 10000 };
test('multiplexed orchestration and native sources validate independently with authoritative heard revision', async () => {
  const voice = createVoiceProjection({ threadId: 'thread', runId: 'voice-run', sourceKey: 'voice', bounds }).value;
  const native = createAguiProjection({ threadId: 'thread', runId: 'task-run', sourceKey: 'native', bounds }).value;
  const envelopes = []; let sequence = 0;
  function feed(p, source, run, fact) { const r = p.accept(fact); assert.equal(r.kind, 'mapped');
    for (const e of r.events) { EventSchema.parse(e); envelopes.push(voiceEnvelope(++sequence, source, run, e)); } }
  feed(voice, 'voice', 'voice-run', { kind: 'run-started' });
  feed(native, 'native', 'task-run', { kind: 'run-started' });
  feed(voice, 'voice', 'voice-run', { kind: 'voice', name: 'voice.transcript.partial', data: { text: 'draft' } });
  feed(native, 'native', 'task-run', { kind: 'text-complete', message: { scope: [], id: 'assistant' }, role: 'assistant', text: 'Generated full answer.' });
  feed(native, 'native', 'task-run', { kind: 'run-finished', outcome: 'success' });
  const assistant = envelopes.find(e => e.event.type === 'TEXT_MESSAGE_START').event.messageId;
  const messages = [{ id: 'unrelated', role: 'user', content: 'Earlier text' }, { id: assistant, role: 'assistant', content: 'Generated full answer.', metadata: { voice: { heard: [], exactWords: 'unconfirmed', renderedSamples: 1200 } } }];
  const snapshot = await voiceConversationSnapshot(messages); EventSchema.parse(snapshot);
  envelopes.push(voiceEnvelope(++sequence, 'voice', 'voice-run', snapshot));
  feed(voice, 'voice', 'voice-run', { kind: 'voice', name: 'voice.transcript.revised', data: { messageId: assistant, heard: [], uncertain: true } });
  feed(voice, 'voice', 'voice-run', { kind: 'run-finished', outcome: 'success' });
  if (process.env.AGUI_COLLECTOR_PATH) for (const [i, row] of envelopes.entries()) appendFileSync(process.env.AGUI_COLLECTOR_PATH, JSON.stringify({ path: `voice/${i}`, definition: 'Event', value: row.event, expected: true, ts: true, py: true, origin: 'switchboard-projection' }) + '\n');
  function reduce(rows) { let cursor = 0; let result = []; const runs = new Map();
    for (const row of rows) { if (row.sequence <= cursor) continue; cursor = row.sequence;
      const e = row.event; if (e.type === 'RUN_STARTED') { assert(!runs.has(row.sourceKey)); runs.set(row.sourceKey, true); }
      if (e.type === 'RUN_FINISHED') { assert(runs.get(row.sourceKey)); runs.set(row.sourceKey, false); }
      if (e.type === 'MESSAGES_SNAPSHOT') result = e.messages;
    } return result;
  }
  assert.deepEqual(reduce([...envelopes, ...envelopes]), messages); assert.equal(messages[1].content, 'Generated full answer.');
  assert.equal(envelopes.filter(e => e.event.type === 'TEXT_MESSAGE_START').length, 1);
});
