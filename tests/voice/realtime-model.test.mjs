import './fixtures/source-loader.mjs';
import './fixtures/offline.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { initial, actions, step, invariant, key } from './fixtures/realtime-statechart.mjs';
const { makeRealtimeFixture } = await import('./fixtures/realtime.mjs');

function explore(mutation = '') {
  const start = performance.now(); const states = [initial(), initial(true)]; const index = new Map(states.map((s, i) => [key(s), i])); const edges = []; const parents = [null, null];
  for (let i = 0; i < states.length; i++) {
    assert(states.length <= 100000, `model ceiling: ${states.length} states, ${edges.length} edges`);
    assert(performance.now() - start < 15000, `model time budget: ${states.length} states, ${edges.length} edges`);
    for (const action of actions) {
      const result = step(states[i], action, mutation); if (!result) continue;
      try { invariant(states[i], action, result); } catch (error) {
        const trace = [action]; let p = i; while (parents[p]) { trace.unshift(parents[p].action); p = parents[p].from; }
        return { counterexample: trace, error };
      }
      const k = key(result.state); let target = index.get(k);
      if (target === undefined) { target = states.length; index.set(k, target); states.push(result.state); parents.push({ from: i, action }); }
      edges.push([i, target, action]);
    }
  }
  return { states, edges };
}
// Iterative Kosaraju avoids dependence on the JS recursion limit. Fair success
// means enabled journal/receipt/finish actions eventually run; failures/restarts
// and elapsed expiry are environment alternatives, not promised successes.
function fairComponents(states, edges) {
  const success = new Set(['created-late', 'plan', 'ack0', 'ack1', 'buffer-cleared', 'cancelled', 'finish0', 'finish1']);
  const out = states.map(() => []); const back = states.map(() => []);
  for (const [a, b, action] of edges) if (success.has(action)) { out[a].push(b); back[b].push(a); }
  const visited = new Set(); const order = [];
  for (let root = 0; root < states.length; root++) {
    if (visited.has(root)) continue;
    const stack = [[root, false]];
    while (stack.length) { const [id, end] = stack.pop(); if (end) { order.push(id); continue; } if (visited.has(id)) continue;
      visited.add(id); stack.push([id, true]); for (const next of out[id]) if (!visited.has(next)) stack.push([next, false]); }
  }
  const component = new Map(); const groups = [];
  for (const root of order.reverse()) {
    if (component.has(root)) continue; const members = []; const stack = [root]; const number = groups.length;
    while (stack.length) { const id = stack.pop(); if (component.has(id)) continue; component.set(id, number); members.push(id); stack.push(...back[id]); }
    groups.push(members);
  }
  let terminal = 0;
  for (let c = 0; c < groups.length; c++) if (groups[c].every(id => out[id].every(next => component.get(next) === c))) {
    terminal++;
    for (const id of groups[c]) assert(states[id].phase !== 'interrupting' || states[id].closed, 'fair receipt/commit/finish path stranded');
  }
  return { components: groups.length, terminal };
}

test('bounded independent Realtime statechart reaches fixpoint and has no fair stranded interrupt SCC', t => {
  const graph = explore(); assert.equal(graph.counterexample, undefined);
  const scc = fairComponents(graph.states, graph.edges);
  t.diagnostic(`states=${graph.states.length} edges=${graph.edges.length} SCCs=${scc.components} terminal=${scc.terminal}`);
});
for (const mutation of ['clear-fence', 'stale-scope', 'wrong-finish', 'first-truncate']) test(`statechart finds counterexample for ${mutation}`, t => {
  const result = explore(mutation); assert(result.counterexample, `undetected mutation ${mutation}`);
  t.diagnostic(result.counterexample.join(' -> '));
});

test('public adapter traces follow independent statechart edges in source and installed modes', async () => {
  const f = makeRealtimeFixture(); let model = initial();
  const take = action => { const result = step(model, action); assert(result, action); invariant(model, action, result); model = result.state; };
  for (let turn = 0; turn < 2; turn++) {
    take('input'); take('prepare'); await f.commit(`input${turn}`);
    assert.equal((await f.store.journal.read()).providerState.phase, model.phase);
    take('created'); await f.created(`input${turn}`, `r${turn}`);
    assert.equal((await f.store.journal.read()).providerState.phase, model.phase);
    take(`clear${turn}`); const plan = await f.r.connection.clear(`stop${turn}`); take('plan');
    assert.equal((await f.store.journal.read()).providerState.phase, model.phase); assert.equal(plan.targets.length, 0);
    take('cancelled'); await f.done(`r${turn}`, 'cancelled');
    take(`finish${turn}`); await f.r.connection.finishInterrupt(`stop${turn}`);
    assert.equal((await f.store.journal.read()).providerState.phase, model.phase);
  }
  take('close'); await f.r.connection.close(); assert(model.closed);
});

for (const sideband of [false, true]) test(`model matches two-generation supersession and exact receipts sideband=${sideband}`, async () => {
  const { addPlayback } = await import('./fixtures/tool.mjs');
  const f = makeRealtimeFixture({ mode: sideband ? 'sideband' : 'relay' }); let model = initial(sideband);
  const take = async (action, run) => {
    const result = step(model, action); assert(result, action); invariant(model, action, result); model = result.state; if (!run) return; await run();
    const actual = await f.store.journal.read();
    if (actual.providerState) assert.equal(actual.providerState.phase, model.phase, action);
  };
  for (let turn = 0; turn < 2; turn++) {
    await take('input'); await take('prepare', () => f.commit(`input${turn}`));
    await take('created', async () => {
      await f.created(`input${turn}`, `r${turn}`);
      if (sideband) await f.r.receive({ type: 'output_audio_buffer.started', response_id: `r${turn}` });
    });
    await take('render', async () => {
      if (!turn) await addPlayback(f.store.journal);
      else await f.store.journal.transact(1, s => { s.generations.second = { ...s.generations.g, id: 'second', providerItem: 'second-item' }; return { state: s, events: [], value: null }; });
    });
    if (!turn) await take('done', () => f.done('r0'));
  }
  await take('clear0', () => f.r.connection.clear('first')); await take('plan');
  await take('clear1', () => f.r.connection.clear('second')); await take('plan');
  assert.equal(step(model, 'finish0'), null);
  await assert.rejects(f.r.connection.finishInterrupt('first'), /superseded/); assert.equal((await f.store.journal.read()).generations.g.retiredAt, null);
  await take('cancelled', () => f.done('r1', 'cancelled'));
  if (sideband) {
    assert.equal(step(model, 'buffer-drained'), null, 'stopped cannot acknowledge pending clear');
    await f.r.receive({ type: 'output_audio_buffer.stopped', response_id: 'r1' });
    assert.equal(step(model, 'finish1'), null);
    await take('buffer-cleared', () => f.r.receive({ type: 'output_audio_buffer.cleared', response_id: 'r1' }));
  } else {
    for (const [id, item] of [[0, 'item'], [1, 'second-item']]) {
      await f.r.connection.truncate(item, 0, 0);
      await take(`ack${id}`, () => f.r.receive({ type: 'conversation.item.truncated', item_id: item, content_index: 0, audio_end_ms: 0 }));
      if (!id) assert.equal(step(model, 'finish1'), null);
    }
  }
  await take('finish1', () => f.r.connection.finishInterrupt('second'));
  assert(Object.values((await f.store.journal.read()).generations).every(g => g.retiredAt !== null));
  await take('close', () => f.r.connection.close());
});

test('source reducer seam preserves inputs and terminal close clears permits waiters and PCM', async () => {
  const entry = import.meta.resolve('@operatorworks/switchboard/voice/openai-realtime');
  if (entry.endsWith('.ts')) {
    const { reduceRealtime } = await import(new URL('./machine.ts', entry));
    const { freshEngine } = await import(new URL('./engine-state.ts', entry));
    const state = { engine: freshEngine(), maxAudioBytes: 24000, phase: { kind: 'idle', waiting: null }, reconciliation: { kind: 'clear' }, safetyGeneration: 0,
      epoch: 1, fence: 1, incarnation: 'instance', providerTime: null, closed: false, capabilities: [], preparedProofs: [], pending: null, backlog: [], retainedBytes: 0, retainedCount: 0, audioBytes: 0 };
    const freeze = value => { if (value && typeof value === 'object') { Object.freeze(value); for (const v of Object.values(value)) freeze(v); } return value; };
    const event = freeze({ kind: 'LocalClose', requestId: 'close', sequence: 1, epoch: 1, fence: 1, time: { host: 1, elapsed: 1, provider: 1 } });
    freeze(state); const before = JSON.stringify(state); const result = reduceRealtime(state, event);
    assert.equal(JSON.stringify(state), before); assert.deepEqual(result, reduceRealtime(state, event));
    assert(result.state.closed); assert.equal(result.state.pending, null); assert.equal(result.state.audioBytes, 0);
    for (const field of ['capabilities', 'preparedProofs', 'backlog']) assert.equal(result.state[field].length, 0);
    for (const field of ['requests', 'writes', 'media', 'finishes', 'preparing', 'policies', 'toolLaunches']) assert.equal(Object.keys(result.state.engine[field]).length, 0);
    assert.deepEqual(reduceRealtime(result.state, { ...event, epoch: 0 }), { state: result.state, effects: [] });
  }
  // This part runs unchanged through the public packed exports as well.
  const timers = new Set(); const f = makeRealtimeFixture({ schedule: (_ms, cb) => { timers.add(cb); return () => timers.delete(cb); } });
  await f.commit('input'); await f.r.connection.close(); assert.equal(timers.size, 0);
  assert.throws(() => f.r.drained(2), /Invalid drain/); await assert.rejects(f.commit('late'));
});

test('late sideband response creation follows the model through exact clear evidence', async () => {
  const f = makeRealtimeFixture({ mode: 'sideband' }); let model = initial(true);
  const take = action => { const result = step(model, action); assert(result, action); invariant(model, action, result); model = result.state; return result.effects; };
  take('input'); take('prepare'); take('invoke'); await f.commit('input');
  take('clear0'); await f.r.connection.clear('stop'); take('plan');
  assert.deepEqual(take('created-late'), ['cancel', 'buffer-clear']); await f.created('input');
  take('cancelled'); await f.done('r', 'cancelled'); assert.equal(step(model, 'finish0'), null);
  take('buffer-cleared'); await f.r.receive({ type: 'output_audio_buffer.cleared', response_id: 'r' });
  take('finish0'); await f.r.connection.finishInterrupt('stop'); assert.equal((await f.store.journal.read()).providerState.phase, model.phase); await f.r.connection.close();
});

const recovery = await import('./fixtures/realtime-statechart.mjs');
function exploreRecovery(mutation = '') {
  const states = [recovery.recoveryInitial()]; const seen = new Set(states.map(key));
  for (let i = 0; i < states.length; i++) for (const action of recovery.recoveryActions) {
    const result = recovery.recoveryStep(states[i], action, mutation); if (!result) continue;
    try { recovery.recoveryInvariant(states[i], action, result); } catch (error) { return { error, action }; }
    if (!seen.has(key(result.state))) { seen.add(key(result.state)); states.push(result.state); }
    assert(states.length < 2000, 'bounded recovery chart');
  }
  return { states: states.length };
}
test('recovery statechart preserves response identity cancel intent and deadline ownership', t => {
  const result = exploreRecovery(); assert.equal(result.error, undefined); t.diagnostic(`recovery states=${result.states}`);
  for (const mutation of ['unbound-overflow', 'unowned-error', 'cancel-intent-loss', 'active-deadline', 'contradictory-proof']) assert(exploreRecovery(mutation).error, mutation);
});

function exploreAdmission(family, mutation = '') {
  const states = [recovery.admissionInitial(family)], seen = new Set(states.map(key)); let edges = 0;
  for (let i = 0; i < states.length; i++) for (const action of recovery.admissionActions) {
    const result = recovery.admissionStep(states[i], action, mutation); if (!result) continue;
    edges++;
    try { recovery.admissionInvariant(states[i], action, result); } catch (error) { return { error, action }; }
    if (!seen.has(key(result.state))) { seen.add(key(result.state)); states.push(result.state); }
    assert(states.length < 1000, 'bounded admission chart');
  }
  return { states: states.length, edges };
}
test('admission statecharts fence physical effects and require positive completion evidence', t => {
  for (const family of recovery.admissionFamilies) {
    const result = exploreAdmission(family); assert.equal(result.error, undefined); t.diagnostic(`${family} states=${result.states} edges=${result.edges}`);
  }
  for (const [family, mutations] of [
    ['safety', ['restamped-media', 'restamped-context', 'retained-credit']],
    ['capture', ['capture-unfenced', 'plan-unfenced']], ['policy', ['policy-window', 'asr-retained']],
    ['interrupt', ['unhydrated-replay', 'false-finish']], ['receipt', ['invalid-intent', 'error-overwrite', 'unknown-success']],
  ]) for (const mutation of mutations) assert(exploreAdmission(family, mutation).error, mutation);
});
