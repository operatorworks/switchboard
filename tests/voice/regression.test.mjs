import { completeTool } from './fixtures/tool.mjs';
import './fixtures/source-loader.mjs';
import './fixtures/offline.mjs';
import assert from 'node:assert/strict';
import { regressionTest } from './fixtures/realtime-regression-register.mjs';
const test = regressionTest(import.meta.url);
import { makeSessionFixture } from './fixtures/session.mjs';
import { voiceRenderer } from './fixtures/renderer.mjs';
const { createVoiceHostClock } = await import('@operatorworks/switchboard/voice');
const api = await import('@operatorworks/switchboard/voice');
const kit = await import('@operatorworks/switchboard/testkit');
const { createRealtimeConnection } = await import('@operatorworks/switchboard/voice/openai-realtime');
const { createAuraSink, auraDocumentedLimits, createDeepgramStt, createDeepgramCascade } = await import('@operatorworks/switchboard/voice/deepgram');
const { createBrowserVoiceClient, connectRealtimeWebRtc } = await import('@operatorworks/switchboard/voice/browser');
const descriptor = { sessionId: 'session', conversationId: 'conversation', principal: 'principal', scope: 'scope', authorityRepo: 'host', ownerInstance: 'owner' };
const settings = { model: 'gpt-realtime-2.1', voice: 'marin', maxOutputTokens: 512 };
const media = { rendererId: 'sink', rendererLease: 1, mediaEpoch: 1, renderRate: 24000 };
const generation = { ...media, id: 'g', issued: 36000, sourceSamples: 36000, providerRate: 24000, offset: 0, status: 'playing', retiredAt: null, uncertain: false, providerItem: 'item', contentIndex: 0 };
const ack = (offset, status = 'playing') => ({ ...media, generation: 'g', offset, status, evidence: 'sample-rendered', clockDomain: 'sink-clock', timestamp: 0 });
function gate() { let release; const promise = new Promise(r => { release = r; }); return { promise, release }; }
function transport(onSend) { return { sent: [], bufferedAmount: 0, async send(data) { const e = typeof data === 'string' ? JSON.parse(data) : data; this.sent.push(e); await onSend?.(e); }, async close() {} }; }
function realtime(extra = {}) {
  let time = 0; const store = kit.createVoiceTestJournal(api.initialVoiceState(descriptor, 1, 0)); const t = transport(); const gaps = []; const toolCalls = [];
  const r = createRealtimeConnection({ hostClock: createVoiceHostClock({ now: () => time, utc: () => time }), transport: t, settings, mode: 'relay', epoch: 1, journal: store.journal, fence: 1,
    clock: { now: () => time, utc: () => time }, maxAudioBytes: 1440000, admitInput: async () => 'accepted', onAudio() {}, onCaption() {}, onGap: s => gaps.push(s), onTool: async c => toolCalls.push(c), stopRenderer() {}, ...extra });
  const commit = id => r.receive({ type: 'input_audio_buffer.committed', item_id: id });
  const created = (ref, id) => r.receive({ type: 'response.created', response: { id, metadata: { input_ref: ref } } });
  const done = (id, status = 'completed', output = []) => r.receive({ type: 'response.done', response: { id, status, output } });
  return { r, store, t, gaps, toolCalls, commit, created, done, advance: n => { time += n; } };
}
test('cancel before response creation settles its original lane and promotes the waiting input', async () => {
  const f = realtime(); await f.commit('a'); await f.r.connection.clear('stop'); await f.commit('b');
  await f.created('a', 'response-a'); const finish = f.r.connection.finishInterrupt('stop'); await f.done('response-a', 'cancelled'); await finish;
  assert.equal(f.t.sent.filter(e => e.type === 'response.create').length, 2);
  assert.equal(f.t.sent.filter(e => e.type === 'response.cancel').length, 1);
  assert.equal((await f.store.journal.read()).operations['response:1:a'].result.status, 'cancelled');
});
test('waiting inputs and early ASR survive reconstruction; overflow waits on durable deletion', async () => {
  const f = realtime(); await f.commit('a'); await f.created('a', 'response-a'); await f.commit('b');
  await f.r.receive({ type: 'conversation.item.input_audio_transcription.completed', item_id: 'b', transcript: 'second input' });
  const saved = await f.store.journal.read(); assert.equal(saved.acceptedTurns.b, 'second input'); assert.equal(saved.providerState.waiting.ref, 'b');
  await f.commit('c'); assert(f.t.sent.some(e => e.type === 'conversation.item.delete' && e.item_id === 'c'));
  await f.done('response-a'); assert.equal(f.t.sent.filter(e => e.type === 'response.create').length, 1);
  await f.r.receive({ type: 'conversation.item.deleted', item_id: 'c' });
  assert.equal(f.t.sent.filter(e => e.type === 'response.create').length, 2);
  const state = await f.store.journal.read(); assert.equal(state.acceptedTurns.c, undefined); assert.equal(state.operations['delete:1:c'].effect, 'complete');
});
test('expired tool arguments never execute even if response.done beats tick', async () => {
  const f = realtime(); await f.commit('a'); await f.created('a', 'response-a');
  const item = { type: 'function_call', call_id: 'call', name: 'run_agent', status: 'completed', arguments: '{}' };
  await f.r.receive({ type: 'response.output_item.done', response_id: 'response-a', item }); f.advance(2001);
  await f.done('response-a', 'completed', [item]); await f.r.tick();
  assert.equal(f.toolCalls.length, 0); assert.equal(f.t.sent.filter(e => e.item?.type === 'function_call_output').length, 1);
});
test('a provider-assigned response ID binds the prior grant, and tool continuation grants no fresh input', async () => {
  let f; let bridge; let executions = 0; let preparations = 0;
  f = realtime({ prepareResponse: async (turn, responseRef, scope) => {
    preparations++; await bridge.grant({ requestRef: 'grant', turn, responseRef, epoch: 1, targets: ['agent'] }, scope);
    await f.r.insertGrantContext('grant', 'Use the granted requestRef grant for agent.', scope);
  }, onTool: async c => { const result = await bridge.invoke(c); await f.r.deliverFunctionOutput(c.callId, result.id, result.result); } });
  bridge = api.createVoiceToolBridge({ journal: f.store.journal, fence: 1, authorize: id => id === 'agent', wait: p => p, execute: async () => { executions++; return { status: 'completed', effect: 'complete', result: { answer: 'done' } }; } });
  await f.commit('a'); const contextIndex = f.t.sent.findIndex(e => e.item?.type === 'message'); const responseIndex = f.t.sent.findIndex(e => e.type === 'response.create'); assert(contextIndex < responseIndex);
  await f.created('a', 'provider-assigned');
  const item = { type: 'function_call', call_id: 'call', name: 'run_agent', status: 'completed', arguments: JSON.stringify({ requestRef: 'grant', agentId: 'agent', request: 'work' }) };
  await f.r.receive({ type: 'response.output_item.done', response_id: 'provider-assigned', item }); await f.done('provider-assigned', 'completed', [item]);
  assert.equal(executions, 1); assert.equal(preparations, 1); assert.deepEqual(Object.keys((await f.store.journal.read()).acceptedTurns), ['a']);
  assert.equal(f.t.sent.filter(e => e.type === 'response.create').length, 1);
  await f.r.receive({ type: 'conversation.item.created', item: { type: 'function_call_output', call_id: 'call' } });
  assert.equal(f.t.sent.filter(e => e.type === 'response.create').length, 2); assert.equal(f.t.sent.at(-1).response.metadata.origin, 'tool-result');
});
test('completion narration leaves accepted input and grant preparation unchanged', async () => {
  let preparations = 0; const f = realtime({ prepareResponse: async () => { preparations++; } });
  await f.store.journal.transact(1, s => { s.connection = 'ready'; s.media = media; return { state: s, events: [], value: null }; });
  assert(await f.r.completeAtQuietBoundary('task', 1, 'Task complete.', true));
  assert.deepEqual((await f.store.journal.read()).acceptedTurns, {}); assert.equal(preparations, 0);
  assert(await f.r.completeAtQuietBoundary('task', 1, 'Task complete.', false) === false); // Response is now active/creating.
});
test('lost settlement notification preserves the committed complete effect and outbox', async () => {
  let result; let bridge;
  const f = realtime({ onTool: async call => { result = await bridge.invoke(call); } }); await f.commit('a'); await f.created('a', 'r');
  let executions = 0; bridge = api.createVoiceToolBridge({ journal: f.store.journal, fence: 1, authorize: () => true, wait: p => p,
    execute: async () => { executions++; f.store.failNext('after-commit'); return { status: 'completed', effect: 'complete', result: { answer: 'complete' } }; } });
  await bridge.grant({ requestRef: 'g', turn: 'a', responseRef: 'response:1:a', epoch: 1, targets: ['agent'] });
  const call = { epoch: 1, responseId: 'r', callId: 'c', name: 'run_agent', status: 'completed', arguments: JSON.stringify({ requestRef: 'g', agentId: 'agent', request: 'work' }) };
  await completeTool(f.r, call); assert.equal(result.status, 'accepted'); assert.equal(result.effect, 'complete');
  await bridge.invoke({ ...call, callId: 'next', arguments: JSON.stringify({ ...JSON.parse(call.arguments), operationRef: result.id }) }); assert.equal(executions, 1); assert((await f.store.journal.read()).operations['completion:task:g:1']);
});
test('public interruption truncates from committed ACK and supports successive issued ranges', async () => {
  const f = makeSessionFixture(api, kit); await f.session.open(); await f.session.attachMedia(media); await f.session.issuePlayback(generation);
  await f.session.played(ack(12000)); await f.session.advancePlayback('g', 24000, 24000); await f.session.played(ack(36000));
  const state = await f.store.journal.read(); await f.session.command({ kind: 'interrupt-speech', operationId: 'stop', fence: 1, version: state.controlVersion });
  assert.deepEqual(f.truncations, [['item', 0, 1500]]);
  const stops = f.stopped(); await assert.rejects(f.session.played({ ...ack(1), generation: 'retired-unknown' })); assert.equal(f.stopped(), stops);
});
test('stale attachment rejection does not disable a valid owner and late loss cannot reopen Finish', async () => {
  const f = makeSessionFixture(api, kit); await f.session.open(); await f.session.attachMedia(media);
  await assert.rejects(f.session.attachMedia(media)); assert(await f.session.capture(new Uint8Array(640), { fence: 1, ...media }));
  await f.session.close(); const version = (await f.store.journal.read()).version; await f.session.transportLost(1); await f.session.tick();
  assert.equal((await f.store.journal.read()).connection, 'closed'); assert.equal((await f.store.journal.read()).version, version);
});
test('failed factory cannot extend the persisted reconnect grace', async () => {
  let fail = false; const f = makeSessionFixture(api, kit, { connect: async () => { if (fail) throw new Error('offline'); } });
  await f.session.open(); await f.session.transportLost(1); fail = true; await assert.rejects(f.session.resume('automatic')); f.advance(30001); fail = false;
  const connections = f.connections(); await assert.rejects(f.session.resume('automatic')); assert.equal(f.connections(), connections);
});
test('capture backlog has immediate pressure and cannot block independent ACK merge', async () => {
  const held = gate(); const entered = gate(); const f = makeSessionFixture(api, kit, { aecQualified: true, capture: async () => { entered.release(); await held.promise; } });
  await f.session.open(); await f.session.attachMedia(media); await f.session.issuePlayback(generation);
  const first = f.session.capture(new Uint8Array(640), { fence: 1, ...media }); await entered.promise;
  const pending = Array.from({ length: 100 }, () => f.session.capture(new Uint8Array(640), { fence: 1, ...media }));
  assert.equal(await pending.at(-1), false); await f.session.played(ack(100)); assert.equal((await f.store.journal.read()).generations.g.offset, 100);
  held.release(); await first; await Promise.all(pending);
});
test('compacted public replay never includes private operation or grant payloads', async () => {
  const f = makeSessionFixture(api, kit); await f.session.open();
  await f.store.journal.transact(1, s => { s.operations.private = { id: 'private', payload: 'synthetic-private-argument', result: { grant: 'synthetic-private-reference' }, status: 'intent', effect: 'unknown', delivery: 'unknown' }; s.materialized = { messages: [{ id: 'public', text: 'visible' }] }; return { state: s, events: [], value: null }; });
  await f.store.compact(); const replay = await f.session.observe(0); assert.equal(JSON.stringify(replay).includes('synthetic-private'), false); assert.equal(replay.snapshot.materialized.messages[0].id, 'public');
});
test('browser generations share a media epoch, reject old audio and retain final retired ACKs', () => {
  const r = voiceRenderer(createBrowserVoiceClient); r.client.attach({ ...media, generation: 'one' });
  assert(r.client.enqueue(new Int16Array(200), 'one')); r.pump(100); r.client.beginGeneration('two');
  assert(r.acks.some(a => a.generation === 'one' && a.status === 'stopped' && a.offset === 100));
  assert.equal(r.client.enqueue(new Int16Array(1), 'one'), false); assert(r.client.enqueue(new Int16Array(200), 'two')); r.client.finish();
  r.pump(200); assert(r.acks.some(a => a.generation === 'two' && a.status === 'drained' && a.offset === 200));
});
test('the last rendered output quantum is still mic-gated', () => {
  let captures = 0; const r = voiceRenderer(createBrowserVoiceClient, { onCapture: () => { captures++; } });
  r.client.attach({ ...media, generation: 'g' }); r.client.enqueue(new Int16Array(128), 'g'); r.client.finish(); r.pump(128, new Float32Array(128)); assert.equal(captures, 0);
  r.pump(128, new Float32Array(128)); assert.equal(captures, 1);
});
test('WebRTC Interrupt preserves explicit microphone mute', async () => {
  const track = { enabled: true }; const peer = { createDataChannel: () => ({ addEventListener() {}, close() {} }), addEventListener() {}, addTrack() {}, createOffer: async () => ({ type: 'offer', sdp: 'v=0' }), setLocalDescription: async () => {}, setRemoteDescription: async () => {}, close() {} };
  const rtc = await connectRealtimeWebRtc({ createPeer: () => peer, microphone: { getAudioTracks: () => [track] }, sink: { srcObject: null, muted: true, pause() {} }, exchange: async () => 'v=0', onEvent() {} });
  rtc.gateMicrophone(true); rtc.interrupt(); assert.equal(track.enabled, false); rtc.close();
});
test('uncertain STT write cannot resend its capture range on the next frame', async () => {
  let sends = 0; const gaps = []; const stt = createDeepgramStt({ captureStartSample: 0, confirmedRanges: [], mode: 'flux', epoch: 1, transport: transport(async () => { sends++; throw new Error('unknown'); }), now: () => 0, onPartial() {}, onTurn() {}, onSpeechStart() {}, onGap: s => gaps.push(s) });
  await assert.rejects(stt.capture(new Uint8Array(2560))); await assert.rejects(stt.capture(new Uint8Array(2560))); assert.equal(sends, 1); assert(gaps.includes('capture-write-unknown'));
});
test('Nova final evidence arriving before Finalize write resolution still settles once', async () => {
  let stt; const turns = []; const gaps = []; let now = 0;
  stt = createDeepgramStt({ captureStartSample: 0, confirmedRanges: [], mode: 'nova-3', epoch: 1, now: () => now, transport: transport(async e => { if (e.type === 'Finalize') stt.receive({ type: 'Results', start: 0, duration: 0.02, is_final: true, from_finalize: true, speech_final: false, channel: { alternatives: [{ transcript: 'hello' }] } }); }), onPartial() {}, onTurn: t => turns.push(t), onSpeechStart() {}, onGap: g => gaps.push(g) });
  await stt.capture(new Uint8Array(640), { fence: 1, ...media }); await stt.finalize(); now = 3000; stt.tick(); assert.equal(turns.length, 1); assert.deepEqual(gaps, []);
});
test('safe prose and fenced code in a single chunk cannot synthesize code', () => {
  const parser = api.createSpeechParser('message', 0, () => {}); const spans = parser.push('Safe prose line\n```js\nprivateCall! value\n```\nMore prose! ');
  assert(spans.length); assert(spans.every(s => !s.text.includes('privateCall') && !s.text.includes('```')));
});
test('Aura coalesces clauses and old bound sinks cannot write into a replacement', async () => {
  let aura; let sequence = 0; const t = transport(async e => { if (e.type === 'Flush') aura.receive({ type: 'Flushed', sequence_id: sequence++ }, 1); });
  aura = createAuraSink({ transport: t, now: () => 0, limits: auraDocumentedLimits, onAudio() {}, onPressure() {}, onProcessing() {} });
  const sink = aura.beginGroup('first'); const clause = { messageId: 'm', revision: 0, start: 0, end: 3, text: 'Hi!' };
  for (let i = 0; i < 25; i++) assert.equal(await sink.submitClause(clause), 'accepted'); assert.equal(await sink.finish(), 'accepted'); assert.equal(t.sent.filter(e => e.type === 'Flush').length, 2);
  await aura.clear(); const replacement = transport(); aura.replace(replacement); aura.beginGroup('second');
  assert.equal(await sink.submitClause(clause), 'omitted'); assert.equal(replacement.sent.length, 0);
});
test('Aura in-flight replacement preserves the pending byte cap', async () => {
  const oldGate = gate(); const newGate = gate(); let pendingNew = 0;
  const aura = createAuraSink({ transport: transport(async e => { if (e.type === 'Speak') await oldGate.promise; }), now: () => 0, limits: { ...auraDocumentedLimits, pendingBytes: 5 }, onAudio() {}, onPressure() {}, onProcessing() {} });
  const old = aura.beginGroup('old'); const clause = { messageId: 'm', revision: 0, start: 0, end: 5, text: 'aaaaa' }; const prior = old.submitClause(clause);
  await aura.clear(); aura.replace(transport(async e => { if (e.type === 'Speak') { pendingNew += 5; await newGate.promise; } })); const current = aura.beginGroup('new');
  oldGate.release(); await prior; const first = current.submitClause(clause); assert.equal(await current.submitClause(clause), 'omitted'); assert.equal(pendingNew, 5); newGate.release(); await first;
});
test('explicit STT confirmation permits capture after an uncertain utterance cap', async () => {
  let time = 0; const turns = []; const stt = createDeepgramStt({ captureStartSample: 0, confirmedRanges: [], mode: 'flux', epoch: 1, transport: transport(), now: () => time, onPartial() {}, onTurn: t => turns.push(t), onSpeechStart() {}, onGap() {} });
  await stt.capture(new Uint8Array(2560));
  const event = { type: 'TurnInfo', turn_index: 0, sequence_id: 0, audio_window_start: 0, audio_window_end: 0.08, transcript: 'prefix' };
  stt.receive({ ...event, event: 'StartOfTurn' }); time = 180001; stt.tick(); await assert.rejects(stt.capture(new Uint8Array(640), { fence: 1, ...media }));
  stt.receive({ ...event, sequence_id: 1, event: 'EndOfTurn' }); assert.equal(turns[0].uncertain, true); stt.resumeCapture(); await stt.capture(new Uint8Array(640), { fence: 1, ...media });
});
test('observed effects make a replaceable agent unsafe to interrupt until settlement', async () => {
  const hold = gate(); const started = gate(); let interrupted = 0;
  const driver = api.createAgentDriver({ capabilities: { incrementalText: 'token', evidence: 'fixture-qualified', effectVisibility: 'observed', speechInterruptSafety: 'qualified-replaceable', restore: false, hostInteractions: true }, interrupt: async () => { interrupted++; },
    execute: async (_input, observe) => { observe({ kind: 'tool', callId: 'call', name: 'effect', phase: 'started' }); started.release(); await hold.promise; return 'done'; } });
  const input = { operationId: 'one', text: 'work', signal: new AbortController().signal, recordIntent: async () => {}, onObservation() {}, onText() {} };
  const first = driver.run(input); await started.promise; await driver.interruptSpeech(); assert.equal(interrupted, 0);
  const waiting = driver.run({ ...input, operationId: 'two' }); await assert.rejects(driver.run({ ...input, operationId: 'three' })); hold.release(); await first; await waiting;
});
test('idle resume is manual activity and repeated closed ticks do not append state', async () => {
  const f = makeSessionFixture(api, kit); await f.session.open(); f.advance(300001); await f.session.tick(); const closed = await f.store.journal.read();
  await f.session.tick(); assert.equal((await f.store.journal.read()).sequence, closed.sequence); await f.session.resume('manual'); await f.session.tick(); assert.equal((await f.store.journal.read()).connection, 'ready');
});
test('failed speech admission spends no synthesis writes and preserves completed native work', async () => {
  const tts = transport(); const gaps = [];
  const cascade = createDeepgramCascade({ captureStartSample: 0, confirmedRanges: [], stt: transport(), tts, replaceTts: async () => transport(), mode: 'flux', epoch: 1, now: () => 0, onAudio() {}, onTurn() {}, onPartial() {}, onSpeechStart() {}, onGap: r => gaps.push(r) });
  const driver = api.createAgentDriver({ capabilities: { incrementalText: 'token', evidence: 'fixture-qualified', effectVisibility: 'opaque', speechInterruptSafety: 'unsafe', restore: false, hostInteractions: false }, execute: async (_input, observe) => { observe({ kind: 'text', messageId: 'message', mode: 'delta', text: 'Prose! ' }); return { kind: 'complete', text: 'Prose!' }; } });
  const result = await cascade.speakAgent(driver, { operationId: 'task', text: 'work', signal: new AbortController().signal, recordIntent: async () => {}, onObservation() {}, onText() {} }, { generationId: 'speech', select: () => true, admitClause: async () => { throw new Error('journal failed'); } });
  assert.equal(result.kind, 'complete'); assert.equal(tts.sent.filter(e => e.type === 'Speak').length, 0); assert(gaps.includes('speech-failed-task-preserved'));
});
test('source revision requires a fresh authorized output rather than auto-restarting old speech', async () => {
  const clauses = []; let clears = 0; const sink = { submitClause: async c => { clauses.push(c); return 'accepted'; }, finish: async () => 'accepted', clear: async () => { clears++; } };
  const output = api.createSpokenOutput({ sink, select: () => true, onOmission() {} });
  output.text({ messageId: 'a', delta: 'First! ', revision: 0, revised: false }); await Promise.resolve();
  output.text({ messageId: 'a', delta: '', revision: 1, revised: true }); output.text({ messageId: 'b', delta: 'Late! ', revision: 0, revised: false }); await output.finish();
  assert.equal(clauses.some(c => c.text === 'Late!'), false); assert(clears >= 1);
  const fresh = api.createSpokenOutput({ sink, select: () => true, onOmission() {} }); fresh.text({ messageId: 'b', delta: 'Authorized! ', revision: 0, revised: false }); await fresh.finish(); assert(clauses.some(c => c.text === 'Authorized!'));
});
test('clock rollback does not extend idle time, and restart refuses a backwards durable clock', async () => {
  let wall = 1000; let mono = 0; const f = makeSessionFixture(api, kit, { clock: { utc: () => wall, now: () => mono } }); await f.session.open();
  wall = 0; mono = 300001; await f.session.tick(); const closed = await f.store.journal.read(); assert.equal(closed.connection, 'closed');
  let calls = 0; const restored = api.createVoiceSession({ descriptor: closed.descriptor, fence: 1, journal: f.store.journal, strategy: { kind: 'cascade', model: 'synthetic', voice: 'synthetic', connect: async () => { calls++; return f.provider; } }, captureRate: 16000, budgets: closed.settings.budgets,
    clock: { now: () => 0, utc: () => 0 }, aecQualified: false, stopRenderer() {}, reconcile: async () => true });
  await assert.rejects(restored.open()); assert.equal(calls, 0);
});
test('a late transcript from an old provider epoch cannot admit a new task', async () => {
  const f = makeSessionFixture(api, kit); await f.session.open(); await f.session.transportLost(1); await f.session.resume('manual');
  await assert.rejects(f.session.acceptTurn({ id: 'late', text: 'old input', source: { kind: 'provider', epoch: 1 } }));
  assert.equal((await f.store.journal.read()).acceptedTurns.late, undefined);
  assert.equal(await f.session.acceptTurn({ id: 'current', text: 'new input', source: { kind: 'provider', epoch: 2 } }), 'accepted');
});
test('a command-store failure blocks new admission until reconciliation without affecting ACK monotonicity', async () => {
  const f = makeSessionFixture(api, kit); await f.session.open(); await f.session.attachMedia(media); const state = await f.store.journal.read(); f.store.failNext('before-commit');
  await assert.rejects(f.session.command({ kind: 'commit-input', operationId: 'input', fence: 1, version: state.controlVersion }));
  assert.equal(f.writes(), 0); assert.equal(await f.session.capture(new Uint8Array(640), { fence: 1, ...media }), false);
  await f.session.resume('manual'); await f.session.attachMedia({ ...media, mediaEpoch: 2, rendererLease: 2 }); assert(await f.session.capture(new Uint8Array(640), { fence: 1, ...media, mediaEpoch: 2, rendererLease: 2 }));
});
test('automatic attempts survive reconstruction and manual Resume can reopen after exhaustion', async () => {
  let fail = false; const f = makeSessionFixture(api, kit, { connect: async () => { if (fail) throw new Error('offline'); } });
  await f.session.open(); await f.session.transportLost(1); fail = true;
  for (let i = 0; i < 8; i++) { assert.equal(typeof await f.session.nextRetry(), 'number'); await assert.rejects(f.session.resume('automatic')); }
  assert.equal(await f.session.nextRetry(), null); const saved = await f.store.journal.read(); assert.equal(saved.reconnectAttempts, 8);
  fail = false; await f.session.resume('manual'); assert.equal((await f.store.journal.read()).connection, 'ready'); assert.equal(await f.session.nextRetry(), null);
});
