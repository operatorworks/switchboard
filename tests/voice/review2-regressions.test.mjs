import './fixtures/source-loader.mjs';
import './fixtures/offline.mjs';
import assert from 'node:assert/strict';
import { regressionTest } from './fixtures/realtime-regression-register.mjs';
const test = regressionTest(import.meta.url);
import { makeSessionFixture } from './fixtures/session.mjs';
const { createVoiceHostClock } = await import('@operatorworks/switchboard/voice');
const api = await import('@operatorworks/switchboard/voice');
const kit = await import('@operatorworks/switchboard/testkit');
const rt = await import('@operatorworks/switchboard/voice/openai-realtime');
const media = { rendererId: 'sink', rendererLease: 1, mediaEpoch: 1, renderRate: 24000 };
const generation = { ...media, id: 'g', issued: 24, sourceSamples: 24, providerRate: 24000, offset: 0, status: 'playing', retiredAt: null, uncertain: false, providerItem: 'item', contentIndex: 0 };
const flush = () => new Promise(resolve => setImmediate(resolve));
function realtime(extra = {}) {
  const f = makeSessionFixture(api, kit); const sent = []; const gaps = []; let time = 1000;
  const transport = { bufferedAmount: 0, send: async raw => { sent.push(JSON.parse(raw)); }, close: async () => {} };
  const clock = { now: () => time, utc: () => time };
  const r = rt.createRealtimeConnection({ hostClock: createVoiceHostClock(clock), transport, clock, journal: f.store.journal, fence: 1, epoch: 1, mode: 'relay', settings: { model: 'gpt-realtime-2.1', voice: 'marin', maxOutputTokens: 256 }, maxAudioBytes: 1440000, admitInput: async () => 'accepted', onAudio() {}, onCaption() {}, onTool: async () => {}, onGap: g => gaps.push(g), stopRenderer() {}, ...extra });
  return { ...f, r, sent, gaps, transport, advance: n => { time += n; }, commit: item_id => r.receive({ type: 'input_audio_buffer.committed', item_id }) };
}

function scheduler() {
  const timers = new Set();
  return { timers, schedule: (_ms, cb) => { timers.add(cb); return () => timers.delete(cb); }, first: () => [...timers][0](), fire: () => { for (const cb of [...timers]) cb(); } };
}
async function interruptFixture(extra = {}) {
  const timer = scheduler(); const f = realtime({ clock: { now: () => 1000, utc: () => 1000, schedule: timer.schedule }, ...extra });
  Object.assign(f.provider, f.r.connection);
  await f.session.open(); await f.session.attachMedia(media); await f.session.issuePlayback(generation);
  await f.commit('a'); await f.r.receive({ type: 'response.created', response: { id: 'r', metadata: { input_ref: 'a' } } }); await f.commit('b');
  const command = f.session.command({ kind: 'interrupt-speech', operationId: 'stop', fence: 1, version: (await f.store.journal.read()).controlVersion });
  await flush(); await f.r.receive({ type: 'response.done', response: { id: 'r', status: 'cancelled' } });
  return { ...f, timer, command };
}
test('late truncation recovery retires interrupted playback and restores capture', async () => {
  const f = await interruptFixture(); f.timer.fire(); assert.equal((await f.command).status, 'outcome-unknown');
  await f.r.receive({ type: 'conversation.item.truncated', item_id: 'item', content_index: 0, audio_end_ms: 0 }); await f.r.connection.finishInterrupt('stop');
  const s = await f.store.journal.read(); assert.notEqual(s.generations.g.retiredAt, null); assert.equal(s.speaking, false); assert.equal(s.listening, true);
  assert.equal(await f.session.capture(new Uint8Array(2), { fence: 1, ...media }), true);
  const events = (await f.store.journal.replay(0, 256)).envelopes;
  assert(events.some(e => e.event.name === 'voice.playback' && e.event.value.publicPayload.listening === true));
  await f.session.issuePlayback({ ...generation, id: 'next' }); await f.r.connection.finishInterrupt('stop');
  assert.equal((await f.store.journal.read()).generations.next.retiredAt, null);
});
for (const failure of ['prepare', 'send']) test(`interrupt settles independently of next response ${failure} failure`, async () => {
  const f = await interruptFixture({ prepareResponse: async id => { if (id === 'b' && failure === 'prepare') throw new Error('synthetic'); } });
  if (failure === 'send') f.transport.send = async raw => { if (JSON.parse(raw).type === 'response.create') throw new Error('synthetic'); };
  await f.r.receive({ type: 'conversation.item.truncated', item_id: 'item', content_index: 0, audio_end_ms: 0 });
  assert.equal((await f.command).status, 'accepted'); assert.notEqual((await f.store.journal.read()).generations.g.retiredAt, null);
  assert(f.gaps.includes(failure === 'prepare' ? 'response-prepare-failed' : 'response-create-unknown'));
});
test('truncation arriving during finishInterrupt releases the wait and cancels its timer', async () => {
  const f = await interruptFixture(); assert.equal(f.timer.timers.size, 1); const finishTimer = [...f.timer.timers][0];
  await f.r.receive({ type: 'conversation.item.truncated', item_id: 'item', content_index: 0, audio_end_ms: 0 });
  assert.equal((await f.command).status, 'accepted'); assert.equal(f.timer.timers.has(finishTimer), false); assert.equal(f.timer.timers.size, 1, 'the next response owns a distinct provider acknowledgement timer');
  assert.equal((await f.store.journal.read()).providerState.interruptPlan !== null, false); assert.equal(f.sent.filter(e => e.type === 'response.create').length, 2);
  await f.r.receive({ type: 'response.created', response: { id: 'next', metadata: { input_ref: 'b' } } }); assert.equal(f.timer.timers.size, 0);
});
test('preparation leaves a full creation acknowledgement window', async () => {
  let release; const held = new Promise(r => { release = r; }); const f = realtime({ prepareResponse: () => held });
  const work = f.commit('a'); await flush(); f.advance(1950); release(); await work; f.advance(75); await f.r.tick();
  assert.equal((await f.store.journal.read()).providerState.phase, 'creating'); assert.deepEqual(f.gaps, []);
  f.advance(1926); await f.r.tick(); assert(f.gaps.includes('response-create-unknown'));
});
for (const forwardStep of [0, 10000]) test(`deletion grace expires across a backward wall step after forward step ${forwardStep}`, async () => {
  let wall = 10000; let mono = 0; const f = realtime({ admitInput: async () => 'overflow', clock: { now: () => mono, utc: () => wall } });
  wall += forwardStep; await f.commit('bad'); wall -= 5000; mono += 2500; await f.r.tick(); assert(f.gaps.includes('input-delete-unconfirmed-replace-epoch'));
});
for (const kind of ['grant', 'context']) test(`expired preparation cannot write ${kind} while another response is active`, async () => {
  const timer = scheduler(); let release; const held = new Promise(r => { release = r; }); let late;
  let bridge; let f;
  f = realtime({ clock: { now: () => 1000, utc: () => 1000, schedule: timer.schedule }, prepareResponse: async (turn, responseRef, scope) => {
    if (turn !== 'a') return;
    if (kind === 'context') await bridge.grant({ requestRef: 'early', turn, responseRef, epoch: 1, targets: ['agent'] }, scope);
    await held;
    const grant = kind === 'grant' ? bridge.grant({ requestRef: 'late', turn, responseRef, epoch: 1, targets: ['agent'] }, scope) : Promise.reject(new Error('unused'));
    const context = kind === 'context' ? f.r.insertGrantContext('early', 'expired context', scope) : Promise.reject(new Error('unused'));
    late = await Promise.allSettled([grant, context]);
  } });
  bridge = api.createVoiceToolBridge({ journal: f.store.journal, fence: 1, authorize: () => true, wait: p => p, execute: async () => ({ status: 'completed', effect: 'complete', result: null }) });
  const work = f.commit('a'); await flush(); const rejected = assert.rejects(work); timer.fire(); await rejected;
  await f.commit('b'); await f.r.receive({ type: 'response.created', response: { id: 'rb', metadata: { input_ref: 'b' } } });
  release(); await flush(); assert.deepEqual(late.map(r => r.status), ['rejected', 'rejected']);
  assert.equal((await f.store.journal.read()).operations['grant:late'], undefined); assert.equal(f.sent.some(e => e.item?.id === 'grant-early'), false);
});

test('qualification rejects unrelated tool-result media and requires adapter accepted continuation media', async () => {
  const { realtimeEvidence } = await import('./fixtures/realtime-evidence.mjs');
  const evidence = realtimeEvidence(); const audio = []; const captions = [];
  const f = realtime({ onAudio: (_item, _index, pcm, id) => { audio.push(id); evidence.audio(id, pcm.length); }, onCaption: (_item, text, id) => { captions.push(id); evidence.caption(id, text); } });
  const send = f.transport.send;
  f.transport.send = async raw => { evidence.sent(JSON.parse(raw)); await send(raw); };
  const receive = async frame => { evidence.receive(frame, 1); await f.r.receive(frame); };
  const created = (id, ref, origin) => receive({ type: 'response.created', response: { id, metadata: { input_ref: ref, origin } } });
  const mediaFor = async id => {
    await receive({ type: 'response.output_audio.delta', response_id: id, item_id: `item-${id}`, content_index: 0, delta: 'AAA=' });
    await receive({ type: 'response.output_audio_transcript.delta', response_id: id, item_id: `item-${id}`, content_index: 0, delta: 'Ready' });
  };
  await f.commit('a'); await created('input', 'a', 'input'); await mediaFor('input');
  await receive({ type: 'response.done', response: { id: 'input', status: 'completed' } });
  await f.r.deliverFunctionOutput('call', 'task', { answer: 'ready' });
  await receive({ type: 'conversation.item.added', item: { type: 'function_call_output', call_id: 'call' } });
  await created('wrong', 'wrong-ref', 'tool-result'); await mediaFor('wrong');
  await receive({ type: 'response.done', response: { id: 'wrong', status: 'completed' } });
  assert.equal(evidence.complete, false); assert.deepEqual(audio, ['input']); assert.deepEqual(captions, ['input']);
  assert(f.sent.some(e => e.type === 'response.cancel' && e.response_id === 'wrong'));
  assert.equal((await f.store.journal.read()).providerState.phase, 'creating');
  await created('continuation', 'tool-result-call', 'tool-result');
  // Matching metadata on a second provider response still does not authorize its media.
  await created('duplicate', 'tool-result-call', 'tool-result'); await mediaFor('duplicate');
  await receive({ type: 'response.done', response: { id: 'duplicate', status: 'completed' } }); assert.equal(evidence.complete, false);
  await mediaFor('continuation'); assert.equal(evidence.complete, false);
  await receive({ type: 'response.done', response: { id: 'continuation', status: 'completed' } }); assert.equal(evidence.complete, true);
  assert.deepEqual(audio, ['input', 'continuation']); assert.deepEqual(captions, ['input', 'continuation']);
});

for (const boundary of ['journal', 'provider']) test(`preparation expiry fences a write already waiting at the ${boundary} boundary`, async () => {
  const timer = scheduler(); let release; const held = new Promise(r => { release = r; }); let delayed = false; let attempted;
  let f; let bridge;
  f = realtime({ clock: { now: () => 1000, utc: () => 1000, schedule: timer.schedule }, prepareResponse: async (turn, responseRef, scope) => {
    if (boundary === 'journal') {
      delayed = true;
      attempted = bridge.grant({ requestRef: 'queued', turn, responseRef, epoch: 1, targets: ['agent'] }, scope);
    } else {
      await bridge.grant({ requestRef: 'queued', turn, responseRef, epoch: 1, targets: ['agent'] }, scope);
      delayed = true; attempted = f.r.insertGrantContext('queued', 'queued context', scope);
    }
    await attempted;
  } });
  const journal = f.store.journal; const method = boundary === 'journal' ? 'transactGuarded' : 'withFence'; const original = journal[method];
  journal[method] = async (...args) => { if (delayed) { delayed = false; await held; } return original(...args); };
  bridge = api.createVoiceToolBridge({ journal, fence: 1, authorize: () => true, wait: p => p, execute: async () => ({ status: 'completed', effect: 'complete', result: null }) });
  const work = f.commit('a'); await flush(); const rejected = assert.rejects(work); timer.first(); await rejected;
  const rejectedAttempt = assert.rejects(attempted); release(); await rejectedAttempt; await flush();
  const s = await journal.read();
  if (boundary === 'journal') assert.equal(s.operations['grant:queued'], undefined);
  else { assert.equal(s.operations['grant:queued'].result.revoked, true); assert.equal(f.sent.some(e => e.item?.id === 'grant-queued'), false); }
  assert.equal(timer.timers.size, 0); assert(!f.gaps.includes('provider-operation-unknown'));
  if (boundary === 'provider') assert.equal(s.operations['context:1:queued'].effect, 'none');
});
