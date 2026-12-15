import './fixtures/source-loader.mjs';
import './fixtures/offline.mjs';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { tmpdir } from 'node:os';
import { regressionTest } from './fixtures/realtime-regression-register.mjs';
const test = regressionTest(import.meta.url);
const stub = new URL('./fixtures/pi-sdk.mjs', import.meta.url).href;
const hook = registerHooks({ resolve(specifier, context, next) {
  if (specifier.startsWith('@earendil-works/')) return { url: stub, shortCircuit: true };
  return next(specifier, context);
} });
const { openPiHostSession } = await import('#voice-pi-runtime');
const voice = await import('@operatorworks/switchboard/voice');
const { createHostAgentDriver } = voice;
const kit = await import('@operatorworks/switchboard/testkit');
const { createDeepgramCascade } = await import('@operatorworks/switchboard/voice/deepgram');
const { createBrowserVoiceClient } = await import('@operatorworks/switchboard/voice/browser');
const { sdkEvents } = await import('./fixtures/pi-sdk.mjs');
const { voiceRenderer } = await import('./fixtures/renderer.mjs');
const caps = { incrementalText: 'token', evidence: 'fixture-qualified', effectVisibility: 'opaque', speechInterruptSafety: 'unsafe', restore: true, hostInteractions: true };
function gate() { let release; const promise = new Promise(resolve => { release = resolve; }); return { promise, release }; }
async function open(stream) {
  const opened = await openPiHostSession({ instructions: '', tools: [], state: undefined, tempRoot: tmpdir(), onState: undefined, account: 'synthetic', active: { kind: 'stream', stream } }, new AbortController().signal);
  assert.equal(opened.kind, 'ok'); return opened.value;
}
test('real Pi-host injected iterable publishes public and normalized text before completion', async () => {
  const hold = gate(); const text = gate(); let complete = false; const observed = [];
  const adapter = await open(async function* () { yield { kind: 'text', text: 'Hello! ' }; await hold.promise; yield { kind: 'usage', input: 2, output: 1 }; });
  const driver = createHostAgentDriver(adapter, caps);
  const run = driver.run({ operationId: 'synthetic-op', text: 'hello', signal: new AbortController().signal, recordIntent: async () => {},
    onText: event => { observed.push(event); text.release(); }, onObservation: () => {} }).then(result => { complete = true; return result; });
  await text.promise; assert.equal(complete, false); assert.equal(observed[0].delta, 'Hello! ');
  hold.release(); const result = await run; assert.equal(result.kind, 'complete'); assert.equal(result.text, 'Hello! '); assert.equal(observed.length, 1);
  await adapter.close();
});
test('late duplicate tools fail after provisional text with zero tool starts and one boundary', async () => {
  const adapter = await open(async function* () {
    yield { kind: 'text', text: 'Provisional! ' };
    yield { kind: 'tool-call', id: 'same', name: 'unknown', arguments: {} };
    yield { kind: 'tool-call', id: 'same', name: 'unknown', arguments: {} };
  });
  const observations = [];
  const result = await adapter.run({ hostOperationId: 'late', prompt: 'hello', recordIntent: async () => {}, signal: new AbortController().signal, onObservation: e => observations.push(e) });
  assert.equal(result.kind, 'failed'); assert(observations.some(e => e.kind === 'text'));
  assert.equal(observations.filter(e => e.kind === 'tool').length, 0);
  assert.equal(observations.filter(e => e.kind === 'model-boundary').length, 1);
  await adapter.close();
});
test.after(() => hook.deregister());

test('real Pi-host through Aura and worklet persists rendered ACK before completion', async () => {
  const hold = gate(); const firstAudio = gate(); let complete = false; const audio = []; const writes = [];
  const adapter = await open(async function* () { yield { kind: 'text', text: 'Early speech! ' }; await hold.promise; complete = true; yield { kind: 'usage', input: 2, output: 1 }; });
  const driver = createHostAgentDriver(adapter, caps);
  const descriptor = { sessionId: 'partial', conversationId: 'conversation', principal: 'principal', scope: 'scope', authorityRepo: 'host', ownerInstance: 'owner' };
  const store = kit.createVoiceTestJournal(voice.initialVoiceState(descriptor, 1, 0));
  const transport = { bufferedAmount: 0, send: async () => {}, close: async () => {} }; let cascade; let sequence = 0;
  const tts = { ...transport, send: async raw => { if (JSON.parse(raw).type === 'Flush') { cascade.aura.receive(kit.syntheticPcm('two-tone', 24000, 2400), 1); cascade.aura.receive({ type: 'Flushed', sequence_id: sequence++ }, 1); } } };
  cascade = createDeepgramCascade({ captureStartSample: 0, confirmedRanges: [], stt: transport, tts, replaceTts: async () => transport, mode: 'flux', epoch: 1, now: () => 0,
    onAudio: pcm => { audio.push(pcm); firstAudio.release(); }, onPartial() {}, onTurn() {}, onSpeechStart() {}, onGap() {} });
  const session = voice.createVoiceSession({ descriptor, fence: 1, journal: store.journal, strategy: { kind: 'cascade', model: 'synthetic', voice: 'synthetic', connect: async () => cascade.connection },
    captureRate: 16000, budgets: { currency: 1, usage: 1000, journalBytes: 1000000, retentionMs: 60000, captureMs: 500, clientAudioMs: 2000, hostAudioMs: 30000, textBytes: 100000 }, clock: { now: () => 0, utc: () => 0 }, aecQualified: false, stopRenderer() {}, reconcile: async () => true });
  const media = { rendererId: 'sink', rendererLease: 1, mediaEpoch: 1, renderRate: 24000 };
  await session.open(); await session.attachMedia(media); await session.acceptTurn({ id: 'input', text: 'hello', source: { kind: 'manual' } });
  const rendered = voiceRenderer(createBrowserVoiceClient, { onAck: ack => writes.push(session.played(ack)) }); rendered.client.attach({ ...media, generation: 'speech-operation' });
  const work = cascade.speakAgent(driver, { operationId: 'operation', text: 'hello', signal: new AbortController().signal,
    recordIntent: async () => { await store.journal.transact(1, state => { state.operations.operation = { id: 'operation', payload: 'hello', status: 'intent', effect: 'unknown', delivery: 'unknown', result: null }; return { state, events: [], value: null }; }); }, onObservation() {}, onText() {} }, { generationId: 'speech-operation', select: () => true, admitClause: async clause => {
      await store.journal.transact(1, state => ({ state, events: [{ kind: 'voice.speech', data: { messageId: clause.messageId, text: clause.text, start: clause.start, end: clause.end } }], value: null })); return true;
    } });
  await firstAudio.promise; const pcm = audio[0];
  await session.issuePlayback({ ...media, id: 'speech-operation', issued: pcm.length / 2, sourceSamples: pcm.length / 2, providerRate: 24000, offset: 0, status: 'playing', retiredAt: null, uncertain: false, providerItem: null, contentIndex: 0 });
  assert.equal((await store.journal.read()).generations['speech-operation'].offset, 0, 'provider bytes are not played evidence');
  assert(rendered.client.enqueue(new Int16Array(pcm.buffer, pcm.byteOffset, pcm.length / 2), 'speech-operation')); rendered.client.finish(); rendered.pump(pcm.length / 2);
  await Promise.all(writes); assert.equal((await store.journal.read()).generations['speech-operation'].offset, 2400); assert.equal(complete, false);
  hold.release(); await work; await adapter.close(); await session.close();
});
test('Pi-host late iterator failure closes SDK text and records exactly one model boundary', async () => {
  const first = sdkEvents.length; const observations = [];
  const adapter = await open(async function* () { yield { kind: 'text', text: 'Provisional! ' }; throw new Error('synthetic failure'); });
  const result = await adapter.run({ hostOperationId: 'failure', prompt: 'hello', signal: new AbortController().signal, recordIntent: async () => {}, onObservation: e => observations.push(e) });
  const events = sdkEvents.slice(first); assert.equal(result.kind, 'failed'); assert.equal(events.filter(e => e.type === 'text_end').length, 1);
  assert.equal(observations.filter(e => e.kind === 'model-boundary').length, 1); assert.equal(observations.filter(e => e.kind === 'tool').length, 0); await adapter.close();
});
test('Pi-host empty delta before a tool cannot open an empty SDK text stream', async () => {
  const first = sdkEvents.length; const adapter = await open(async function* () { yield { kind: 'text', text: '' }; yield { kind: 'tool-call', id: 'call', name: 'unknown', arguments: {} }; });
  await adapter.run({ hostOperationId: 'empty', prompt: 'hello', signal: new AbortController().signal, recordIntent: async () => {} });
  assert.equal(sdkEvents.slice(first).filter(e => e.type === 'text_start').length, 0); await adapter.close();
});
test('malformed tool before text closes the actual streamed text once without tool entry', async () => {
  const before = sdkEvents.length;
  const adapter = await open(async function* () { yield { kind: 'text', text: 'Before! ' }; yield { kind: 'tool-call', id: 'bad', name: 'unknown', arguments: [] }; yield { kind: 'text', text: 'After!' }; });
  const observations = []; const result = await adapter.run({ hostOperationId: 'malformed-late', prompt: 'hello', recordIntent: async () => {}, signal: new AbortController().signal, onObservation: e => observations.push(e) });
  const events = sdkEvents.slice(before); assert.equal(result.kind, 'failed'); assert.equal(events.filter(e => e.type === 'text_end').length, 1); assert.equal(events.find(e => e.type === 'text_end').content, 'Before! After!'); assert.equal(observations.filter(e => e.kind === 'tool').length, 0); await adapter.close();
});
test('cumulative streamed text stops at the published export bound', async () => {
  const before = sdkEvents.length;
  const adapter = await open(async function* () { for (let i = 0; i < 12; i++) yield { kind: 'text', text: 'x'.repeat(10000) }; });
  const result = await adapter.run({ hostOperationId: 'text-limit', prompt: 'hello', recordIntent: async () => {}, signal: new AbortController().signal });
  assert.equal(result.kind, 'failed'); const events = sdkEvents.slice(before); assert(events.filter(e => e.type === 'text_delta').reduce((n, e) => n + e.delta.length, 0) <= 100000); assert.equal(events.filter(e => e.type === 'text_end').length, 1); await adapter.close();
});
test('abort following the last progressive text closes partial content and one model boundary', async () => {
  const controller = new AbortController(); const before = sdkEvents.length; const observations = [];
  const adapter = await open(async function* () { yield { kind: 'text', text: 'Partial before abort.' }; controller.abort(); });
  const result = await adapter.run({ hostOperationId: 'last-abort', prompt: 'hello', recordIntent: async () => {}, signal: controller.signal, onObservation: e => observations.push(e) });
  assert.notEqual(result.kind, 'complete'); const events = sdkEvents.slice(before); assert.equal(events.filter(e => e.type === 'text_end').length, 1); assert.equal(events.find(e => e.type === 'text_end').content, 'Partial before abort.'); assert.equal(observations.filter(e => e.kind === 'model-boundary').length, 1); await adapter.close();
});
