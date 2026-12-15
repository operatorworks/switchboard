import './fixtures/source-loader.mjs';
import './fixtures/offline.mjs';
import assert from 'node:assert/strict';
import { regressionTest } from './fixtures/realtime-regression-register.mjs';
const test = regressionTest(import.meta.url);
const { makeRealtimeFixture } = await import('./fixtures/realtime.mjs');

test('nullable provider error fields produce a provider gap', async () => {
  const f = makeRealtimeFixture(); await f.r.receive({ type: 'error', error: { type: 'server_error', message: 'failure', code: null, event_id: null } });
  assert.deepEqual(f.gaps, ['provider-error']); await f.r.connection.close();
});
