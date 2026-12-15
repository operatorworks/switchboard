import { completeTool } from './fixtures/tool.mjs';
import './fixtures/source-loader.mjs';
import './fixtures/offline.mjs';
import assert from 'node:assert/strict';
import { regressionTest } from './fixtures/realtime-regression-register.mjs';
const test = regressionTest(import.meta.url);
const api = await import('@operatorworks/switchboard/voice');
const kit = await import('@operatorworks/switchboard/testkit');
const { createDeepgramStt, createAuraSink, auraDocumentedLimits } = await import('@operatorworks/switchboard/voice/deepgram');
const { createRealtimeRemoteSink } = await import('@operatorworks/switchboard/voice/browser');
const { createVoiceProjection } = await import('@operatorworks/switchboard/agui');
import { makeSessionFixture } from './fixtures/session.mjs';
const { makeRealtimeFixture } = await import('./fixtures/realtime.mjs');
const media = { rendererId: 'sink', rendererLease: 1, mediaEpoch: 1, renderRate: 24000 };
const generation = { ...media, id: 'g', issued: 24000, sourceSamples: 24000, providerRate: 24000, offset: 0, status: 'playing', retiredAt: null, uncertain: false, providerItem: 'item', contentIndex: 0 };
const ack = (offset, status = 'playing') => ({ ...media, generation: 'g', offset, status, evidence: 'sample-rendered', clockDomain: 'clock', timestamp: 0 });
function gate() { let release; const promise = new Promise(r => { release = r; }); return { promise, release }; }
const args = { requestRef: 'grant', agentId: 'agent', request: 'work' };
const call = { epoch: 1, responseId: 'r', callId: 'call', name: 'run_agent', status: 'completed', arguments: JSON.stringify(args) };
async function grant(f, bridge) { await f.commit('a'); await bridge.grant({ requestRef: 'grant', turn: 'a', responseRef: 'response:1:a', epoch: 1, targets: ['agent'] }); await f.created('a'); }
function bridgeFor(f, execute) { return api.createVoiceToolBridge({ journal: f.store.journal, fence: 1, authorize: () => true, wait: p => p, execute }); }
test('repeated failed automatic factories preserve original grace, attempts and epoch', async () => {
  let fail = false; const f = makeSessionFixture(api, kit, { connect: async () => { if (fail) throw new Error('offline'); } }); await f.session.open(); await f.session.transportLost(1); fail = true;
  const deadline = (await f.store.journal.read()).reconnectExpiresAt; f.advance(1000); await assert.rejects(f.session.resume('automatic')); f.advance(9000); await assert.rejects(f.session.resume('automatic'));
  const s = await f.store.journal.read(); assert.equal(s.reconnectExpiresAt, deadline); assert.equal(s.providerEpoch, 2); assert.equal(s.reconnectAttempts, 2);
  f.advance(21000); const count = f.connections(); await assert.rejects(f.session.resume('automatic')); assert.equal(f.connections(), count);
});
test('local stopped ACK before host interrupt still truncates its unheard provider tail', async () => {
  const f = makeSessionFixture(api, kit); await f.session.open(); await f.session.attachMedia(media); await f.session.issuePlayback(generation); await f.session.played(ack(12000, 'stopped'));
  const version = (await f.store.journal.read()).controlVersion; await f.session.command({ kind: 'interrupt-speech', operationId: 'stop', fence: 1, version }); assert.equal(f.truncations[0][2], 500);
});
test('newly issued output closes the same listening gate used by capture', async () => {
  const f = makeSessionFixture(api, kit); await f.session.open(); await f.session.attachMedia(media); await f.session.issuePlayback(generation); await f.session.played(ack(24000)); assert.equal((await f.store.journal.read()).listening, true);
  await f.session.advancePlayback('g', 100, 100); assert.equal((await f.store.journal.read()).listening, false); assert.equal(await f.session.capture(new Uint8Array(640), { fence: 1, ...media }), false);
});
test('loss transition closes its detached provider even when the journal rejects', async () => {
  const f = makeSessionFixture(api, kit); await f.session.open(); let closed = 0; f.provider.close = async () => { closed++; }; f.store.failNext('before-commit'); await assert.rejects(f.session.transportLost(1)); assert.equal(closed, 1);
});
test('lost known-failure settlement notification preserves rejected no-effect receipt', async () => {
  let result; let bridge;
  const f = makeRealtimeFixture({ onTool: async call => { result = await bridge.invoke(call); } }); bridge = bridgeFor(f, async () => { f.store.failNext('after-commit'); return { status: 'failed', effect: 'none', result: { reason: 'declined' } }; }); await grant(f, bridge);
  await completeTool(f.r, call); assert.equal(result.status, 'rejected'); assert.equal(result.effect, 'none'); assert.equal((await f.store.journal.read()).backendWorking, false);
  await assert.rejects(bridge.settleTask(result.id, { status: 'completed', effect: 'complete', result: 'changed' }));
});
test('grant turn and durable response reference must identify the same input', async () => {
  const f = makeRealtimeFixture(); await f.commit('a'); await f.commit('b'); const bridge = bridgeFor(f, async () => ({ status: 'completed', effect: 'complete', result: null }));
  await assert.rejects(bridge.grant({ requestRef: 'grant', turn: 'a', responseRef: 'response:1:b', epoch: 1, targets: ['agent'] }));
});
test('synchronous observation callback cannot interrupt after an observed effect', async () => {
  let interrupted = 0; let driver;
  driver = api.createAgentDriver({ capabilities: { incrementalText: 'token', evidence: 'fixture-qualified', effectVisibility: 'observed', speechInterruptSafety: 'qualified-replaceable', restore: false, hostInteractions: false }, interrupt: async () => { interrupted++; }, execute: async (_input, observe) => { observe({ kind: 'tool', callId: 'tool', name: 'effect', phase: 'started' }); return 'complete'; } });
  await driver.run({ operationId: 'task', text: 'work', signal: new AbortController().signal, recordIntent: async () => {}, onText() {}, onObservation: () => { void driver.interruptSpeech(); } }); assert.equal(interrupted, 0);
});
test('Markdown fences require matching marker and opening run length', () => {
  const parser = api.createSpeechParser('m', 0, () => {}); const clauses = [...parser.push('````js\n```\nDo not speak this!\n~~~\n````\nSafe! '), ...parser.finish()]; assert.deepEqual(clauses.map(c => c.text), ['Safe!']);
});
test('late response ID and audio overflow share a bounded cancellation transition', async () => {
  const f = makeRealtimeFixture(); await f.commit('a'); await f.r.connection.clear('stop'); await f.created('a'); f.advance(2001); await f.r.tick(); assert.equal((await f.store.journal.read()).providerState.reconciliation.kind, 'required');
  const other = makeRealtimeFixture({ maxAudioBytes: 2 }); await other.commit('a'); await other.created('a'); await other.r.receive({ type: 'response.output_audio.delta', response_id: 'r', item_id: 'item', content_index: 0, delta: 'AAAAAA==' }); other.advance(2001); await other.r.tick(); assert.equal((await other.store.journal.read()).providerState.reconciliation.kind, 'required');
});
test('function-output acknowledgement enables exactly one continuation after an ambiguous write', async () => {
  const f = makeRealtimeFixture(); await f.commit('a'); await f.created('a'); await f.done(); const send = f.transport.send;
  f.transport.send = async raw => { await send(raw); if (JSON.parse(raw).item?.type === 'function_call_output') throw new Error('lost notification'); };
  await assert.rejects(f.r.deliverFunctionOutput('call', 'task', { status: 'completed' })); await f.r.deliverFunctionOutput('call', 'task', { status: 'completed' }); await f.r.tick(); assert.equal(f.sent.filter(e => e.type === 'response.create').length, 1);
  await f.r.receive({ type: 'conversation.item.created', item: { type: 'function_call_output', call_id: 'call' } }); assert.equal(f.sent.filter(e => e.type === 'response.create').length, 2); assert.equal(f.sent.filter(e => e.item?.type === 'function_call_output').length, 1);
});
test('timed-out delayed callback loses the atomic call claim and cannot dispatch later', async () => {
  const callbacks = new Set(); const entered = gate(); const held = gate(); const noExecution = gate(); const outputHeld = gate(); let f; let bridge; let executed = 0;
  f = makeRealtimeFixture({ schedule: (_ms, cb) => { callbacks.add(cb); return () => callbacks.delete(cb); }, onTool: async c => { entered.release(); await held.promise; await bridge.invoke(c); } });
  bridge = bridgeFor(f, async () => { executed++; return { status: 'completed', effect: 'complete', result: null }; }); await grant(f, bridge);
  const send = f.transport.send; f.transport.send = async raw => { await send(raw); if (JSON.parse(raw).item?.type === 'function_call_output') { noExecution.release(); await outputHeld.promise; } };
  const item = { type: 'function_call', call_id: 'call', name: 'run_agent', status: 'completed', arguments: call.arguments }; await f.r.receive({ type: 'response.output_item.done', response_id: 'r', item }); const done = f.done('r', 'completed', [item]);
  await entered.promise; for (const cb of [...callbacks]) cb(); await noExecution.promise; held.release(); await new Promise(setImmediate); assert.equal(executed, 0); outputHeld.release(); await done;
});
test('Nova overlap checks use its observed segment range after a replayed capture tail', async () => {
  const turns = []; const stt = createDeepgramStt({ captureStartSample: 800, confirmedRanges: [{ startSample: 0, endSample: 1600 }], mode: 'nova-3', epoch: 2, now: () => 0, transport: { bufferedAmount: 0, send: async () => {}, close: async () => {} }, onPartial() {}, onTurn: t => turns.push(t), onSpeechStart() {}, onGap() {} });
  await stt.capture(new Uint8Array(3200)); stt.receive({ type: 'Results', start: 0.05, duration: 0.05, is_final: true, speech_final: true, channel: { alternatives: [{ transcript: 'new input' }] } }); assert.equal(turns.length, 1); assert.equal(turns[0].startSample, 1600); assert.equal(turns[0].endSample, 2400);
});
test('utterance finalization cannot overtake a held or failed STT cadence write', async () => {
  for (const fail of [false, true]) {
    let now = 0; const held = gate(); const entered = gate(); const sent = [];
    const stt = createDeepgramStt({ captureStartSample: 0, confirmedRanges: [], mode: 'flux', epoch: 1, now: () => now, transport: { bufferedAmount: 0, send: async e => { sent.push(e); if (sent.length === 1) { entered.release(); await held.promise; if (fail) throw new Error('uncertain'); } }, close: async () => {} }, onPartial() {}, onTurn() {}, onSpeechStart() {}, onGap() {} });
    const capture = stt.capture(new Uint8Array(3200)); await entered.promise; stt.receive({ type: 'TurnInfo', event: 'StartOfTurn', turn_index: 0, sequence_id: 0, audio_window_start: 0, audio_window_end: 0.08, transcript: '' }); now = 180001; stt.tick(); assert.equal(sent.length, 1); held.release();
    if (fail) await assert.rejects(capture); else await capture; await new Promise(setImmediate);
    assert.equal(sent.length, fail ? 1 : 3); if (!fail) { assert.equal(sent[1].length, 640); assert.equal(JSON.parse(sent[2]).type, 'ForceEndTurn'); }
  }
});
test('late close of a retired WebRTC sink cannot detach the replacement owner', () => {
  const element = { muted: true, srcObject: null, pause() {} }; const a = createRealtimeRemoteSink(element); const b = createRealtimeRemoteSink(element); const first = {}; const second = {};
  a.attach(first); a.stop(); b.attach(second); a.stop(); assert.equal(element.srcObject, second); assert.equal(element.muted, false);
});
test('voice projection closes from mapped terminal events rather than re-reading caller facts', () => {
  const options = { threadId: 't', runId: 'r', sourceKey: 'voice', bounds: { maxEntities: 10, maxPayloadBytes: 100000, maxJsonDepth: 32, maxJsonNodes: 1000 } };
  const p = createVoiceProjection(options).value; p.accept({ kind: 'run-started' }); const fact = new Proxy({ kind: 'run-finished', outcome: 'success' }, { get: (target, key) => key === 'kind' ? 'run-started' : target[key] });
  assert.equal(p.accept(fact).kind, 'mapped'); assert.notEqual(p.accept({ kind: 'run-failed', failure: 'transport-failure' }).kind, 'mapped');
});
test('user input takes priority over a tool follow-up parked during speech', async () => {
  const f = makeRealtimeFixture(); await f.commit('a'); await f.created('a'); await f.r.receive({ type: 'input_audio_buffer.speech_started' });
  await f.r.deliverFunctionOutput('call', 'task', { status: 'completed' }); await f.r.receive({ type: 'conversation.item.created', item: { type: 'function_call_output', call_id: 'call' } }); await f.done();
  await f.r.receive({ type: 'input_audio_buffer.speech_stopped' }); await f.r.tick(); await f.commit('b'); const s = await f.store.journal.read(); assert(Object.hasOwn(s.acceptedTurns, 'b')); assert.equal(s.operations['delete:1:b'], undefined); assert.equal(s.providerState.response.response.ref, 'b');
});
test('Aura early Flush reports omission if Clear wins while its write is pending', async () => {
  const hold = gate(); const entered = gate();
  const aura = createAuraSink({ transport: { bufferedAmount: 0, send: async raw => { if (JSON.parse(raw).type === 'Flush') { entered.release(); await hold.promise; } }, close: async () => {} }, now: () => 0, limits: auraDocumentedLimits, onAudio() {}, onPressure() {}, onProcessing() {} });
  const sink = aura.beginGroup('g'); const submit = sink.submitClause({ messageId: 'm', revision: 0, start: 0, end: 1, text: 'Hello!' }); await entered.promise; await aura.clear(); hold.release(); assert.equal(await submit, 'omitted');
});

test('Realtime item.added acknowledges function output and duplicate ACKs start one continuation', async () => {
  const f = makeRealtimeFixture();
  await f.commit('input'); await f.created('input'); await f.done();
  await f.r.deliverFunctionOutput('call', 'task', { answer: 'ready' });
  assert.equal(f.sent.filter(e => e.type === 'response.create').length, 1);
  const item = { id: 'output', type: 'function_call_output', call_id: 'call', output: '{"answer":"ready"}' };
  await f.r.receive({ type: 'conversation.item.added', item });
  assert.equal(f.sent.filter(e => e.type === 'response.create').length, 2);
  assert.equal(f.sent.at(-1).response.metadata.origin, 'tool-result');
  await f.r.receive({ type: 'conversation.item.added', item });
  await f.r.receive({ type: 'conversation.item.created', item });
  assert.equal(f.sent.filter(e => e.type === 'response.create').length, 2);
  assert.equal((await f.store.journal.read()).operations['delivery:1:call'].delivery, 'delivered');
});
