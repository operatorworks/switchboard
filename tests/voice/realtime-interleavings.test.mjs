import './fixtures/source-loader.mjs';
import './fixtures/offline.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { RealtimeScheduler, deferred, minimizeChoices } from './fixtures/realtime-scheduler.mjs';
const { makeRealtimeFixture } = await import('./fixtures/realtime.mjs');
const api = await import('@operatorworks/switchboard/voice');
const rt = await import('@operatorworks/switchboard/voice/openai-realtime');
const audio = id => ({ type: 'response.output_audio.delta', response_id: id, item_id: 'item', content_index: 0, delta: 'AAA=' });
const caption = id => ({ type: 'response.output_audio_transcript.delta', response_id: id, item_id: 'item', content_index: 0, delta: 'fixture' });
const boundaries = ['journal', 'writer', 'admission', 'completion', 'delivery', 'preparation'];

async function seedRun(seed, disabled = new Set()) {
  const s = new RealtimeScheduler(seed, disabled); let completion; let f; let bridge; let scope; let clear = false; let admitted = 0; let callbacks = 0;
  const pending = []; let holdJournal = true; let holdWriter = true; let synchronous = false;
  const observe = p => { const result = Promise.resolve(p).then(value => ({ value }), error => ({ error })); pending.push(result); return result; };
  f = makeRealtimeFixture({ clock: s.clock, schedule: s.schedule,
    prepareResponse: async (turn, responseRef, live) => {
      scope = live; await s.hold('release:preparation');
      await bridge.grant({ requestRef: 'grant', turn, responseRef, epoch: 1, targets: ['agent'] }, live);
      await f.r.insertGrantContext('grant', 'fixture context', live);
    },
    transport: { bufferedAmount: 0, close() {}, send(raw) {
      const frame = JSON.parse(raw); f.sent.push(frame);
      if (frame.item?.id === 'grant-grant') scope.assertActive();
      if (frame.type === 'response.create') {
        admitted++; assert.equal(clear, false, 'no create across clear ingress');
        if (seed % 4 === 0) { synchronous = true; observe(f.created('input')); synchronous = false; }
        if (seed % 4 === 2) { completion = deferred(); return completion.promise; }
        return s.hold('release:completion');
      }
    } },
    onAudio: () => { assert(!clear && !synchronous); callbacks++; if (seed % 4 === 1) { clear = true; observe(f.r.connection.clear('reentrant')); } },
    onCaption: () => { assert(!clear && !synchronous); callbacks++; },
  });
  bridge = api.createVoiceToolBridge({ journal: f.store.journal, fence: 1, authorize: () => true, wait: p => p, execute: async () => ({ status: 'completed', effect: 'complete', result: null }) });
  const tx = f.store.journal.transactGuarded; f.store.journal.transactGuarded = async (...args) => { if (holdJournal) { holdJournal = false; await s.hold('release:journal'); } return tx(...args); };
  const fence = f.store.journal.withFence; f.store.journal.withFence = async (...args) => { if (holdWriter) { holdWriter = false; await s.hold('release:writer'); } return fence(...args); };
  observe(f.commit('input')); await s.checkpoint();
  try {
    for (let choice = 0; choice < 128; choice++) {
      // All injected work has a stable identity. Stale and wrong-response frames
      // are real decoder/journal inputs, including while external work is held.
      const id = `provider:${choice}`;
      if (choice < 96) s.add(id, () => {
        switch (choice % 6) {
          case 0: observe(f.r.receive(audio(clear ? 'stale' : 'r'))); break;
          case 1: observe(f.r.receive(caption(clear ? 'stale' : 'r'))); break;
          case 2: observe(f.r.receive({ type: 'conversation.item.truncated', item_id: 'unrelated', content_index: 0, audio_end_ms: 0 })); break;
          case 3: if (admitted && !clear) observe(f.created('input')); else observe(f.r.receive({ type: 'session.updated' })); break;
          case 4: s.advance(1); observe(f.r.tick()); break;
          case 5: f.r.drained(0); break;
        }
      });
      else if (choice === 96) s.add('clear:ingress', () => { clear = true; observe(f.r.connection.clear('stop')); });
      else if (choice === 100) s.add('deadline:elapsed', () => s.advance(2100));
      else if (choice === 101 && completion) s.add('release:ambiguous-completion', () => completion.release());
      else if (choice === 104) s.add('scope:late', async () => { if (scope) await assert.rejects(bridge.grant({ requestRef: 'late', turn: 'input', responseRef: 'response:1:input', epoch: 1, targets: ['agent'] }, scope)); });
      else if (choice === 108) s.add('epoch:takeover', async () => {
        await f.store.journal.transact(1, state => { state.providerEpoch = 2; return { state, events: [], value: null }; });
        await rt.replaceRealtimeEpoch(f.store.journal, 1, { epoch: 2, oldConversationRetired: true });
      });
      else if (choice === 112) s.add('restart:attach', async () => {
        const epoch = (await f.store.journal.read()).providerEpoch;
        const recovered = makeRealtimeFixture({ journal: f.store.journal, epoch, clock: s.clock, schedule: s.schedule });
        try { await recovered.r.connection.attach(); } catch (error) { assert.match(error.message, /reconciliation/); }
        assert.equal(recovered.sent.filter(frame => frame.type === 'response.create').length, 0);
        await recovered.r.connection.close();
      });
      else if (choice === 124) s.add('close:terminal', async () => { clear = true; await f.r.connection.close(); });
      else s.add(`stale:${choice}`, () => { f.r.drained(0); });
      if (s.events.size) await s.choose();
      assert(admitted <= 1, 'one admitted current response');
      const state = await f.store.journal.read();
      assert.equal(state.operations['grant:late'], undefined);
      assert(s.timers.size < 32); assert(f.sent.length < 128); assert(callbacks <= 96);
    }
    await f.r.connection.close(); completion?.release(); await s.releaseAll(); await Promise.all(pending);
    assert.equal(s.timers.size, 0); assert.equal(s.events.size, 0);
    assert.throws(() => f.r.drained(2), /Invalid drain/);
    if (scope) assert.throws(() => scope.assertActive());
    const before = callbacks; await f.r.receive(audio('r')).catch(() => {}); assert.equal(callbacks, before);
    return s.trace.length;
  } catch (error) { await f.r.connection.close(); completion?.release(); await s.releaseAll(); await Promise.all(pending); throw s.diagnostic(error); }
}

test('seeded deterministic Realtime interleavings: 64 seeds by 128 enabled choices', { timeout: process.env.SWITCHBOARD_REALTIME_FUZZ_EXTENDED === '1' ? 600000 : 10000 }, async t => {
  const start = performance.now(); const count = process.env.SWITCHBOARD_REALTIME_FUZZ_EXTENDED === '1' ? 4096 : 64;
  let choices = 0; for (let seed = 1; seed <= count; seed++) {
    try { choices += await seedRun(seed); } catch (failure) {
      const disabled = await minimizeChoices(failure.trace ?? [], async removed => {
        try { await seedRun(seed, removed); return false; } catch (error) { return error.signature === failure.signature; }
      });
      await seedRun(seed, disabled);
      throw failure;
    }
  }
  if (count === 64) assert(performance.now() - start < 10000, 'CI fuzz budget exceeded');
  t.diagnostic(`seeds=${count} choices=${choices}`);
});

// Permute the R4 safety/receipt inputs at each real external boundary. In the
// admission family these calls reenter synchronously from send, before its
// completion promise exists. No transport defers physical admission.
const inputs = ['clear', 'created', 'expiry', 'takeover'];
for (const boundary of boundaries) for (let a = 0; a < inputs.length; a++) for (let b = a + 1; b < inputs.length; b++) {
  for (const order of [[inputs[a], inputs[b]], [inputs[b], inputs[a]]]) test(`R4 ${boundary}: ${order.join(' then ')}`, async () => {
    const s = new RealtimeScheduler(1); const entered = deferred(); const held = deferred(); const pending = [];
    let f; let stopped = false; let fired = false; let writes = 0;
    const observe = p => { pending.push(Promise.resolve(p).then(value => ({ value }), error => ({ error }))); };
    const apply = name => {
      if (name === 'clear') { stopped = true; observe(f.r.connection.clear('stop')); }
      if (name === 'created') observe(f.created('input'));
      if (name === 'expiry') { s.advance(2100); observe(f.r.tick()); }
      if (name === 'takeover') observe((async () => {
        await f.store.journal.transact(1, state => { state.providerEpoch = 2; return { state, events: [], value: null }; });
        await rt.replaceRealtimeEpoch(f.store.journal, 1, { epoch: 2, oldConversationRetired: true });
      })());
    };
    f = makeRealtimeFixture({ clock: s.clock, schedule: s.schedule,
      ...(boundary === 'preparation' ? { prepareResponse: async () => { entered.release(); await held.promise; } } : {}),
      transport: { bufferedAmount: 0, close() {}, send(raw) {
        if (JSON.parse(raw).type !== 'response.create') return;
        writes++;
        if (boundary === 'admission') { for (const name of order) apply(name); fired = true; entered.release(); }
        if (boundary === 'completion') { entered.release(); return held.promise; }
        if (boundary === 'delivery') entered.release();
      } }, onAudio: () => assert(!stopped), onCaption: () => assert(!stopped),
    });
    if (boundary === 'journal' || boundary === 'writer') {
      const method = boundary === 'journal' ? 'transactGuarded' : 'withFence'; const original = f.store.journal[method]; let once = true;
      f.store.journal[method] = async (...args) => { if (once) { once = false; entered.release(); await held.promise; } return original(...args); };
    }
    observe(f.commit('input')); await entered.promise;
    if (!fired) for (const name of order) { apply(name); await s.checkpoint(); }
    // Late old media is presented while the selected boundary remains held.
    observe(f.r.receive(audio('r'))); observe(f.r.receive(caption('r')));
    held.release(); await s.checkpoint(); await f.r.connection.close(); await Promise.all(pending);
    assert(writes <= 1); assert.equal(s.timers.size, 0);
  });
}

test('scheduler minimizes a failing choice trace by deterministic replay', async () => {
  const trace = ['provider:1', 'provider:2', 'stale:3', 'release:writer'].map(chosen => ({ chosen }));
  const disabled = await minimizeChoices(trace, async removed => !removed.has('provider:2'));
  assert.deepEqual([...disabled], ['provider:1', 'stale:3']);
});

// Keep the causal receipt at the head while varying safety ingress and the
// terminal's queue position. Every seed must finish under the newest owner.
test('seeded receipt retries preserve FIFO across superseding clears and terminal ingress', async () => {
  for (let seed = 1; seed <= 16; seed++) {
    const s = new RealtimeScheduler(seed); const f = makeRealtimeFixture({ clock: s.clock }); await f.commit('input');
    const entered = deferred(); const held = deferred(); const original = f.store.journal.transactGuarded; let once = true;
    f.store.journal.transactGuarded = async (...args) => { if (once) { once = false; entered.release(); await held.promise; } return original(...args); };
    const created = f.created('input'); await entered.promise; const pending = [created];
    const clearIds = seed % 2 ? ['first', 'second'] : ['second', 'first'];
    pending.push(f.r.connection.clear(clearIds[0]));
    s.add('terminal', () => { pending.push(f.done('r', 'cancelled')); });
    s.add('supersede', () => { pending.push(f.r.connection.clear(clearIds[1])); });
    await s.releaseAll(); held.release(); await Promise.all(pending);
    await f.r.connection.finishInterrupt(clearIds[1]);
    const state = await f.store.journal.read(); assert.equal(state.providerState.interruptPlan, null, `seed=${seed}`);
    assert.equal(state.operations['response:1:input'].result.status, 'cancelled'); await f.r.connection.close();
  }
});

test('seeded readback backlog schedules bind overflow and cancel errors to their response', async () => {
  for (let seed = 1; seed <= 16; seed++) {
    const s = new RealtimeScheduler(seed); const f = makeRealtimeFixture({ clock: s.clock, maxAudioBytes: 2 }); await f.commit('a'); await f.created('a');
    const entered = deferred(); const held = deferred(); const read = f.store.journal.read; let once = true; const pending = [];
    f.store.journal.read = async () => { const current = await read(); if (once && current.operations['realtime-receipt:1']?.result.acceptedMedia) { once = false; entered.release(); await held.promise; } return current; };
    pending.push(f.r.receive({ ...audio('r'), delta: 'AAAAAA==' })); await entered.promise;
    s.add('terminal', () => { pending.push(f.done('r', 'cancelled')); });
    s.add('cancel', () => { pending.push(f.r.connection.cancel()); });
    s.add('readback', () => held.release());
    await s.releaseAll(); await Promise.all(pending);
    await f.created('old', 'rogue'); const cancel = f.sent.find(x => x.response_id === 'rogue');
    await f.r.receive({ type: 'error', error: { code: 'response_cancel_not_active', event_id: cancel.event_id } });
    await f.commit('b'); assert.equal((await read()).providerState.reconciliation.kind, 'clear', `seed=${seed}`);
    assert.equal(f.sent.filter(x => x.type === 'response.create').length, 2, `seed=${seed}`); await f.r.connection.close();
  }
});

// C3: keep ingress identity while storage retries, and keep conversation facts
// behind policy even when independent callbacks request promotion.
test('seeded cancel and policy schedules preserve ingress fences and input priority', async () => {
  for (let seed = 1; seed <= 16; seed++) {
    const s = new RealtimeScheduler(seed); let stopped = false;
    const f = makeRealtimeFixture({ clock: s.clock, onAudio: () => assert(!stopped), stopRenderer: () => { stopped = true; } });
    await f.commit('a'); await f.created('a');
    const entered = deferred(), held = deferred(), transact = f.store.journal.transactGuarded; let once = true;
    f.store.journal.transactGuarded = async (...args) => { if (once) { once = false; entered.release(); await held.promise; } return transact(...args); };
    const pending = [f.r.receive(audio('r'))]; await entered.promise;
    s.add('queued-audio', () => { pending.push(f.r.receive(audio('r'))); });
    s.add('cancel-ingress', () => { pending.push(f.r.connection.cancel()); });
    await s.releaseAll(); held.release(); await Promise.all(pending); await f.r.connection.close();

    const policy = deferred(), committed = deferred();
    const g = makeRealtimeFixture({ clock: s.clock, admitInput: async item => { if (item === 'b') { committed.release(); return policy.promise; } return 'accepted'; } });
    await g.commit('a'); await g.created('a');
    await g.r.deliverFunctionOutput('call', 'operation', { result: 'ok' });
    const b = g.commit('b'); await committed.promise;
    s.add('terminal', () => g.done()); s.add('tick', () => g.r.tick());
    s.add('tool-receipt', () => g.r.reconcileFunctionOutput({ callId: 'call', delivered: true }));
    await s.releaseAll(); assert.equal(g.sent.filter(x => x.type === 'response.create').length, 1, `seed=${seed}`);
    policy.release(seed % 2 ? 'accepted' : 'overflow'); await b;
    if (!(seed % 2)) { assert.equal(g.sent.filter(x => x.type === 'response.create').length, 1); await g.r.receive({ type: 'conversation.item.deleted', item_id: 'b' }); }
    assert.equal(g.sent.filter(x => x.type === 'response.create').length, 2);
    assert.equal(g.sent.filter(x => x.type === 'response.create')[1].response.metadata.origin, seed % 2 ? 'input' : 'tool-result');
    await g.r.connection.close(); assert.equal(s.timers.size, 0);
  }
});
