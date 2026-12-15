import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

import { fixtureBuild } from './support/build.mjs';
import { Sandbox, text } from './support/sandbox.mjs';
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
test('Guards.test_a_repo_subdirectory_still_picks_up_the_repos_privacy_override', async (t) => {
  const s = new Sandbox(t, b);
  s.override('[privacy]\nallow=["none"]');
  const sub = join(s.repo, 'sub/deep');
  mkdirSync(sub, { recursive: true });
  const out = join(s.dir, 'blocked');
  assert.equal(
    (await s.run('fix', ['--worktree'], { repo: sub, out })).status,
    78,
  );
  assert(!existsSync(join(out, 'worktree')));
  assert.equal(s.calls().length, 0);
});
test('Guards.test_review_seats_cannot_be_pinned_or_remapped_to_another_family', async (t) => {
  const s = new Sandbox(t, b);
  assert.equal(
    (await s.run('review', ['--seat', 'opus', '--model', 'neon'])).status,
    2,
  );
  assert.equal(s.calls().length, 0);
  s.override('[task.review.seats]\nopus="opus"');
  const invalid = await s.run('review', ['--seat', 'toString']);
  assert.equal(invalid.status, 2);
  assert.match(invalid.stderr, /seat/);
  assert.equal(s.calls().length, 0);
  const routing = join(s.dir, 'seatless.toml');
  writeFileSync(
    routing,
    '[alias.sol]\ncli="codex"\nmodel="gpt-6.2-sol"\n[task.review]\norder=["sol"]\n',
  );
  assert.equal(
    (await s.run('review', ['--routing', routing, '--dry-run'])).status,
    2,
  );
  s.override('[task.review.seats]\nopus="neon"');
  const r = await s.run('review', ['--seat', 'opus', '--dry-run']);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /own family/);
});
test('Guards.test_shim_names_are_validated_and_real_files_are_never_replaced', async (t) => {
  const s = new Sandbox(t, b);
  const victim = join(s.dir, 'victim');
  writeFileSync(victim, 'keep me\n');
  s.override(`[shims]
commands=["${victim}"]`);
  assert.equal((await s.run('fix', ['--dry-run'])).status, 2);
  assert.equal(text(victim), 'keep me\n');
  for (const bad of ['../x', 'a/b', '', 'agent-run-shim', '-x'])
    assert.throws(() => b.helpers.makeShims(join(s.dir, 'shims-x'), [bad]));
  const shims = join(s.dir, 'shims-y');
  mkdirSync(shims);
  writeFileSync(join(shims, 'pytest'), 'real file\n');
  assert.throws(() => b.helpers.makeShims(shims, ['pytest']));
  assert.equal(text(join(shims, 'pytest')), 'real file\n');
  const out = join(s.dir, 'collision');
  mkdirSync(join(out, 'shims/agent-run-shim'), { recursive: true });
  s.override('[shims]\ncommands=[]');
  assert.equal((await s.run('fix', [], { out })).status, 2);
});
test('Guards.test_test_timeout_must_be_positive', async (t) => {
  const s = new Sandbox(t, b);
  s.override('[defaults]\ntest_timeout=0');
  const r = await s.run('fix', ['--dry-run']);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /test_timeout/);
});
test('Guards.test_shim_covers_global_options_custom_commands_and_npm_run_test', async (t) => {
  const s = new Sandbox(t, b);
  const shims = join(s.dir, 'shims');
  b.helpers.makeShims(shims, [...b.helpers.DEFAULT_SHIMS, 'mytool']);
  for (const name of ['cargo', 'go', 'npm', 'mytool'])
    s.installStub(name, '#!/bin/sh\nsleep 3\n');
  const env = {
    ...s.env,
    PATH: `${shims}:${s.env.PATH}`,
    AGENT_RUN_TEST_TIMEOUT: '1',
  };
  const go = (args, more = {}) =>
    spawnSync(args[0], args.slice(1), {
      env: { ...env, ...more },
      timeout: 15000,
      stdio: 'ignore',
    }).status;
  for (const args of [
    ['cargo', '+nightly', 'test', '-q'],
    ['go', '-C', 'sub', 'test', './...'],
    ['npm', 'run', 'test:unit'],
  ])
    assert.equal(go(args), 124);
  assert.equal(go(['mytool', 'x']), 0);
  assert.equal(go(['mytool', 'x'], { AGENT_RUN_SHIM_WRAP: 'mytool' }), 124);
});
test('Guards.test_rejected_and_pinned_runs_do_not_use_up_a_rotation_slot', async (t) => {
  const s = new Sandbox(t, b);
  assert.equal((await s.run('implement', ['--timeout', 'soon'])).status, 2);
  await ok(s, 'implement', ['--model', 'sol']);
  await ok(s, 'implement', ['--model', 'sol']);
  await ok(s, 'implement', []);
  await ok(s, 'implement', []);
  assert.deepEqual(
    s.jsonl('runs.jsonl').map((r) => r.alias),
    ['sol', 'sol', 'sol', 'neon'],
  );
});
test('Guards.test_nested_override_tables_merge_per_key', async (_t) => {
  const base = b.helpers.parseRouting(text('src/launcher/assets/routing.toml'));
  const merged = b.helpers.mergeConfig(base, {
    task: { research: { extra: { neon: ['--effort', 'low'] } } },
  });
  assert.deepEqual(Object.keys(merged.task.research.extra).sort(), [
    'astra',
    'fable',
    'neon',
  ]);
});
test('Guards.test_cli_environment_overrides_are_scrubbed_per_cli', async (t) => {
  const s = new Sandbox(t, b);
  const env = {
    CLAUDECODE: '1',
    ANTHROPIC_BASE_URL: 'https://fixture.invalid',
    OPENAI_BASE_URL: 'https://other.invalid',
  };
  await ok(s, 'design', ['--model', 'fable'], { env });
  await ok(s, 'fix', ['--model', 'sol'], { env });
  const c = s.calls('claude')[0],
    d = s.calls('codex')[0];
  assert.equal(c.CLAUDECODE, '<unset>');
  assert.equal(c.ANTHROPIC_BASE_URL, '<unset>');
  assert.equal(d.OPENAI_BASE_URL, '<unset>');
});
test('Guards.test_tmux_checks_arguments_first_and_passes_resolved_dirs', async (t) => {
  const s = new Sandbox(t, b);
  s.installStub('tmux', text('tests/launcher/support/tmux_stub.sh'));
  assert.equal((await s.run('review', ['--tmux'])).status, 2);
  assert(!existsSync(join(s.stub, 'tmux.calls')));
  const xdg = join(s.dir, 'xdg');
  const r = await ok(s, 'fix', ['--tmux'], {
    env: {
      AGENT_RUN_STATE_DIR: '',
      XDG_STATE_HOME: xdg,
      XDG_CONFIG_HOME: 'relative-cfg',
    },
  });
  const info = JSON.parse(r.stdout);
  assert(info.out.startsWith(join(xdg, 'agent-run/runs')));
  const call = text(join(s.stub, 'tmux.calls'));
  assert(call.includes(`AGENT_RUN_STATE_DIR=${join(xdg, 'agent-run')}`));
  assert(call.includes(`--out ${info.out}`));
  assert(
    call.includes(`XDG_CONFIG_HOME=${join(process.cwd(), 'relative-cfg')}`),
  );
});
