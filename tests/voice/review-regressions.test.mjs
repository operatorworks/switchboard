import { addPlayback } from './fixtures/tool.mjs';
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
const rt = await import('@operatorworks/switchboard/voice/openai-realtime');
const dg = await import('@operatorworks/switchboard/voice/deepgram');
const browser = await import('@operatorworks/switchboard/voice/browser');
const agui = await import('@operatorworks/switchboard/agui');
const media = { rendererId: 'sink', rendererLease: 1, mediaEpoch: 1, renderRate: 24000 };
const source = { fence: 1, ...media };
const generation = { ...media, id: 'g', issued: 24000, sourceSamples: 24000, providerRate: 24000, offset: 0, status: 'playing', retiredAt: null, uncertain: false, providerItem: 'item', contentIndex: 0 };
const ack = (offset, status = 'playing') => ({ ...media, generation: 'g', offset, status, evidence: 'sample-rendered', clockDomain: 'sink-clock', timestamp: 0 });
function gate() { let release; const promise = new Promise(r => { release = r; }); return { promise, release }; }
const turn = { operationId: 'task', text: 'work', signal: new AbortController().signal, recordIntent: async () => {}, onObservation() {}, onText() {} };
const capabilities = { incrementalText: 'token', evidence: 'fixture-qualified', effectVisibility: 'opaque', speechInterruptSafety: 'unsafe', restore: false, hostInteractions: false };
function realtime(extra = {}) {
  const f = makeSessionFixture(api, kit); let time = 1000; const sent = []; const gaps = [];
  const transport = { bufferedAmount: 0, send: async raw => { sent.push(JSON.parse(raw)); }, close: async () => {} };
  const r = rt.createRealtimeConnection({ hostClock: createVoiceHostClock({ now: () => time, utc: () => time }), transport, settings: { model: 'gpt-realtime-2.1', voice: 'marin', maxOutputTokens: 512 }, mode: 'relay', epoch: 1,
    journal: f.store.journal, fence: 1, clock: { now: () => time, utc: () => time }, maxAudioBytes: 1440000, admitInput: async () => 'accepted', onAudio() {}, onCaption() {}, onGap: g => gaps.push(g), onTool: async () => {}, stopRenderer() {}, ...extra });
  return { ...f, r, transport, sent, gaps, advance: ms => { time += ms; }, commit: item_id => r.receive({ type: 'input_audio_buffer.committed', item_id }) };
}
test('control versions ignore playback churn and operation IDs cannot impersonate bridge namespaces', async () => {
  const f = makeSessionFixture(api, kit); await f.session.open(); await f.session.attachMedia(media);
  const version = (await f.store.journal.read()).controlVersion;
  await f.session.issuePlayback(generation); await f.session.played(ack(0)); await f.session.advancePlayback('g', 100, 100);
  const result = await f.session.command({ kind: 'mute', muted: false, operationId: 'grant:forged', fence: 1, version });
  const s = await f.store.journal.read(); assert.equal(result.status, 'accepted'); assert.equal(s.listening, false); assert.equal(s.operations['grant:forged'], undefined);
});
test('ACK duplicates emit no journal rows and a late complete drain resolves missing-tail uncertainty', async () => {
  const f = makeSessionFixture(api, kit); await f.session.open(); await f.session.attachMedia(media); await f.session.issuePlayback(generation);
  await f.session.played(ack(100)); const before = (await f.store.journal.read()).sequence; await f.session.played(ack(100)); assert.equal((await f.store.journal.read()).sequence, before);
  await f.session.transportLost(1); const g = await f.session.played(ack(24000, 'drained')); assert.equal(g.uncertain, false);
});
test('unknown interrupt intent keeps scheduled audio fenced until reconciliation', async () => {
  const f = makeSessionFixture(api, kit); await f.session.open(); await f.session.attachMedia(media); await f.session.issuePlayback(generation);
  const version = (await f.store.journal.read()).controlVersion; f.store.failNext('after-commit');
  await assert.rejects(f.session.command({ kind: 'interrupt-speech', operationId: 'stop', fence: 1, version }));
  assert.equal((await f.store.journal.read()).generations.g.retiredAt, null); assert.equal(await f.session.capture(new Uint8Array(640), source), false);
});
test('lease handover fences actual effect entry without holding ACKs behind a pending write', async () => {
  const f = makeSessionFixture(api, kit); const hold = gate(); const entered = gate(); let writes = 0;
  const work = f.store.journal.withFence(1, () => { writes++; entered.release(); return hold.promise; }); await entered.promise;
  assert.equal(await f.store.acquire(), 2); await assert.rejects(f.store.journal.withFence(1, () => { writes++; })); hold.release(); await work; assert.equal(writes, 1);
});
test('capture rejects zero, old attachments, echo queued during playback and excess 16k duration', async () => {
  const hold = gate(); const entered = gate(); const f = makeSessionFixture(api, kit, { capture: async () => { entered.release(); await hold.promise; } });
  await f.session.open(); await f.session.attachMedia(media);
  assert.equal(await f.session.capture(new Uint8Array(0), source), false);
  assert.equal(await f.session.capture(new Uint8Array(22400), source), false);
  const first = f.session.capture(new Uint8Array(640), source); await entered.promise; await f.session.issuePlayback(generation);
  const echo = f.session.capture(new Uint8Array(640), source); await f.session.played(ack(24000, 'drained')); hold.release(); await first; assert.equal(await echo, false);
  await f.session.attachMedia({ ...media, rendererLease: 2, mediaEpoch: 2 }); assert.equal(await f.session.capture(new Uint8Array(640), source), false);
});
test('provider close failures preserve durable reconnect state and stale provider events stay fenced', async () => {
  const f = makeSessionFixture(api, kit); await f.session.open(); await f.session.attachMedia(media); f.provider.close = async () => { throw new Error('synthetic close'); };
  await f.session.transportLost(1); assert.equal((await f.store.journal.read()).providerEpoch, 2);
  await f.session.resume('manual'); await assert.rejects(f.session.acceptTurn({ id: 'old', text: 'stale', source: { kind: 'provider', epoch: 1 } }));
});
test('voice text overflow preserves native observations and completion with an explicit speech gap', async () => {
  const facts = []; const gaps = []; const text = [];
  const driver = api.createAgentDriver({ capabilities, maxTextBytes: 4, execute: async (_i, observe) => { for (const value of ['ok', 'overflow', 'late']) observe({ kind: 'text', messageId: 'm', mode: 'delta', text: value }); return 'complete'; } });
  assert.equal(await driver.run({ ...turn, onObservation: e => facts.push(e), onSpeechGap: g => gaps.push(g), onText: e => text.push(e) }), 'complete');
  assert.equal(facts.length, 3); assert.equal(text.length, 1); assert.deepEqual(gaps, ['agent-text-limit']);
});
test('speech parser omits tilde code and multiline JSON interiors', () => {
  const parser = api.createSpeechParser('m', 0, () => {});
  const result = [...parser.push('~~~js\nDanger! This is code.\n~~~\n{\n"secret": "Do not say this!"\n}\nSafe prose! '), ...parser.finish()];
  assert.equal(result.map(c => c.text).join(' '), 'Safe prose!');
});
test('failed Aura replacement preserves native task execution', async () => {
  const transport = { bufferedAmount: 0, send: async () => {}, close: async () => {} }; const gaps = []; let runs = 0;
  const cascade = dg.createDeepgramCascade({ captureStartSample: 0, confirmedRanges: [], stt: transport, tts: transport, replaceTts: async () => { throw new Error('offline'); }, mode: 'flux', epoch: 1, now: () => 0, onAudio() {}, onPartial() {}, onTurn() {}, onSpeechStart() {}, onGap: g => gaps.push(g) });
  await cascade.connection.clear('stop'); const driver = api.createAgentDriver({ capabilities, execute: async () => { runs++; return 'complete'; } });
  assert.equal(await cascade.speakAgent(driver, turn, { generationId: 'g', select: () => true, admitClause: async () => true }), 'complete'); assert.equal(runs, 1); assert(gaps.includes('speech-setup-failed-task-preserved'));
});
test('Nova cap sends the partial cadence tail before Finalize and confirms an uncertain candidate', async () => {
  let time = 0; const sent = []; const turns = []; const stt = dg.createDeepgramStt({ captureStartSample: 0, confirmedRanges: [], mode: 'nova-3', epoch: 1, now: () => time, transport: { bufferedAmount: 0, send: async e => { sent.push(e); }, close: async () => {} }, onPartial() {}, onTurn: t => turns.push(t), onSpeechStart() {}, onGap() {} });
  await stt.capture(new Uint8Array(100)); stt.receive({ type: 'SpeechStarted' }); time = 180001; stt.tick(); await new Promise(setImmediate);
  assert(sent[0] instanceof Uint8Array); assert.equal(JSON.parse(sent[1]).type, 'Finalize');
  stt.receive({ type: 'Results', start: 0, duration: 50 / 16000, is_final: true, from_finalize: true, channel: { alternatives: [{ transcript: 'capped' }] } });
  assert.equal(turns.length, 1); assert.equal(turns[0].uncertain, true); stt.resumeCapture();
});
test('unacknowledged response creation expires into reconcilable unknown without replaying its write', async () => {
  const f = realtime(); await f.commit('a'); f.advance(2001); await f.r.tick(); assert.equal((await f.store.journal.read()).providerState.reconciliation.kind, 'required');
  await f.r.reconcileResponse({ ref: 'a', outcome: 'not-created' }); await f.commit('b'); assert.equal(f.sent.filter(e => e.type === 'response.create').length, 2);
});
test('admission faults reject provider input behind deletion barrier; rejected ASR never becomes public', async () => {
  const f = realtime({ admitInput: async () => { throw new Error('policy unavailable'); } }); await f.commit('a');
  assert(f.sent.some(e => e.type === 'conversation.item.delete')); await f.r.receive({ type: 'conversation.item.input_audio_transcription.completed', item_id: 'a', transcript: 'rejected text' });
  const replay = await f.store.journal.replay(0, 256); assert.equal(JSON.stringify(replay).includes('rejected text'), false);
});
test('ASR arriving before commit is retained only when its input is accepted', async () => {
  const f = realtime(); await f.r.receive({ type: 'conversation.item.input_audio_transcription.completed', item_id: 'a', transcript: 'early accepted' }); await f.commit('a'); assert.equal((await f.store.journal.read()).acceptedTurns.a, 'early accepted');
});
test('explicit Realtime epoch replacement preserves pending tasks and waiting input, revokes unused grants', async () => {
  const f = realtime(); await f.commit('a'); await f.r.receive({ type: 'response.created', response: { id: 'r', metadata: { input_ref: 'a' } } }); await f.commit('b');
  await f.store.journal.transact(1, s => { s.providerEpoch = 2; return { state: s, events: [], value: null }; });
  await rt.replaceRealtimeEpoch(f.store.journal, 1, { epoch: 2, oldConversationRetired: true }); const s = await f.store.journal.read();
  assert.equal(s.providerState.epoch, 2); assert.equal(s.providerState.waiting.ref, 'b'); assert.equal(s.operations['response:1:a'].status, 'outcome-unknown'); assert(s.operations['response:2:b']);
});
test('renderer acknowledges short open bursts and rejects old capture across reattachment', () => {
  let captures = 0; const f = voiceRenderer(browser.createBrowserVoiceClient, { onCapture: () => { captures++; } });
  f.client.attach({ ...media, generation: 'g' }); assert(f.client.enqueue(new Int16Array(480), 'g')); f.pump(480); assert.equal(f.acks.at(-1).offset, 480);
  f.pump(128, new Float32Array(128)); assert.equal(captures, 1); f.client.finish(); assert.equal(f.client.enqueue(new Int16Array(1), 'g'), false); f.client.disconnect(); f.pump(128, new Float32Array(128)); assert.equal(captures, 1);
});
test('retired client PCM reservations persist while the worklet port is stalled', () => {
  const port = { postMessage() {}, addEventListener() {}, removeEventListener() {}, start() {} };
  const client = browser.createBrowserVoiceClient({ port, deviceRate: 24000, inputRate: 16000, aecQualified: false, now: () => 0, onCapture() {}, onAck() {}, onGap() {} });
  client.attach({ ...media, generation: 'a' }); assert(client.enqueue(new Int16Array(48000), 'a')); client.beginGeneration('b'); assert.equal(client.enqueue(new Int16Array(1), 'b'), false);
});
test('voice source emits one terminal and full conversation envelopes retain the snapshot budget', async () => {
  const p = agui.createVoiceProjection({ threadId: 't', runId: 'r', sourceKey: 'voice', bounds: { maxEntities: 10, maxPayloadBytes: 100000, maxJsonDepth: 32, maxJsonNodes: 1000 } }).value;
  p.accept({ kind: 'run-started' }); p.accept({ kind: 'run-finished', outcome: 'success' }); assert.equal(p.accept({ kind: 'run-failed', failure: 'transport-failure' }).kind, 'error');
  const snapshot = await agui.voiceConversationSnapshot([{ id: 'm', role: 'user', content: 'x'.repeat(150000) }]); assert(agui.voiceEnvelope(1, 'voice', 'r', snapshot));
});
test('native pending task stays pending without completion outbox until explicit settlement', async () => {
  let op; let bridge;
  const f = realtime({ onTool: async call => { op = await bridge.invoke(call); } }); await f.commit('a'); await f.r.receive({ type: 'response.created', response: { id: 'r', metadata: { input_ref: 'a' } } });
  bridge = api.createVoiceToolBridge({ journal: f.store.journal, fence: 1, authorize: () => true, execute: async () => ({ status: 'pending', effect: 'unknown', result: { nativeRef: 'native-task' } }), wait: p => p });
  await bridge.grant({ requestRef: 'grant', turn: 'a', responseRef: 'response:1:a', epoch: 1, targets: ['agent'] });
  const args = { requestRef: 'grant', agentId: 'agent', request: 'work' }; const call = { epoch: 1, responseId: 'r', callId: 'c', name: 'run_agent', status: 'completed', arguments: JSON.stringify(args) };
  await completeTool(f.r, call); assert.equal((await f.store.journal.read()).backendWorking, true); assert.equal(op.result.status, 'pending'); assert.equal(op.effect, 'unknown'); assert.equal((await f.store.journal.read()).operations['completion:task:grant:1'], undefined);
  await bridge.invoke({ ...call, callId: 'inspect', arguments: JSON.stringify({ ...args, operationRef: op.id }) });
  await assert.rejects(bridge.invoke({ ...call, callId: 'inspect', arguments: JSON.stringify(args) }));
  await bridge.settleTask(op.id, { status: 'completed', effect: 'complete', result: { answer: 'done' } }); assert((await f.store.journal.read()).operations['completion:task:grant:1']); assert.equal((await f.store.journal.read()).backendWorking, false);
});
test('ambiguous function-output send never produces a second no-execution result', async () => {
  let f; let bridge; const outputs = [];
  f = realtime({ onTool: async call => { const op = await bridge.invoke(call); await f.r.deliverFunctionOutput(call.callId, op.id, op.result); } });
  f.transport.send = async raw => { const e = JSON.parse(raw); f.sent.push(e); if (e.item?.type === 'function_call_output') { outputs.push(e.item); throw new Error('lost wire notification'); } };
  bridge = api.createVoiceToolBridge({ journal: f.store.journal, fence: 1, authorize: () => true, execute: async () => ({ status: 'completed', effect: 'complete', result: { answer: 'done' } }), wait: p => p });
  await f.commit('a'); await bridge.grant({ requestRef: 'grant', turn: 'a', responseRef: 'response:1:a', epoch: 1, targets: ['agent'] }); await f.r.receive({ type: 'response.created', response: { id: 'r', metadata: { input_ref: 'a' } } });
  const item = { type: 'function_call', call_id: 'call', name: 'run_agent', status: 'completed', arguments: JSON.stringify({ requestRef: 'grant', agentId: 'agent', request: 'work' }) };
  await f.r.receive({ type: 'response.output_item.done', response_id: 'r', item }); await f.r.receive({ type: 'response.done', response: { id: 'r', status: 'completed', output: [item] } });
  assert.equal(outputs.length, 1); assert.equal((await f.store.journal.read()).operations['task:grant'].effect, 'complete'); assert(f.gaps.includes('tool-delivery-unknown'));
});
test('response promotion waits for interruption truncation evidence', async () => {
  const f = realtime(); await f.commit('a'); await f.r.receive({ type: 'response.created', response: { id: 'r', metadata: { input_ref: 'a' } } }); await f.commit('b');
  await addPlayback(f.store.journal);
  await f.r.connection.clear('stop'); await f.r.receive({ type: 'response.done', response: { id: 'r', status: 'cancelled' } });
  assert.equal(f.sent.filter(e => e.type === 'response.create').length, 1); await f.r.connection.truncate('item', 0, 100);
  await assert.rejects(f.r.connection.finishInterrupt('stop')); await f.r.receive({ type: 'conversation.item.truncated', item_id: 'item', content_index: 0, audio_end_ms: 100 }); await f.r.connection.finishInterrupt('stop');
  assert.equal(f.sent.filter(e => e.type === 'response.create').length, 2);
});
test('stalled provider write cannot retain unbounded incoming events', async () => {
  const f = realtime(); const hold = gate(); const entered = gate(); f.transport.send = async () => { entered.release(); await hold.promise; };
  const first = f.commit('a'); await entered.promise;
  const pending = Array.from({ length: 300 }, () => f.r.receive({ type: 'input_audio_buffer.speech_stopped' }).catch(() => 'overflow'));
  hold.release(); await first; const results = await Promise.all(pending); assert(results.includes('overflow')); assert(f.gaps.includes('provider-event-overflow-replace-epoch'));
});
test('Aura final Flush write deadline fences transport without waiting for a held Clear', async () => {
  const timers = new Set(); const hold = gate(); let flushes = 0; let closed = 0;
  const aura = dg.createAuraSink({ transport: { bufferedAmount: 0, send: async raw => { const e = JSON.parse(raw); if (e.type === 'Flush' && ++flushes === 2) await hold.promise; }, close: async () => { closed++; } }, now: () => 0, limits: dg.auraDocumentedLimits,
    schedule: (_ms, callback) => { timers.add(callback); return () => timers.delete(callback); }, onAudio() {}, onPressure() {}, onProcessing() {} });
  const sink = aura.beginGroup('g'); await sink.submitClause({ messageId: 'm', revision: 0, start: 0, end: 1, text: 'First!' }); await sink.submitClause({ messageId: 'm', revision: 0, start: 1, end: 2, text: 'Second!' });
  const finish = sink.finish(); await new Promise(setImmediate); for (const callback of [...timers]) callback(); assert.equal(await finish, 'omitted'); assert.equal(aura.active, false); assert.equal(closed, 1); hold.release();
});
test('a held speech submit cannot publish a clause after interruption', async () => {
  const hold = gate(); const entered = gate(); let active = false; const clauses = [];
  const speech = api.createSpokenOutput({ sink: { submitClause: async () => { entered.release(); await hold.promise; active = true; return 'accepted'; }, finish: async () => 'accepted', clear: async () => { active = false; } }, select: () => true, onClause: c => clauses.push(c), onOmission() {} });
  speech.text({ messageId: 'm', delta: 'Speak! ', revision: 0, revised: false }); await entered.promise; const stopped = speech.interrupt(); hold.release(); await stopped; assert.equal(clauses.length, 0); assert.equal(active, false);
});
test('browser rejects measured renderer-rate mismatch and old worklet capture blocks', () => {
  let receive; let captures = 0; const gaps = [];
  const client = browser.createBrowserVoiceClient({ port: { postMessage() {}, addEventListener: (_kind, listener) => { receive = listener; }, removeEventListener() {}, start() {} }, deviceRate: 24000, inputRate: 16000, aecQualified: false, now: () => 0, onAck() {}, onCapture: () => { captures++; }, onGap: g => gaps.push(g) });
  client.attach({ ...media, generation: 'g' }); client.disconnect(); receive({ data: { kind: 'capture', mediaEpoch: 1, samples: new Float32Array(128) } });
  client.attach({ ...media, rendererLease: 2, mediaEpoch: 2, generation: 'next' }); receive({ data: { kind: 'capture', mediaEpoch: 1, samples: new Float32Array(128) } }); assert.equal(captures, 0);
  receive({ data: { kind: 'attached', mediaEpoch: 2, renderRate: 48000 } }); assert.equal(client.enqueue(new Int16Array(128), 'next'), false); assert(gaps.includes('worklet-rate-mismatch'));
});
test('a lease acquired after intent commit prevents the former owner entering provider effect', async () => {
  const f = makeSessionFixture(api, kit); await f.session.open(); const version = (await f.store.journal.read()).controlVersion;
  const transact = f.store.journal.transact; let handover = true;
  f.store.journal.transact = async (...args) => { const result = await transact(...args); if (handover) { handover = false; await f.store.acquire(); } return result; };
  await assert.rejects(f.session.command({ kind: 'commit-input', operationId: 'lost-owner', fence: 1, version })); assert.equal(f.writes(), 0);
});
test('interrupt cutoff includes an ACK committed while clear is pending', async () => {
  const f = makeSessionFixture(api, kit); await f.session.open(); await f.session.attachMedia(media); await f.session.issuePlayback(generation);
  const hold = gate(); const entered = gate(); f.provider.clear = async () => { entered.release(); await hold.promise; };
  const version = (await f.store.journal.read()).controlVersion; const interrupted = f.session.command({ kind: 'interrupt-speech', operationId: 'stop', fence: 1, version });
  await entered.promise; await f.session.played(ack(12000)); hold.release(); await interrupted; assert.equal(f.truncations[0][2], 500); assert.equal((await f.store.journal.read()).listening, true);
});
test('Nova finalize timeout surfaces one uncertain confirmed prefix without late duplication', async () => {
  let time = 0; const turns = []; const stt = dg.createDeepgramStt({ captureStartSample: 0, confirmedRanges: [], mode: 'nova-3', epoch: 1, now: () => time, transport: { bufferedAmount: 0, send: async () => {}, close: async () => {} }, onPartial() {}, onTurn: t => turns.push(t), onSpeechStart() {}, onGap() {} });
  await stt.capture(new Uint8Array(16000)); const event = { type: 'Results', start: 0, duration: 0.5, is_final: true, speech_final: false, channel: { alternatives: [{ transcript: 'confirmed prefix' }] } };
  stt.receive(event); await stt.finalize(); time = 2001; stt.tick(); stt.receive({ ...event, from_finalize: true }); assert.equal(turns.length, 1); assert.equal(turns[0].text, 'confirmed prefix'); assert.equal(turns[0].uncertain, true);
});
test('Flux overlaps are rejected by capture windows within and across provider epochs', async () => {
  const turns = []; const gaps = []; const options = { mode: 'flux', captureStartSample: 0, confirmedRanges: [], epoch: 1, now: () => 0, transport: { bufferedAmount: 0, send: async () => {}, close: async () => {} }, onPartial() {}, onTurn: t => turns.push(t), onSpeechStart() {}, onGap: g => gaps.push(g) };
  const stt = dg.createDeepgramStt(options); for (let i = 0; i < 10; i++) await stt.capture(new Uint8Array(3200));
  const event = { type: 'TurnInfo', event: 'EndOfTurn', turn_index: 0, sequence_id: 0, audio_window_start: 0, audio_window_end: 0.5, transcript: 'first' }; stt.receive(event);
  stt.receive({ ...event, turn_index: 1, sequence_id: 1, audio_window_start: 0.25, audio_window_end: 0.8, transcript: 'overlap' });
  const next = dg.createDeepgramStt({ ...options, epoch: 2, confirmedRanges: stt.confirmedRanges() }); await next.capture(new Uint8Array(16000)); next.receive(event); assert.equal(turns.length, 1); assert.equal(gaps.filter(g => g === 'capture-window-overlap').length, 2);
});
test('lost response-create notification reconciles from the observed matching response and restores audio', async () => {
  let audio = 0; const f = realtime({ onAudio: () => { audio++; } }); const send = f.transport.send;
  f.transport.send = async raw => { await send(raw); if (JSON.parse(raw).type === 'response.create') throw new Error('lost notification'); };
  await assert.rejects(f.commit('a')); await f.r.receive({ type: 'response.created', response: { id: 'r', metadata: { input_ref: 'a' } } });
  await f.r.receive({ type: 'response.output_audio.delta', response_id: 'r', item_id: 'item', content_index: 0, delta: 'AAA=' }); assert.equal(audio, 1); assert.equal(f.sent.filter(e => e.type === 'response.cancel').length, 0);
});
test('tool eligibility survives restart as unknown without dispatch or lost provider call', async () => {
  let executions = 0; const f = realtime(); await f.commit('a'); await f.r.receive({ type: 'response.created', response: { id: 'r', metadata: { input_ref: 'a' } } });
  const item = { type: 'function_call', call_id: 'c', name: 'run_agent', status: 'completed', arguments: '{}' }; await f.r.receive({ type: 'response.output_item.done', response_id: 'r', item });
  const recovered = realtime({ journal: f.store.journal, onTool: async () => { executions++; } }); await recovered.r.receive({ type: 'response.done', response: { id: 'r', status: 'completed', output: [item] } });
  assert.equal(executions, 0); assert.equal(recovered.sent.filter(e => e.item?.type === 'function_call_output').length, 1); assert.equal((await f.store.journal.read()).operations['eligibility:1:c'].effect, 'complete');
});
