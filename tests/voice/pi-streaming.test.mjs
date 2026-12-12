import './fixtures/source-loader.mjs';
import './fixtures/offline.mjs';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { tmpdir } from 'node:os';
import test from 'node:test';
const stub = new URL('./fixtures/pi-sdk.mjs', import.meta.url).href;
const hook = registerHooks({ resolve(specifier, context, next) {
  if (specifier.startsWith('@earendil-works/')) return { url: stub, shortCircuit: true };
  return next(specifier, context);
} });
const { openPiHostSession } = await import('../../dist/host/pi/runtime.js');
const { createHostAgentDriver } = await import('../../dist/voice/index.js');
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
