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
test('direct provider interruption is fenced and bounded', async () => {
  const s = new RealtimeScheduler(1); const f = makeSessionFixture(api, kit, { clock: s.clock }); await f.session.open();
  const original = f.store.journal.transact; const held = deferred(); const entered = deferred(); let once = true;
  f.store.journal.transact = async (...args) => { const value = await original(...args); if (once) { once = false; entered.release(); await held.promise; } return value; };
  const command = f.session.command({ kind: 'interrupt-speech', operationId: 'stop', fence: 1, version: (await f.store.journal.read()).controlVersion });
  const observed = command.catch(e => e); await entered.promise; await f.store.acquire(); held.release(); await observed;
  assert.equal(f.writes(), 0);
  const g = makeSessionFixture(api, kit, { clock: s.clock }); await g.session.open(); const never = deferred(); g.provider.clear = () => never.promise;
  const bounded = g.session.command({ kind: 'interrupt-speech', operationId: 'stop', fence: 1, version: (await g.store.journal.read()).controlVersion });
  await s.checkpoint(); s.advance(2100); await s.releaseAll(); assert.equal((await bounded).status, 'outcome-unknown'); await g.session.close();
});

test('superseding session interrupt reuses frozen truncate evidence after a late played ACK', async () => {
  const { addPlayback } = await import('./fixtures/tool.mjs'); const s = new RealtimeScheduler(1); const f = makeSessionFixture(api, kit, { clock: s.clock });
  const r = makeRealtimeFixture({ journal: f.store.journal, clock: s.clock }); Object.assign(f.provider, r.r.connection); await f.session.open();
  await r.commit('input'); await r.created('input'); await addPlayback(f.store.journal);
  const issue = async id => f.session.command({ kind: 'interrupt-speech', operationId: id, fence: 1, version: (await f.store.journal.read()).controlVersion });
  const first = issue('first'); await s.checkpoint(); s.advance(2100); await s.releaseAll(); await first;
  await f.store.journal.transact(1, state => { state.generations.g.offset = 240; return { state, events: [], value: null }; });
  const second = issue('second'); await s.checkpoint(); await r.done('r', 'cancelled'); await r.r.receive({ type: 'conversation.item.truncated', item_id: 'item', content_index: 0, audio_end_ms: 0 });
  assert.equal((await second).status, 'accepted'); assert.equal(r.sent.filter(x => x.type === 'conversation.item.truncate').length, 1);
  assert.notEqual((await f.store.journal.read()).generations.g.retiredAt, null); await f.session.close();
});
