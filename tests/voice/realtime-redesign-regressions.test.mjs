import './fixtures/source-loader.mjs';
import './fixtures/offline.mjs';
import assert from 'node:assert/strict';
import { regressionTest } from './fixtures/realtime-regression-register.mjs';
const test = regressionTest(import.meta.url);
import { readFileSync, existsSync } from 'node:fs';
import { addPlayback } from './fixtures/tool.mjs';
import { makeSessionFixture } from './fixtures/session.mjs';
import { RealtimeScheduler, deferred } from './fixtures/realtime-scheduler.mjs';
const api = await import('@operatorworks/switchboard/voice');
const kit = await import('@operatorworks/switchboard/testkit');
const { makeRealtimeFixture } = await import('./fixtures/realtime.mjs');

function implementation(path) {
  const entry = import.meta.resolve('@operatorworks/switchboard/voice');
  return readFileSync(new URL(`./${path}.${entry.endsWith('.ts') ? 'ts' : 'js'}`, entry), 'utf8');
}

test('historical pure ACK, bounded identity ledgers and required budgets retain their public contracts', async () => {
  assert.equal(typeof api.applyVoicePlayedAck, 'function');
  const f = makeSessionFixture(api, kit); await f.session.open();
  const media = { rendererId: 'sink', rendererLease: 1, mediaEpoch: 1, renderRate: 24000 };
  await f.session.attachMedia(media); await addPlayback(f.store.journal, { issued: 24000, sourceSamples: 24000 });
  const state = await f.store.journal.read(); const ack = { ...media, generation: 'g', offset: 12000, status: 'playing', evidence: 'sample-rendered', clockDomain: 'sink', timestamp: 1000 };
  const first = api.applyVoicePlayedAck(structuredClone(state), ack, 1000); const second = api.applyVoicePlayedAck(structuredClone(state), ack, 1000);
  assert.deepEqual(first, second); assert.equal(state.generations.g.offset, 0); assert.equal(first.state.generations.g.offset, 12000);
  const q = new api.AudioQueue(24000, 2000, 96000); assert.equal(q.push(new Uint8Array(0)), false);
  let accepted = 0; while (q.push(new Uint8Array(2))) { accepted++; assert(accepted <= 4096); } assert(accepted > 0 && q.bytes < 96000);
  for (const key of Object.keys(state.settings.budgets)) assert.throws(() => makeSessionFixture(api, kit, { budgets: { [key]: undefined } }));
  for (const key of Object.keys(state.descriptor)) {
    const bad = { ...state.descriptor }; delete bad[key];
    assert.throws(() => api.initialVoiceState(bad, 1, 1000));
  }
  await f.store.journal.transact(1, s => { s.generationIds = Array.from({ length: 4096 }, (_, i) => `used${i}`); return { state: s, events: [], value: null }; });
  await assert.rejects(f.session.issuePlayback({ ...state.generations.g, id: 'fresh' }), /admission/);
  await f.session.close();
});

test('historical shared policy, typed ledger, fresh lane and public source boundaries remain structural contracts', () => {
  for (const file of ['session', 'playback', 'deepgram/stt', 'recovery']) assert.match(implementation(file), /voiceDefaults/);
  assert.match(implementation('openai-realtime/lane'), /freshLane/);
  assert.match(implementation('openai-realtime/replacement'), /fresh/);
  const session = implementation('session'); assert.doesNotMatch(session, /\.interrupt\(/);
  assert.match(implementation('records'), /responseKey/); assert.match(implementation('records'), /revokeUnusedGrants/);
  assert.match(implementation('playback'), /lowerTerminal/); assert.match(implementation('playback'), /conflictingTerminal/); assert.match(implementation('playback'), /resolvesTail/);
  assert.match(implementation('deepgram/aura'), /beginGroup/);
  assert.doesNotMatch(implementation('deepgram/aura'), /get sink\(/);
  const sourceRoot = new URL('../../', import.meta.url);
  if (existsSync(new URL('docs/architecture/boundaries.md', sourceRoot))) {
    assert.match(readFileSync(new URL('docs/architecture/boundaries.md', sourceRoot), 'utf8'), /voiceConversationSnapshot/);
  } else {
    const entry = import.meta.resolve('@operatorworks/switchboard/voice');
    assert.match(readFileSync(new URL('../../docs/architecture/boundaries.md', entry), 'utf8'), /voiceConversationSnapshot/);
  }
});

test('tool acknowledgement latency excludes a held continuation transport completion', async () => {
  const { realtimeEvidence } = await import('./fixtures/realtime-evidence.mjs'); const evidence = realtimeEvidence();
  const held = deferred(); const entered = deferred(); const f = makeRealtimeFixture();
  await f.commit('input'); await f.created('input'); await f.done();
  const send = f.transport.send; f.transport.send = raw => {
    const frame = JSON.parse(raw); evidence.sent(frame); send(raw);
    if (frame.type === 'response.create') { entered.release(); return held.promise; }
  };
  await f.r.deliverFunctionOutput('call', 'task', {});
  const ack = { type: 'conversation.item.added', item: { type: 'function_call_output', call_id: 'call' } };
  evidence.receive(ack, 7); const pending = f.r.receive(ack); await entered.promise;
  assert.equal(evidence.acknowledgedAt, 7); f.advance(1800); held.release(); await pending;
  assert.equal(evidence.acknowledgedAt, 7); await f.r.connection.close();
});

test('forward wall step conservatively requires reconciliation without create replay', async () => {
  let elapsed = 0; let wall = 1000; const f = makeRealtimeFixture({ clock: { now: () => elapsed, utc: () => wall } });
  await f.commit('input'); elapsed = 10; wall = 4000; await f.r.tick();
  assert.equal((await f.store.journal.read()).providerState.reconciliation.kind, 'required');
  assert.equal(f.sent.filter(frame => frame.type === 'response.create').length, 1);
  await f.r.tick(); assert.equal(f.sent.filter(frame => frame.type === 'response.create').length, 1); await f.r.connection.close();
});

for (const order of ['preparation-first', 'writer-first']) test(`preentry dual expiry has no effect in ${order} order`, async () => {
  const s = new RealtimeScheduler(1); const entered = deferred(); const held = deferred(); let f; let bridge;
  f = makeRealtimeFixture({ clock: s.clock, schedule: s.schedule, prepareResponse: async (turn, responseRef, scope) => {
    await bridge.grant({ requestRef: 'grant', turn, responseRef, epoch: 1, targets: ['agent'] }, scope);
    await f.r.insertGrantContext('grant', 'fixture context', scope);
  } });
  bridge = api.createVoiceToolBridge({ journal: f.store.journal, fence: 1, authorize: () => true, wait: p => p, execute: async () => ({ status: 'completed', effect: 'complete', result: null }) });
  const original = f.store.journal.withFence; f.store.journal.withFence = async (...args) => { entered.release(); await held.promise; return original(...args); };
  const pending = f.commit('input'); const failed = assert.rejects(pending); await entered.promise; s.time = 2100; s.wall += 2100;
  const timers = [...s.timers.entries()].filter(([, timer]) => timer.due <= s.time);
  assert(timers.length >= 2); if (order === 'writer-first') timers.reverse();
  for (const [id, timer] of timers) { s.timers.delete(id); timer.callback(); await s.checkpoint(); }
  held.release(); await failed; await s.checkpoint();
  const state = await f.store.journal.read(); assert.equal(f.sent.length, 0);
  assert.equal(state.operations['context:1:grant'].status, 'rejected'); assert.equal(state.operations['context:1:grant'].effect, 'none');
  assert.equal(state.operations['grant:grant'].result.revoked, true); assert(!f.gaps.includes('provider-operation-unknown'));
  await f.r.connection.close(); assert.equal(s.timers.size, 0);
});

test('public interruption retires drained and playing turns once and admits the next input', async () => {
  const s = new RealtimeScheduler(1); const f = makeSessionFixture(api, kit, { clock: s.clock });
  const rt = await import('@operatorworks/switchboard/voice/openai-realtime');
  const r = makeRealtimeFixture({ journal: f.store.journal, clock: s.clock, schedule: s.schedule });
  Object.assign(f.provider, r.r.connection); await f.session.open();
  const media = { rendererId: 'sink', rendererLease: 1, mediaEpoch: 1, renderRate: 24000 }; await f.session.attachMedia(media);
  for (const [id, status] of [['old', 'drained'], ['playing', 'playing']]) {
    await r.commit(id); await r.created(id, id); await r.done(id);
    await f.session.issuePlayback({ ...media, id, issued: 24000, sourceSamples: 24000, providerRate: 24000, offset: 0, status: 'playing', retiredAt: null, uncertain: false, providerItem: id, contentIndex: 0 });
    if (status === 'drained') await f.session.played({ ...media, generation: id, offset: 24000, status, evidence: 'sample-rendered', clockDomain: 'sink', timestamp: 1000 });
  }
  assert.equal(typeof rt.createRealtimeConnection, 'function');
  const command = f.session.command({ kind: 'interrupt-speech', operationId: 'stop', fence: 1, version: (await f.store.journal.read()).controlVersion });
  await s.checkpoint(); assert.equal(r.sent.filter(frame => frame.type === 'conversation.item.truncate').length, 1);
  await r.r.receive({ type: 'conversation.item.truncated', item_id: 'playing', content_index: 0, audio_end_ms: 0 }); assert.equal((await command).status, 'accepted');
  const before = await f.store.journal.read(); assert(Object.values(before.generations).every(g => g.retiredAt !== null));
  await r.r.connection.finishInterrupt('stop'); assert.deepEqual((await f.store.journal.read()).generations, before.generations);
  await r.commit('next'); assert.equal(r.sent.filter(frame => frame.type === 'response.create').length, 3); await f.session.close(); assert.equal(s.timers.size, 0);
});

test('traceability inventory has every round-4, triage, refinement and original-root source exactly once', async () => {
  const { regressionMap } = await import('./fixtures/realtime-regression-map.mjs');
  assert.equal(regressionMap.length, 255); assert.equal(new Set(regressionMap.map(row => row.source)).size, 255);
  for (const [prefix, count] of [['round4-', 13], ['TRIAGE.md#', 22], ['TRIAGE2.md#', 8], ['TRIAGE3.md#', 9], ['prior-roots.json#', 109], ['refinement#', 13], ['redesign-c1#', 39], ['redesign-c2#', 23], ['redesign-c3#', 16], ['redesign-m1#', 3]]) {
    assert.equal(regressionMap.filter(row => row.source.startsWith(prefix)).length, count, prefix);
  }
  const roots = ["ack-idempotency", "ack-predicates", "ack-reducer", "ack-rejection", "admission-fault-barrier", "ambiguous-tool-output", "asr-reordering", "attach-deadline", "attachment-conflict", "aura-coalescing", "aura-flush-settlement", "aura-groups", "aura-write-deadline", "blocked-epoch", "bound-sink-only", "browser-capture-epoch", "browser-generations", "call-disposition", "call-id-binding", "capture-bounds", "capture-entry-stamp", "capture-receipt-gate", "capture-source", "capture-window-overlap", "closed-tick", "completion-origin", "control-version", "delete-promotion", "durable-tool-eligibility", "echo-fixture", "effect-observation-order", "empty-pi-text", "empty-queues", "envelope-budget", "explicit-aura-epoch", "failed-reconcile", "fenced-write-entry", "function-output-continuation", "generation-registers-rejected", "grant-response-ref", "grant-turn-binding", "input-priority", "inspection-eligibility", "interrupt-barrier", "interrupt-cutoff", "interrupt-retirement", "issued-progress", "lane-constructor", "last-quantum-echo", "late-drain-certainty", "latest-cutoff", "listening-state", "loss-close-failure", "loss-epoch", "native-outcomes", "nova-cap-tail", "nova-finalize-timeout", "nova-range", "observation-preservation", "operation-namespaces", "overflow-delete", "parser-blocks", "parser-fence-length", "parser-line-boundary", "pi-abort-finalization", "pi-emission-path", "pi-failure-boundary", "pi-malformed-stream", "pi-text-bound", "policy-defaults", "provider-cleanup", "provider-event-bound", "public-test-imports", "realtime-admission", "realtime-epoch-replacement", "reconnect-grace", "recovered-audio-fence", "recovery-policy", "renderer-oracle", "renderer-rate", "replay-privacy", "required-budgets", "response-ack-deadline", "response-receipts", "response-recovery", "retired-acks", "retired-reservations", "revision-restart-rejected", "semantic-receipts", "settlement-notification", "short-burst-ack", "single-interrupt", "snapshot-peer-doc", "speech-clear-race", "store-failure-owner", "stt-finalize-race", "stt-resume", "stt-write-unknown", "stt-writer", "tool-expiry", "tool-followup", "truncate-current-only", "tts-setup-independent", "typed-ledger", "voice-matrix", "voice-single-terminal", "waiting-asr", "webrtc-mute", "webrtc-output-owner"];
  const expected = [...roots.map(root => `prior-roots.json#${root}`), ...['refinement#'].flatMap(prefix => regressionMap.filter(r => r.source.startsWith(prefix)).map(r => r.source))];
  for (const [file, count] of [['round4-opus.json', 1], ['round4-sol.json', 7], ['round4-agy.json', 5]]) for (let i = 0; i < count; i++) expected.push(`${file}#${i}`);
  for (const [file, count] of [['TRIAGE.md', 22], ['TRIAGE2.md', 8], ['TRIAGE3.md', 9]]) for (let i = 1; i <= count; i++) expected.push(`${file}#${i}`);
  assert.deepEqual(regressionMap.filter(row => !row.source.startsWith('redesign-c1#') && !row.source.startsWith('redesign-c2#') && !row.source.startsWith('redesign-c3#') && !row.source.startsWith('redesign-m1#')).map(row => row.source).sort(), expected.sort());
  const c1 = ["agy-0", "agy-1", "agy-10", "agy-11", "agy-12", "agy-13", "agy-2", "agy-3", "agy-4", "agy-5", "agy-6", "agy-7", "agy-8", "agy-9", "agy1-0", "agy1-1", "agy1-10", "agy1-11", "agy1-12", "agy1-13", "agy1-2", "agy1-3", "agy1-4", "agy1-5", "agy1-6", "agy1-7", "agy1-8", "agy1-9", "opus-0", "sol-0", "sol-1", "sol-2", "sol-3", "sol-4", "sol-5", "sol-6", "sol-7", "sol-8", "sol-9"];
  assert.deepEqual(regressionMap.filter(row => row.source.startsWith('redesign-c1#')).map(row => row.source.slice(12)).sort(), c1);
  const c2 = ['opus1-0', 'opus1-1', 'opus2-0', ...Array.from({ length: 11 }, (_, i) => `sol-${i}`), ...Array.from({ length: 9 }, (_, i) => `agy-${i}`)];
  assert.deepEqual(regressionMap.filter(row => row.source.startsWith('redesign-c2#')).map(row => row.source.slice(12)).sort(), c2.sort());
  for (const row of regressionMap) { assert(row.cases.length > 0); assert(!row.cases.some(c => /^(?:GAP|SKIP)$/.test(c.test))); }
  assert.deepEqual(regressionMap.filter(row => row.source.startsWith('redesign-m1#')).map(row => row.source.slice(12)).sort(), ['agy-4', 'sol-1', 'sol-2']);
  const c3 = ['opus1-0', 'opus2-0', ...Array.from({ length: 8 }, (_, i) => `sol-${i}`), ...Array.from({ length: 6 }, (_, i) => `agy-${i}`)];
  assert.deepEqual(regressionMap.filter(row => row.source.startsWith('redesign-c3#')).map(row => row.source.slice(12)).sort(), c3.sort());

  // Checkout-only inventory compares the independently maintained source plan;
  // installed mode uses the complete copied manifest and executes the same bodies.
  const plan = new URL('../../.agents/plans/realtime-adapter-redesign/04-regression-verification.md', import.meta.url);
  if (existsSync(plan)) {
    const source = readFileSync(plan, 'utf8');
    const roots = [...source.matchAll(/\| `([^`]+)` \((?:fixed|rejected)\) \| `H-/g)].map(m => m[1]).sort();
    assert.deepEqual(regressionMap.filter(r => r.source.startsWith('prior-roots')).map(r => r.source.split('#')[1]).sort(), roots);
  }
});

test('clear preempts created audio and captions while create completion remains held', async () => {
  const s = new RealtimeScheduler(1); const held = deferred(); const entered = deferred(); const callbacks = []; let f;
  f = makeRealtimeFixture({ clock: s.clock, schedule: s.schedule, transport: { bufferedAmount: 0, close() {}, send(raw) {
    if (JSON.parse(raw).type === 'response.create') { entered.release(); return held.promise; }
  } }, onAudio: () => callbacks.push('audio'), onCaption: () => callbacks.push('caption') });
  const pending = f.commit('input'); await entered.promise;
  const created = f.created('input');
  const audio = f.r.receive({ type: 'response.output_audio.delta', response_id: 'r', item_id: 'item', content_index: 0, delta: 'AAA=' });
  const caption = f.r.receive({ type: 'response.output_audio_transcript.delta', response_id: 'r', item_id: 'item', content_index: 0, delta: 'fixture' });
  const clear = f.r.connection.clear('stop'); held.release(); await Promise.all([pending, created, audio, caption, clear]);
  assert.deepEqual(callbacks, []); await f.created('input'); assert.deepEqual(callbacks, []);
  await f.r.connection.close(); assert.equal(s.timers.size, 0);
});

for (const mode of ['relay', 'sideband']) for (const failure of ['cancel', 'clear', 'truncate']) for (const restart of [false, true]) {
  test(`stale interruption supersession after ${mode} ${failure} failure restart=${restart}`, async () => {
    const s = new RealtimeScheduler(1); const f = makeRealtimeFixture({ mode, clock: s.clock, schedule: s.schedule });
    await f.commit('input'); await f.created('input'); await addPlayback(f.store.journal);
    if (mode === 'sideband') await f.r.receive({ type: 'output_audio_buffer.started', response_id: 'r' });
    const send = f.transport.send; let failed = false;
    f.transport.send = raw => {
      const frame = JSON.parse(raw); send(raw);
      if (!failed && frame.type === ({ cancel: 'response.cancel', clear: 'output_audio_buffer.clear', truncate: 'conversation.item.truncate' })[failure]) { failed = true; throw new Error('synthetic write failure'); }
    };
    await f.r.connection.clear('first').catch(() => {});
    await f.r.connection.truncate('item', 0, 0).catch(() => {});
    const oldFinish = f.r.connection.finishInterrupt('first'); const rejected = assert.rejects(oldFinish); await s.checkpoint();
    s.advance(2100); await s.releaseAll(); await rejected;
    let adapter = f.r;
    if (restart) {
      const recovered = makeRealtimeFixture({ mode, journal: f.store.journal, clock: s.clock, schedule: s.schedule }); adapter = recovered.r;
      await assert.rejects(adapter.connection.attach(), /reconciliation/);
    }
    // Late receipt alone cannot resolve outstanding response/cancel uncertainty.
    await adapter.receive({ type: 'conversation.item.truncated', item_id: 'item', content_index: 0, audio_end_ms: 0 });
    const plan = await adapter.connection.clear('second'); assert.deepEqual(plan.retirementIds, ['g']);
    await assert.rejects(adapter.connection.finishInterrupt('first'), /superseded/); assert.equal((await f.store.journal.read()).generations.g.retiredAt, null);
    await adapter.receive({ type: 'response.done', response: { id: 'r', status: 'cancelled' } });
    if (mode === 'sideband') await adapter.receive({ type: 'output_audio_buffer.cleared', response_id: 'r' });
    await adapter.connection.finishInterrupt('second'); const before = (await f.store.journal.read()).generations.g.retiredAt; assert.notEqual(before, null);
    await adapter.connection.finishInterrupt('second'); assert.equal((await f.store.journal.read()).generations.g.retiredAt, before);
    await adapter.connection.close(); await f.r.connection.close(); assert.equal(s.timers.size, 0);
  });
}

test('retirement ordering and eviction match the session host clock across wall correction', async () => {
  const s = new RealtimeScheduler(1); const session = makeSessionFixture(api, kit, { clock: s.clock });
  const hostClock = api.createVoiceHostClock(s.clock); s.wall = 41000;
  const f = makeRealtimeFixture({ journal: session.store.journal, clock: s.clock, hostClock, schedule: s.schedule });
  const neutral = makeSessionFixture(api, kit, { clock: { now: () => s.time, utc: () => 1000 + s.time } });
  await neutral.session.open();
  for (const journal of [session.store.journal, neutral.store.journal]) await journal.transact(1, state => {
    for (let i = 0; i < 66; i++) state.generations[`g${i}`] = { id: `g${i}`, rendererId: 'sink', rendererLease: 1, mediaEpoch: 1, renderRate: 24000,
      issued: 24, sourceSamples: 24, providerRate: 24000, offset: 24, status: 'drained', retiredAt: null, uncertain: false, providerItem: `item${i}`, contentIndex: 0 };
    return { state, events: [], value: null };
  });
  s.wall = 1000; s.advance(10); await f.r.connection.clear('stop'); await f.r.connection.finishInterrupt('stop');
  await neutral.session.command({ kind: 'interrupt-speech', operationId: 'stop', fence: 1, version: (await neutral.store.journal.read()).controlVersion });
  const actual = await session.store.journal.read(); const expected = await neutral.store.journal.read();
  assert.equal(Object.keys(actual.generations).length, 64); assert.deepEqual(actual.generations, expected.generations); assert.deepEqual(actual.retiredEvidence, expected.retiredEvidence);
  s.advance(30001); const ack = { rendererId: 'sink', rendererLease: 1, mediaEpoch: 1, renderRate: 24000, generation: 'g65', offset: 24, status: 'drained', evidence: 'sample-rendered', clockDomain: 'sink', timestamp: 0 };
  await assert.rejects(session.store.journal.mergePlayedAck(1, ack, hostClock.now()));
  await f.r.connection.close(); await neutral.session.close();
});

test('consumed task inspection survives epoch retirement without admitting a second task', async () => {
  const { completeTool } = await import('./fixtures/tool.mjs'); const rt = await import('@operatorworks/switchboard/voice/openai-realtime');
  let result; let executions = 0; let bridge;
  const f = makeRealtimeFixture({ onTool: async call => { result = await bridge.invoke(call); } });
  bridge = api.createVoiceToolBridge({ journal: f.store.journal, fence: 1, authorize: () => true, wait: p => p,
    execute: async () => { executions++; return { status: 'completed', effect: 'complete', result: null }; } });
  await f.commit('input'); await bridge.grant({ requestRef: 'grant', turn: 'input', responseRef: 'response:1:input', epoch: 1, targets: ['agent'] }); await f.created('input');
  const args = { requestRef: 'grant', agentId: 'agent', request: 'work' };
  const call = { epoch: 1, responseId: 'r', callId: 'call', name: 'run_agent', status: 'completed', arguments: JSON.stringify(args) }; await completeTool(f.r, call);
  await f.store.journal.transact(1, state => { state.providerEpoch = 2; return { state, events: [], value: null }; });
  await rt.replaceRealtimeEpoch(f.store.journal, 1, { epoch: 2, oldConversationRetired: true });
  const inspected = await bridge.invoke({ ...call, callId: 'inspect-retired', arguments: JSON.stringify({ ...args, operationRef: result.id }) });
  assert.equal(inspected.id, result.id); assert.equal(executions, 1);
  await assert.rejects(bridge.grant({ requestRef: 'second', turn: 'input', responseRef: 'response:2:input', epoch: 2, targets: ['agent'] }));
  await assert.rejects(bridge.invoke({ ...call, callId: 'second-call' })); assert.equal(executions, 1); await f.r.connection.close();
});

test('semantic control receipt survives a higher owner fence without repeating its effect', async () => {
  const f = makeSessionFixture(api, kit); await f.session.open();
  const command = { kind: 'commit-input', operationId: 'input', fence: 1, version: (await f.store.journal.read()).controlVersion };
  const first = await f.session.command(command); assert.equal(first.status, 'accepted'); assert.equal(f.writes(), 1);
  await f.store.acquire(); const state = await f.store.journal.read();
  const restored = api.createVoiceSession({ descriptor: state.descriptor, fence: 2, journal: f.store.journal,
    strategy: { kind: 'cascade', model: 'synthetic', voice: 'synthetic', connect: async () => f.provider },
    captureRate: 16000, budgets: state.settings.budgets, aecQualified: false, clock: { now: () => 1000, utc: () => 1000 }, stopRenderer() {}, reconcile: async () => true });
  assert.deepEqual(await restored.command({ ...command, fence: 2, version: 999 }), first); assert.equal(f.writes(), 1);
  await assert.rejects(f.session.command(command)); await restored.close();
});

test('late factories and stalled attach cannot pass persisted deadlines and failed resume stays blocked', async () => {
  for (const stage of ['factory', 'attach']) {
    const s = new RealtimeScheduler(1); const held = deferred(); const entered = deferred(); let closed = 0;
    const f = makeSessionFixture(api, kit, { clock: s.clock, connect: stage === 'factory' ? async () => { entered.release(); await held.promise; } : undefined });
    f.provider.close = async () => { closed++; };
    if (stage === 'attach') f.provider.attach = async () => { entered.release(); await held.promise; };
    const pending = f.session.open(); const rejected = assert.rejects(pending); await entered.promise; s.advance(2100); await s.releaseAll(); await rejected;
    held.release(); await s.checkpoint(); assert.equal(closed, 1); assert.notEqual((await f.store.journal.read()).connection, 'ready');
    await f.session.close(); assert.equal(s.timers.size, 0);
  }
  let fail = false; const f = makeSessionFixture(api, kit, { connect: async () => { if (fail) throw new Error('synthetic factory failure'); } });
  await f.session.open(); f.store.failNext('before-commit'); await assert.rejects(f.session.command({ kind: 'mute', muted: true, operationId: 'mute', fence: 1, version: (await f.store.journal.read()).controlVersion }));
  fail = true; await assert.rejects(f.session.resume('manual'));
  assert(['opening', 'reconnecting'].includes((await f.store.journal.read()).connection));
  await assert.rejects(f.session.command({ kind: 'commit-input', operationId: 'missing', fence: 1, version: (await f.store.journal.read()).controlVersion })); assert.equal(f.writes(), 0);
  await f.session.close();
});
