import './fixtures/source-loader.mjs';
import './fixtures/offline.mjs';
import assert from 'node:assert/strict';
import { regressionTest } from './fixtures/realtime-regression-register.mjs';
import { RealtimeScheduler, deferred } from './fixtures/realtime-scheduler.mjs';
import { makeSessionFixture } from './fixtures/session.mjs';
const test = regressionTest(import.meta.url);
const api = await import('@operatorworks/switchboard/voice');
const kit = await import('@operatorworks/switchboard/testkit');
const { makeRealtimeFixture } = await import('./fixtures/realtime.mjs');
const audio = { type: 'response.output_audio.delta', response_id: 'r', item_id: 'item', content_index: 0, delta: 'AAAAAA==' };
const entry = import.meta.resolve('@operatorworks/switchboard/voice/openai-realtime');
const ext = entry.endsWith('.ts') ? 'ts' : 'js';
const { reduceRealtime } = await import(new URL(`./machine.${ext}`, entry));
const { freshEngine } = await import(new URL(`./engine-state.${ext}`, entry));
const { freshRealtimeSnapshot } = await import(new URL(`./state.${ext}`, entry));
function machine() {
  const snapshot = freshRealtimeSnapshot(1, 'instance');
  const state = { engine: freshEngine(), maxAudioBytes: 24000, phase: { kind: 'idle', waiting: null }, reconciliation: { kind: 'clear' }, safetyGeneration: 0,
    epoch: 1, fence: 1, incarnation: 'instance', providerTime: null, closed: false, capabilities: [], preparedProofs: [], pending: null, backlog: [], retainedBytes: 0, retainedCount: 0, audioBytes: 0 };
  const event = input => ({ sequence: 10, epoch: 1, fence: 1, time: { host: 600, elapsed: 600, provider: 1500 }, ...input });
  const current = api.initialVoiceState({ sessionId: 'session', conversationId: 'conversation', principal: 'principal', scope: 'scope', authorityRepo: 'host', ownerInstance: 'owner' }, 1, 0);
  return { snapshot, state, event, current };
}

test('overflow queued behind its terminal cannot fence an idle successor', async () => {
  const f = makeRealtimeFixture({ maxAudioBytes: 2 }); await f.commit('a'); await f.created('a');
  const entered = deferred(); const held = deferred(); const read = f.store.journal.read; let once = true;
  f.store.journal.read = async () => { const current = await read(); if (once && current.operations['realtime-receipt:1']?.result.acceptedMedia) { once = false; entered.release(); await held.promise; } return current; };
  const delta = f.r.receive(audio); await entered.promise; const done = f.done('r', 'cancelled'); held.release();
  try { await Promise.all([delta, done]); await f.commit('b'); assert.equal((await read()).providerState.reconciliation.kind, 'clear'); assert.equal(f.sent.filter(x => x.type === 'response.create').length, 2); }
  finally { await f.r.connection.close(); }
});

test('unowned cancel errors preserve idle and active response admission', async () => {
  for (const active of [false, true]) {
    let delivered = 0; const f = makeRealtimeFixture({ onAudio: () => { delivered++; } }); await f.commit('a'); await f.created('a'); if (!active) await f.done();
    try {
      await f.created('old', 'rogue'); const cancel = f.sent.find(x => x.response_id === 'rogue');
      await f.r.receive({ type: 'error', error: { code: 'response_cancel_not_active', event_id: cancel.event_id } });
      assert.equal((await f.store.journal.read()).providerState.reconciliation.kind, 'clear');
      if (active) { await f.r.receive(audio); assert.equal(delivered, 1); } else { await f.commit('b'); assert.equal(f.sent.filter(x => x.type === 'response.create').length, 2); }
    } finally { await f.r.connection.close(); }
  }
});

test('cancel intent survives unknown create and late creation rearms cancellation', async () => {
  for (const when of ['before', 'after', 'clear']) {
    const s = new RealtimeScheduler(1); let delivered = 0; const f = makeRealtimeFixture({ clock: s.clock, onAudio: () => { delivered++; } }); await f.commit('a');
    if (when === 'before') await f.r.connection.cancel(); if (when === 'clear') await f.r.connection.clear('stop');
    s.advance(2100); await s.releaseAll(); if (when === 'after') await f.r.connection.cancel();
    try {
      await f.created('a'); await f.r.receive(audio); const state = (await f.store.journal.read()).providerState;
      assert.equal(delivered, 0); assert.equal(state.protocol.cancelRequested, true); assert.equal(state.reconciliation.kind, 'clear'); assert(state.providerDeadline > s.clock.utc()); assert.equal(f.sent.filter(x => x.type === 'response.cancel').length, 1);
    } finally { await f.r.connection.close(); }
  }
});

test('active reconciliation retires the create deadline and rejects invalid proof', async () => {
  const s = new RealtimeScheduler(1); let delivered = 0; const f = makeRealtimeFixture({ clock: s.clock, onAudio: () => { delivered++; } }); await f.commit('a'); s.advance(2100); await s.releaseAll();
  try {
    for (const outcome of [undefined, 'typo', null]) await assert.rejects(async () => f.r.reconcileResponse({ ref: 'a', outcome }), /outcome/i);
    await f.r.reconcileResponse({ ref: 'a', outcome: 'active', responseId: 'r' }); s.advance(1); await s.releaseAll(); await f.r.receive(audio);
    assert.equal(delivered, 1); assert.equal((await f.store.journal.read()).providerState.providerDeadline, null);
  } finally { await f.r.connection.close(); }
});

test('finish rejects storage refusal and deadline instead of reporting success', async () => {
  for (const failure of ['storage', 'admission', 'timeout']) {
    const s = new RealtimeScheduler(1); const f = makeRealtimeFixture({ clock: s.clock }); await f.r.connection.clear('stop');
    const tx = f.store.journal.transactGuarded; const held = deferred();
    f.store.journal.transactGuarded = async (...args) => { if (failure === 'timeout') await held.promise; else throw failure === 'storage' ? new Error('storage failure') : new api.VoiceAdmissionError('admission refused'); return tx(...args); };
    const finishing = f.r.connection.finishInterrupt('stop'); const observed = finishing.then(() => 'success', () => 'rejected'); await s.checkpoint(); if (failure === 'timeout') { s.advance(2001); await s.releaseAll(); }
    try { assert.equal(await observed, 'rejected'); } finally { held.release(); await f.r.connection.close(); }
  }
});

test('fault rejects pending and queued authority requests', () => {
  for (const pending of [false, true]) {
    const { state, event } = machine(); const authority = event({ kind: 'GrantRequested', requestId: 'grant' });
    if (pending) state.pending = { effectId: 'grant', event: authority, safetyGeneration: 0 }; else state.backlog = [authority];
    const result = reduceRealtime(state, event({ kind: 'AdapterWork', requestId: 'failing', work: { kind: 'Fatal', reason: 'storage' } }));
    assert(result.effects.some(x => x.kind === 'Reject' && x.requestId === 'grant'));
  }
});

test('committed created and terminal facts survive newer safety generations', () => {
  for (const type of ['response.created', 'response.done', 'reconcile']) {
    const { state, snapshot, event, current } = machine(); const response = { ref: 'a', origin: 'input' };
    state.engine.snapshot = { ...snapshot, response: { response, responseId: type === 'response.created' ? null : 'r' } }; state.safetyGeneration = 1; state.reconciliation = { kind: 'required', reason: 'expired' };
    state.pending = { effectId: 'tx', safetyGeneration: 0 }; state.engine.transaction = event({ kind: 'AdapterRequested', requestId: 'fact', action: type === 'reconcile' ? { kind: 'reconcile', input: { ref: 'a', outcome: 'active', responseId: 'r' } } : { kind: 'provider', input: { frame: { type, response: { id: 'r', status: 'completed', metadata: { input_ref: 'a' } } } } } });
    const next = type === 'response.done' ? snapshot : { ...snapshot, phase: 'active', response: { response, responseId: 'r', invoked: true, terminal: null } };
    const result = reduceRealtime(state, event({ kind: 'JournalCommitted', effectId: 'tx', requestId: 'fact', safetyGeneration: 0, current, value: { snapshot: next, work: [], value: null } }));
    assert.equal(result.state.reconciliation.kind, 'clear'); assert.equal(result.state.phase.kind, next.phase);
  }
});

test('duplicate input commits settle individually and release policy slots', async () => {
  const s = new RealtimeScheduler(1); const decisions = []; const f = makeRealtimeFixture({ clock: s.clock, admitInput: () => { const d = deferred(); decisions.push(d); return d.promise; } });
  const results = []; const a = f.commit('dup').then(() => results.push('a')); const b = f.commit('dup').then(() => results.push('b')); await s.checkpoint();
  decisions.forEach(d => d.release('accepted')); await s.checkpoint();
  try { assert.deepEqual(results.sort(), ['a', 'b']); assert.equal(f.sent.filter(x => x.type === 'response.create').length, 1); } finally { await f.r.connection.close(); await Promise.allSettled([a, b]); }
});

test('policy for prior input preserves the next utterance commit barrier', async () => {
  const d = deferred(); const s = new RealtimeScheduler(1); const f = makeRealtimeFixture({ clock: s.clock, admitInput: () => d.promise }); const a = f.commit('a'); await s.checkpoint();
  await f.r.receive({ type: 'input_audio_buffer.speech_started', item_id: 'b', audio_start_ms: 0 }); await f.r.receive({ type: 'input_audio_buffer.speech_stopped', item_id: 'b', audio_end_ms: 10 }); d.release('accepted');
  try { await a; assert.equal(f.sent.filter(x => x.type === 'response.create').length, 0); assert.equal((await f.store.journal.read()).providerState.protocol.inputPending, true); } finally { await f.r.connection.close(); }
});

test('failed preparation promotes an accepted successor without another event', async () => {
  const d = deferred(); const s = new RealtimeScheduler(1); const f = makeRealtimeFixture({ clock: s.clock, prepareResponse: async item => { if (item === 'a') await d.promise; } }); const a = f.commit('a').catch(() => {}); await s.checkpoint(); await f.commit('b'); d.release(Promise.reject(new Error('prepare failed')));
  try { await a; await s.checkpoint(); assert.equal(f.sent.find(x => x.type === 'response.create')?.response.metadata.input_ref, 'b'); } finally { await f.r.connection.close(); }
});

test('cancelled preparation never releases parked grant context after finish', async () => {
  const s = new RealtimeScheduler(1); const start = deferred(); const entered = deferred(); const held = deferred(); let bridge; let context;
  const f = makeRealtimeFixture({ clock: s.clock, prepareResponse: async (turn, responseRef, scope) => {
    await bridge.grant({ requestRef: 'grant', turn, responseRef, epoch: 1, targets: ['agent'] }, scope); await start.promise;
    context = f.r.insertGrantContext('grant', 'private context', scope).then(() => 'sent', () => 'refused'); await context;
  } });
  bridge = api.createVoiceToolBridge({ journal: f.store.journal, fence: 1, authorize: () => true, wait: p => p, execute: async () => ({ status: 'completed', effect: 'complete', result: null }) });
  const fence = f.store.journal.withFence; let once = true; f.store.journal.withFence = async (...args) => { if (once) { once = false; entered.release(); await held.promise; } return fence(...args); };
  const a = f.commit('a').catch(() => {}); await s.checkpoint(); start.release(); await entered.promise; await f.r.connection.clear('stop'); held.release(); await s.checkpoint(); await f.r.connection.cancel();
  try { await f.r.connection.finishInterrupt('stop'); await s.checkpoint(); assert.equal(f.sent.filter(x => x.item?.id === 'grant-grant').length, 0); assert.equal(await context, 'refused'); } finally { await f.r.connection.close(); await a; }
});

test('refused safety writes and completion context retry with fresh correlation', async () => {
  const f = makeRealtimeFixture({ mode: 'sideband' }); await f.commit('a'); await f.created('a'); f.transport.bufferedAmount = 300000;
  try {
    await assert.rejects(f.r.connection.clear('first'), /refused|retry/i); f.transport.bufferedAmount = 0; await f.r.connection.clear('second');
    assert.equal(f.sent.filter(x => x.type === 'response.cancel').length, 1); assert.equal(f.sent.filter(x => x.type === 'output_audio_buffer.clear').length, 1);
    await f.done('r', 'cancelled'); await f.r.receive({ type: 'output_audio_buffer.cleared', response_id: 'r' }); await f.r.connection.finishInterrupt('second');
  } finally { await f.r.connection.close(); }
  const g = makeRealtimeFixture(); const { addPlayback } = await import('./fixtures/tool.mjs'); await g.commit('a'); await g.created('a'); await addPlayback(g.store.journal); await g.r.connection.clear('stop'); await g.done('r', 'cancelled');
  try {
    g.transport.bufferedAmount = 300000; await assert.rejects(g.r.connection.truncate('item', 0, 0), /refused|retry/i); g.transport.bufferedAmount = 0; await g.r.connection.truncate('item', 0, 0);
    assert.equal(g.sent.filter(x => x.type === 'conversation.item.truncate').length, 1); await g.r.receive({ type: 'conversation.item.truncated', item_id: 'item', content_index: 0, audio_end_ms: 0 }); await g.r.connection.finishInterrupt('stop');
    await g.store.journal.transact(1, state => { state.connection = 'ready'; state.media = { rendererId: 'renderer', rendererLease: 1, mediaEpoch: 1, renderRate: 24000 }; return { state, events: [], value: null }; });
    g.transport.bufferedAmount = 300000; await assert.rejects(g.r.completeAtQuietBoundary('task', 1, 'done', true)); g.transport.bufferedAmount = 0;
    assert.equal(await g.r.completeAtQuietBoundary('task', 1, 'done', true), true); assert.equal(g.sent.filter(x => x.item?.id === 'result-task-1').length, 1); assert.equal(g.sent.filter(x => x.type === 'response.create').length, 2);
  } finally { await g.r.connection.close(); }
});

test('public replay includes provider operation intents and observations', async () => {
  const f = makeRealtimeFixture(); try { await f.commit('a'); await f.created('a'); const replay = await f.store.journal.replay(0, 256); const operations = replay.envelopes.map(x => x.event).filter(x => x.name === 'voice.operation').map(x => x.value.publicPayload); assert(operations.some(x => x.status === 'intent')); assert(operations.some(x => x.status === 'observed')); } finally { await f.r.connection.close(); }
});

test('mute and media retirement revoke microphone admission at the queued physical writer', async () => {
  for (const action of ['mute', 'replacement', 'loss', 'close']) {
  const s = new RealtimeScheduler(1); const f = makeSessionFixture(api, kit, { clock: s.clock }); const r = makeRealtimeFixture({ journal: f.store.journal, clock: s.clock }); Object.assign(f.provider, r.r.connection); await f.session.open();
  const media = { rendererId: 'renderer', rendererLease: 1, mediaEpoch: 1, renderRate: 24000 }; await f.session.attachMedia(media);
  const entered = deferred(); const held = deferred(); const fence = f.store.journal.withFence; let count = 0;
  f.store.journal.withFence = async (...args) => { if (++count === 2) { entered.release(); await held.promise; } return fence(...args); };
  const capture = f.session.capture(new Uint8Array(2), { ...media, fence: 1 }); await entered.promise;
  if (action === 'mute') await f.session.command({ kind: 'mute', muted: true, operationId: 'mute', fence: 1, version: (await f.store.journal.read()).controlVersion });
  if (action === 'replacement') await f.session.attachMedia({ ...media, rendererLease: 2, mediaEpoch: 2 });
  if (action === 'loss') await f.session.transportLost(1);
  if (action === 'close') await f.session.close();
  held.release();
  try { assert.equal(await capture, false); assert.equal(r.sent.filter(x => x.type === 'input_audio_buffer.append').length, 0); } finally { await f.session.close(); }
  }
});

test('refused input deletion retries and policy admission refusal releases its successor', async () => {
  const f = makeRealtimeFixture({ admitInput: async () => 'overflow' }); f.transport.bufferedAmount = 300000;
  try { await assert.rejects(f.commit('rejected'), /refused/); const old = (await f.store.journal.read()).operations['delete:1:rejected'].providerEventId; f.transport.bufferedAmount = 0; await f.commit('rejected');
    const deletion = f.sent.find(x => x.type === 'conversation.item.delete'); assert(deletion); assert.notEqual(deletion.event_id, old);
    await f.r.receive({ type: 'error', error: { event_id: old, code: 'late-error' } }); assert.equal((await f.store.journal.read()).operations['delete:1:rejected'].status, 'intent');
    await f.r.receive({ type: 'conversation.item.deleted', item_id: 'rejected' });
  } finally { await f.r.connection.close(); }
  const { state, event } = machine(); state.pending = { effectId: 'policy', safetyGeneration: 0 };
  state.engine.transaction = event({ kind: 'AdapterRequested', requestId: 'a', action: { kind: 'policy', input: { item: 'a', decision: 'accepted' } } });
  state.engine.requests = { a: { count: 1, bytes: 0, value: null, error: null, tolerant: false, timerToken: null } };
  state.engine.policies = [{ requestId: 'a', item: 'a', launched: true }, { requestId: 'b', item: 'b', decision: 'accepted' }];
  const result = reduceRealtime(state, event({ kind: 'JournalFailed', effectId: 'policy', requestId: 'a', reason: 'admission-refused', error: new api.VoiceAdmissionError('refused') }));
  assert(result.effects.some(x => x.kind === 'RunWork' && x.requestId === 'b')); assert(result.effects.some(x => x.kind === 'Reject' && x.requestId === 'a'));
});

test('Deepgram queued PCM and buffered tails honor capture revocation', async () => {
  const { createDeepgramStt } = await import('@operatorworks/switchboard/voice/deepgram');
  const held = deferred(); const entered = deferred(); const sent = []; let live = true;
  const stt = createDeepgramStt({ mode: 'nova-3', epoch: 1, captureStartSample: 0, confirmedRanges: [], now: () => 0, onPartial() {}, onTurn() {}, onSpeechStart() {}, onGap() {}, transport: { bufferedAmount: 0, close() {}, send(frame) { sent.push(frame); if (sent.length === 1) { entered.release(); return held.promise; } } } });
  const first = stt.capture(new Uint8Array(640), () => live); await entered.promise;
  const second = stt.capture(new Uint8Array(640), () => live).then(() => 'sent', () => 'refused'); live = false; held.release(); await first; assert.equal(await second, 'refused'); assert.equal(sent.length, 1);
  live = true; await stt.capture(new Uint8Array(2), () => live); live = false; await stt.finalize(); assert.equal(sent.filter(x => x instanceof Uint8Array).length, 1);
});

test('active proof keeps recovered audio after the expired create timer', async () => {
  const s = new RealtimeScheduler(1); let delivered = 0; const f = makeRealtimeFixture({ clock: s.clock, onAudio: () => { delivered++; } }); await f.commit('a'); s.advance(2100); await s.releaseAll();
  try { await f.r.reconcileResponse({ ref: 'a', outcome: 'active', responseId: 'r' }); s.advance(1); await s.releaseAll(); await f.r.receive(audio); assert.equal(delivered, 1); } finally { await f.r.connection.close(); }
});

test('completion context retries a refused write and preserves successful replay evidence', async () => {
  const f = makeRealtimeFixture(); await f.r.connection.attach();
  await f.store.journal.transact(1, state => { state.connection = 'ready'; state.media = { rendererId: 'renderer', rendererLease: 1, mediaEpoch: 1, renderRate: 24000 }; return { state, events: [], value: null }; });
  try {
    f.transport.bufferedAmount = 300000; await assert.rejects(f.r.completeAtQuietBoundary('task', 1, 'done', true)); f.transport.bufferedAmount = 0;
    assert.equal(await f.r.completeAtQuietBoundary('task', 1, 'done', true), true); assert.equal(f.sent.filter(x => x.item?.id === 'result-task-1').length, 1);
    await f.created('completion-task-1'); await f.done(); assert.equal(await f.r.completeAtQuietBoundary('task', 1, 'done', true), true);
    assert.deepEqual((await f.store.journal.read()).operations['completion-context:1:task:1'].result, { sent: true }); assert.equal(f.sent.filter(x => x.item?.id === 'result-task-1').length, 1);
  } finally { await f.r.connection.close(); }
});

test('a duplicate prior commit cannot clear a newer identified speech barrier', async () => {
  const f = makeRealtimeFixture(); await f.commit('a'); await f.created('a'); await f.r.receive({ type: 'input_audio_buffer.speech_started', item_id: 'b' }); await f.r.receive({ type: 'input_audio_buffer.speech_stopped', item_id: 'b' });
  try { await f.commit('a'); await f.done(); assert.equal((await f.store.journal.read()).providerState.protocol.inputPending, true); assert.equal(f.sent.filter(x => x.type === 'response.create').length, 1); } finally { await f.r.connection.close(); }
});

test('provider expiry during committed readback preserves created and terminal recovery', async () => {
  for (const type of ['created', 'done']) {
    const s = new RealtimeScheduler(1); let delivered = 0; const f = makeRealtimeFixture({ clock: s.clock, onAudio: () => { delivered++; } }); await f.commit('a');
    if (type === 'done') { await f.created('a'); await f.r.connection.cancel(); }
    s.advance(1500); const entered = deferred(); const held = deferred(); const read = f.store.journal.read; let once = true;
    f.store.journal.read = async () => { const current = await read(); if (once && current.providerState.phase === (type === 'created' ? 'active' : 'idle')) { once = false; entered.release(); await held.promise; } return current; };
    const fact = type === 'created' ? f.created('a') : f.done('r', 'cancelled'); await entered.promise; s.advance(501); await s.releaseAll(); held.release();
    try { await fact; await s.checkpoint(); await f.r.connection.capture(new Uint8Array(2));
      if (type === 'created') { await f.r.receive(audio); assert.equal(delivered, 1); } else { await f.commit('b'); assert.equal(f.sent.filter(x => x.type === 'response.create').length, 2); }
    } finally { await f.r.connection.close(); }
  }
});

test('late cancel error after authoritative settlement cannot require reconciliation without a response identity', async () => {
  const s = new RealtimeScheduler(1); const f = makeRealtimeFixture({ clock: s.clock }); await f.commit('a'); await f.created('a'); await f.r.connection.cancel(); const cancel = f.sent.find(x => x.type === 'response.cancel'); s.advance(2100); await s.releaseAll();
  try { await f.r.reconcileResponse({ ref: 'a', outcome: 'settled' }); await f.done('r', 'cancelled'); await f.r.receive({ type: 'error', error: { event_id: cancel.event_id, code: 'response_cancel_not_active' } }); await f.commit('b'); assert.equal((await f.store.journal.read()).providerState.reconciliation.kind, 'clear'); assert.equal(f.sent.filter(x => x.type === 'response.create').length, 2); } finally { await f.r.connection.close(); }
});
