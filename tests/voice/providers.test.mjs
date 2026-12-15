import { addPlayback } from './fixtures/tool.mjs';
import { completeTool } from './fixtures/tool.mjs';
const { makeRealtimeFixture } = await import('./fixtures/realtime.mjs');
import './fixtures/source-loader.mjs';
import './fixtures/offline.mjs';
import assert from 'node:assert/strict';
import { regressionTest } from './fixtures/realtime-regression-register.mjs';
const test = regressionTest(import.meta.url);
const { createVoiceHostClock } = await import('@operatorworks/switchboard/voice');
const { createDeepgramCascade, createAuraSink, auraDocumentedLimits, createDeepgramStt } = await import('@operatorworks/switchboard/voice/deepgram');
const { createRealtimeConnection, realtimeSessionUpdate, brokerRealtimeSdp, realtimeSidebandUrl } = await import('@operatorworks/switchboard/voice/openai-realtime');
const { createAgentDriver, createVoiceToolBridge, initialVoiceState } = await import('@operatorworks/switchboard/voice');
const { createVoiceTestJournal, syntheticPcm } = await import('@operatorworks/switchboard/testkit');
const transport = () => ({ bufferedAmount: 0, sent: [], closed: false, async send(data) { this.sent.push(typeof data === 'string' ? JSON.parse(data) : data); }, async close() { this.closed = true; } });
const descriptor = { sessionId: 'session', conversationId: 'conversation', principal: 'principal', scope: 'scope', authorityRepo: 'host', ownerInstance: 'owner' };
const store = () => createVoiceTestJournal(initialVoiceState(descriptor, 1, 0));
const settings = { model: 'gpt-realtime-2.1', voice: 'marin', maxOutputTokens: 512 };
test('cascade synthetic audio and ACK occur before agent gate release', async () => {
  const stt = transport(); const tts = transport(); const gaps = []; let received = 0; let acked = 0; let done = false;
  let release; let first; const held = new Promise(r => { release = r; }); const rendered = new Promise(r => { first = r; });
  const cascade = createDeepgramCascade({ captureStartSample: 0, confirmedRanges: [], stt, tts, replaceTts: async () => transport(), mode: 'flux', epoch: 1, now: () => 0,
    onAudio: pcm => { received += pcm.length; acked += pcm.length / 2; first(); }, onPartial() {}, onTurn() {}, onSpeechStart() {}, onGap: r => gaps.push(r) });
  tts.send = async data => { const event = JSON.parse(data); tts.sent.push(event);
    if (event.type === 'Flush') { cascade.aura.receive(syntheticPcm('two-tone', 24000, 2400), 1); cascade.aura.receive({ type: 'Flushed', sequence_id: 0 }, 1); } };
  const driver = createAgentDriver({ capabilities: { incrementalText: 'token', effectVisibility: 'opaque', speechInterruptSafety: 'unsafe', evidence: 'fixture-qualified', restore: false, hostInteractions: false },
    execute: async (_input, observe) => { observe({ kind: 'text', messageId: 'assistant', mode: 'delta', text: 'First! ' }); await held; done = true; return { kind: 'complete' }; } });
  const run = cascade.speakAgent(driver, { operationId: 'op', text: 'hello', signal: new AbortController().signal, recordIntent: async () => {}, onObservation() {}, onText() {} }, { generationId: 'speech', select: () => true, admitClause: async () => true });
  await rendered; assert.equal(done, false); assert.equal(received, 4800); assert.equal(acked, 2400);
  release(); await run; assert.equal(tts.sent[0].type, 'Speak'); assert.deepEqual(gaps, []);
});
test('Aura enforces rolling quotas, reserves completion Flush and retires Clear socket', async () => {
  let time = 0; const t = transport(); const pressure = []; let audio = 0;
  const aura = createAuraSink({ transport: t, now: () => time, limits: { ...auraDocumentedLimits, flushesPerMinute: 3, charsPerMinute: 20 }, onAudio: p => { audio += p.length; }, onProcessing() {}, onPressure: r => pressure.push(r) });
  const sink = aura.beginGroup('first');
  const clause = text => ({ messageId: 'm', revision: 0, start: 0, end: text.length, text });
  assert.equal(await sink.submitClause(clause('Hello!')), 'accepted');
  assert.equal(await sink.submitClause(clause('World!')), 'accepted');
  assert.equal(await sink.submitClause(clause('Third!')), 'accepted');
  aura.receive({ type: 'Flushed', sequence_id: 0 }, 1);
  const ending = sink.finish(); aura.receive({ type: 'Flushed', sequence_id: 1 }, 1); await ending;
  assert.equal(t.sent.filter(e => e.type === 'Flush').length, 2);
  time = 60001; const nextSink = aura.beginGroup('next'); assert.equal(await nextSink.submitClause(clause('Again!')), 'accepted');
  await aura.clear(); aura.receive(new Uint8Array(100), 1); assert.equal(audio, 0); assert.equal(t.closed, true);
  assert.equal(await sink.submitClause(clause('Late!')), 'omitted');
  aura.replace(transport()); aura.beginGroup('replacement'); aura.receive(new Uint8Array(100), 1); assert.equal(audio, 0);
  aura.receive(new Uint8Array(100), 2); assert.equal(audio, 100); assert(Array.isArray(pressure));
});
test('Flux eager/interim causes no dispatch; duplicate confirmed boundary converges', async () => {
  const turns = []; const stt = createDeepgramStt({ captureStartSample: 0, confirmedRanges: [], mode: 'flux', epoch: 1, transport: transport(), now: () => 0, onPartial() {}, onTurn: t => turns.push(t), onSpeechStart() {}, onGap() {} });
  await stt.capture(new Uint8Array(5120));
  const event = { type: 'TurnInfo', turn_index: 0, sequence_id: 0, audio_window_start: 0, audio_window_end: 0.16, transcript: 'hello' };
  stt.receive({ ...event, event: 'EagerEndOfTurn' }); assert.equal(turns.length, 0);
  stt.receive({ ...event, sequence_id: 1, event: 'EndOfTurn' }); stt.receive({ ...event, sequence_id: 2, event: 'EndOfTurn' }); assert.equal(turns.length, 1);
});
test('Realtime committed audio admits without ASR; WS truncation maps 48000 Hz renderer to 1500 ms', async () => {
  const t = transport(); const j = store(); const calls = []; const gaps = [];
  const r = createRealtimeConnection({ hostClock: createVoiceHostClock({ now: () => 0, utc: () => 0 }), transport: t, settings, mode: 'relay', epoch: 1, journal: j.journal, fence: 1, clock: { now: () => 0, utc: () => 0 }, maxAudioBytes: 1440000,
    admitInput: async () => 'accepted', onAudio() {}, onCaption() {}, onGap: x => gaps.push(x), onTool: async x => calls.push(x), stopRenderer() {} });
  await r.connection.attach(); const update = t.sent[0]; assert.equal(update.session.audio.input.turn_detection.create_response, false);
  await r.receive({ type: 'input_audio_buffer.committed', item_id: 'input' }); assert.equal(t.sent.filter(e => e.type === 'response.create').length, 1); assert.equal(calls.length, 0);
  await r.receive({ type: 'response.created', response: { id: 'response', metadata: { input_ref: 'input' } } });
  await addPlayback(j.journal);
  await r.connection.clear('stop'); await r.connection.truncate('item', 0, 1500);
  assert.equal(t.sent.find(e => e.type === 'conversation.item.truncate').audio_end_ms, 1500);
  await r.connection.truncate('item', 0, 1500); assert.equal(t.sent.filter(e => e.type === 'conversation.item.truncate').length, 1);
  assert.deepEqual(gaps, []);
});
test('Realtime does not execute cancelled or eligibility-unknown calls', async () => {
  let time = 0; const calls = []; const gaps = []; const j = store();
  const r = createRealtimeConnection({ hostClock: createVoiceHostClock({ now: () => time, utc: () => time }), transport: transport(), settings, mode: 'relay', epoch: 1, journal: j.journal, fence: 1, clock: { now: () => time, utc: () => time }, maxAudioBytes: 1440000,
    admitInput: async () => 'accepted', onAudio() {}, onCaption() {}, onGap: x => gaps.push(x), onTool: async x => calls.push(x), stopRenderer() {} });
  const event = { type: 'response.output_item.done', response_id: 'r', item: { type: 'function_call', call_id: 'c', name: 'run_agent', arguments: '{}' } };
  await r.receive(event); await r.receive({ type: 'response.done', response: { id: 'r', status: 'cancelled', output: [event.item] } }); assert.equal(calls.length, 0);
  await r.receive({ ...event, item: { ...event.item, call_id: 'next' } }); time = 2001; await r.tick(); assert(gaps.includes('tool-eligibility-unknown')); assert.equal(calls.length, 0);
});
test('grant consumption is durable: duplicate new call IDs inspect, changed payload and no-grant reject', async () => {
  let op; let bridge;
  const f = makeRealtimeFixture({ onTool: async call => { op = await bridge.invoke(call); } }); const j = f.store;
  await f.commit('turn'); await f.created('turn');
  let executions = 0;
  bridge = createVoiceToolBridge({ journal: j.journal, fence: 1, authorize: id => id === 'agent', execute: async () => { executions++; return { status: 'completed', effect: 'complete', result: { answer: 'done' } }; }, wait: p => p });
  await bridge.grant({ requestRef: 'grant', turn: 'turn', responseRef: 'response:1:turn', epoch: 1, targets: ['agent'] });
  const args = { requestRef: 'grant', agentId: 'agent', request: 'do work' }; const call = { epoch: 1, responseId: 'r', callId: 'c', name: 'run_agent', status: 'completed', arguments: JSON.stringify(args) };
  await completeTool(f.r, call); assert.equal(op.effect, 'complete'); await bridge.invoke({ ...call, callId: 'another', arguments: JSON.stringify({ ...args, operationRef: op.id }) }); assert.equal(executions, 1);
  await assert.rejects(bridge.invoke({ ...call, arguments: JSON.stringify({ ...args, request: 'changed' }) }));
  await assert.rejects(bridge.invoke({ ...call, arguments: JSON.stringify({ ...args, requestRef: 'invented' }) }));
  assert.equal((await bridge.invoke({ ...call, callId: 'inspect', arguments: JSON.stringify({ ...args, operationRef: op.id }) })).id, op.id);
  assert.equal(executions, 1);
});
test('WebRTC brokerage and sideband use owned call IDs and weaker evidence', async () => {
  assert.equal((await brokerRealtimeSdp('v=0\r\nsynthetic', async () => ({ answer: 'v=0\r\nanswer', callId: 'call-synthetic' }))).callId, 'call-synthetic');
  assert.equal(realtimeSidebandUrl('call-synthetic'), 'wss://api.openai.com/v1/realtime?call_id=call-synthetic');
  assert.throws(() => realtimeSidebandUrl('wrong?api_key=secret'));
  const r = createRealtimeConnection({ hostClock: createVoiceHostClock({ now: () => 0, utc: () => 0 }), transport: transport(), settings, mode: 'sideband', epoch: 1, journal: store().journal, fence: 1, clock: { now: () => 0, utc: () => 0 }, maxAudioBytes: 1440000, admitInput: async () => 'accepted', onAudio() {}, onCaption() {}, onGap() {}, onTool: async () => {}, stopRenderer() {} });
  assert.equal(r.connection.capabilities.playback, 'provider-buffer'); await assert.rejects(r.connection.truncate('item', 0, 1));
  assert.throws(() => realtimeSessionUpdate({ ...settings, model: 'gpt-live' }));
});
