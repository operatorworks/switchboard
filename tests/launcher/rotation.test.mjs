import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';

import { fixtureBuild } from './support/build.mjs';
import { Sandbox } from './support/sandbox.mjs';
let b;
before(async () => {
  b = await fixtureBuild({ after() {} }, [
    'config',
    'state',
    'limits',
    'shims',
    'environment',
    'run',
  ]);
});
after(() => rmSync(b.dir, { recursive: true, force: true }));
const ok = async (s, task = 'fix', args = ['--model', 'sol'], options = {}) => {
  const r = await s.run(task, args, options);
  assert.equal(r.status, 0, r.stderr);
  return r;
};
test('Rotation.test_implement_alternates_codex_and_agy_and_logs_every_attempt', async (t) => {
  const s = new Sandbox(t, b);
  for (let i = 0; i < 4; i++) await ok(s, 'implement', ['--bot', 'op']);
  assert.deepEqual(
    s.calls().map((c) => c.cli),
    ['codex', 'agy', 'codex', 'agy'],
  );
  const runs = s.jsonl('runs.jsonl');
  assert.deepEqual(
    runs.map((r) => r.cli),
    ['codex', 'agy', 'codex', 'agy'],
  );
  for (const key of [
    'ts',
    'bot',
    'task',
    'cli',
    'alias',
    'model',
    'repo',
    'run_id',
    'attempt',
    'exit_code',
    'duration_s',
    'result',
  ])
    assert(key in runs[0]);
  assert.deepEqual(
    [
      runs[0].bot,
      runs[0].task,
      runs[0].model,
      runs[0].result,
      runs[0].exit_code,
    ],
    ['op', 'implement', 'gpt-6.2-sol', 'ok', 0],
  );
  assert.equal(runs[1].model, 'gemini-4-neon-high');
  assert(!runs.some((r) => r.alias === 'astra'));
});
test('Rotation.test_fix_rotates_independently_of_implement', async (t) => {
  const s = new Sandbox(t, b);
  await ok(s, 'implement', []);
  await ok(s, 'fix', []);
  assert.deepEqual(
    s.calls().map((c) => c.cli),
    ['codex', 'codex'],
  );
});
