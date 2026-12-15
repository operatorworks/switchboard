import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { fixtureBuild } from './support/build.mjs';
import { Sandbox, text, alive } from './support/sandbox.mjs';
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
const end = (s) => text(join(s.singleOut(), '.end'));
const ok = async (s, task = 'fix', args = ['--model', 'sol'], options = {}) => {
  const r = await s.run(task, args, options);
  assert.equal(r.status, 0, r.stderr);
  return r;
};
test('Watchdogs.test_timeout_kills_the_whole_process_group', async (t) => {
  const s = new Sandbox(t, b);
  s.mode('claude', 'hang');
  const start = performance.now();
  const r = await s.run('design', [
    '--model',
    'fable',
    '--timeout',
    '2s',
    '--stall',
    '30s',
  ]);
  assert.equal(r.status, 124, r.stderr);
  assert(performance.now() - start < 20000);
  assert.match(end(s), /STOP/);
  assert.match(end(s), /reason=timeout/);
  assert.equal(s.jsonl('runs.jsonl')[0].result, 'timeout');
  await sleep(500);
  assert(!alive(+s.calls('claude')[0].PID));
  s.installStub(
    'git',
    '#!/bin/sh\ncase "$*" in *" status "*) sleep 10;; esac\nexec /usr/bin/git "$@"\n',
  );
  const attempts = s.jsonl('runs.jsonl').length;
  assert.equal(
    (await s.run('fix', ['--model', 'sol', '--timeout', '0.4s'])).status,
    124,
  );
  assert.equal(s.calls('codex').length, 0);
  assert.equal(s.jsonl('runs.jsonl').length, attempts);
});
test('Watchdogs.test_stall_kills_and_fails_over_without_a_limit_record', async (t) => {
  const s = new Sandbox(t, b);
  s.mode('claude', 'stall');
  const start = performance.now();
  await ok(s, 'design', ['--stall', '2s', '--timeout', '60s']);
  assert(performance.now() - start < 30000);
  assert.deepEqual(
    s.jsonl('runs.jsonl').map((r) => r.result),
    ['stall', 'ok'],
  );
  assert.deepEqual(
    s.calls().map((c) => c.cli),
    ['claude', 'codex'],
  );
  assert.deepEqual(s.jsonl('limits.jsonl'), []);
  assert(!existsSync(join(s.state, 'cooldown/claude.json')));
});
test('Watchdogs.test_git_activity_counts_as_progress', async (t) => {
  const s = new Sandbox(t, b);
  s.installStub(
    'codex',
    '#!/bin/sh\nfor i in 1 2 3 4 5; do sleep 1; echo x > "$PWD/f$i"; done\n',
  );
  await ok(s, 'fix', ['--model', 'sol', '--stall', '2s', '--timeout', '60s']);
  assert.equal(s.jsonl('runs.jsonl')[0].result, 'ok');
});
test('Watchdogs.test_test_shim_limits_test_commands_only', async (t) => {
  const s = new Sandbox(t, b);
  const shims = join(s.dir, 'shims');
  b.helpers.makeShims(shims, b.helpers.DEFAULT_SHIMS);
  for (const name of ['pytest', 'cargo'])
    s.installStub(name, '#!/bin/sh\nsleep 4\n');
  const env = {
    ...s.env,
    PATH: `${shims}:${s.env.PATH}`,
    AGENT_RUN_TEST_TIMEOUT: '1',
  };
  const go = (args) => {
    const start = performance.now();
    const r = spawnSync(args[0], args.slice(1), {
      env,
      timeout: 15000,
      stdio: 'ignore',
    });
    return [r.status, performance.now() - start];
  };
  let r = go(['pytest', '-q']);
  assert.equal(r[0], 124);
  assert(r[1] < 3500);
  assert.equal(go(['cargo', 'test'])[0], 124);
  r = go(['cargo', 'build']);
  assert.equal(r[0], 0);
  assert(r[1] > 3500);
});
test('Watchdogs.test_agents_get_the_shim_dir_first_on_path_and_a_timeout_rule_in_the_prompt', async (t) => {
  const s = new Sandbox(t, b);
  await ok(s, 'design', ['--model', 'fable']);
  const call = s.calls('claude')[0];
  assert.equal(call.PATH0, join(s.singleOut(), 'shims'));
  assert(existsSync(join(s.singleOut(), 'shims/pytest')));
  assert.match(text(call.file + '.stdin'), /timeout 900/);
});

test('TS.nested_shims_delegate_directly_to_the_real_command', (t) => {
  const s = new Sandbox(t, b);
  const dirs = ['inner', 'outer'].map((name) => join(s.dir, name));
  for (const dir of dirs) b.helpers.makeShims(dir, ['pytest']);
  s.installStub('pytest', '#!/bin/sh\nexit 0\n');
  s.installStub('timeout', '#!/bin/sh\nprintf "%s" "$5"\n');
  const r = spawnSync(join(dirs[0], 'pytest'), [], {
    env: { ...s.env, PATH: [...dirs, s.env.PATH].join(':') },
    encoding: 'utf8',
  });
  assert.equal(r.status, 0);
  assert.equal(r.stdout, join(s.bin, 'pytest'));
});

test('TS.deadline_during_group_drain_preserves_the_native_status', async (t) => {
  for (const code of [0, 3]) {
    const s = new Sandbox(t, b);
    s.stubScript('codex', `(trap '' TERM; touch "$STUB_DIR/armed"; exec sleep 15) &
while [ ! -f "$STUB_DIR/armed" ]; do sleep 0.02; done
exit ${code}
`);
    const result = await s.run('fix', ['--model', 'sol', '--timeout', '2s']);
    assert.equal(result.status, 124, result.stderr);
    const [row] = s.jsonl('runs.jsonl');
    assert.equal(row.exit_code, code);
    assert.equal(row.result, 'timeout');
    assert.match(end(s), /\nSTOP\nreason=timeout/);
  }
});
