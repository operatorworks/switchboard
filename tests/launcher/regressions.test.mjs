import { test, before, after } from 'node:test';
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join, relative } from 'node:path';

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
test('PassTwo.test_a_misspelled_key_is_an_error_not_a_silent_no_op', async (t) => {
  const s = new Sandbox(t, b);
  s.override('[privacy]\nalow=["none"]');
  const r = await s.run('fix', ['--dry-run']);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /alow/);
  assert.match(r.stderr, /.agents\/routing.toml/);
  s.override('[task.fix]\ntimout="5m"');
  assert.equal((await s.run('fix', ['--dry-run'])).status, 2);
});
test('PassTwo.test_broken_toml_names_the_file_instead_of_a_traceback', async (t) => {
  const s = new Sandbox(t, b);
  s.override('[privacy\n');
  const r = await s.run('fix', ['--dry-run']);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /.agents\/routing.toml/);
  assert.doesNotMatch(r.stderr, /Traceback/);
});
test('PassTwo.test_bad_values_fail_validation_before_anything_starts', async (t) => {
  for (const cfg of [
    '[limits]\ncodex="("',
    '[defaults]\nheartbeat="soon"',
    '[defaults]\ntest_timeout=0.5',
    '[shims]\nwrap_all="foo"',
    '[task.fix.extra]\nsol="x"',
    '[defaults]\nreset_guess=true',
  ]) {
    const s = new Sandbox(t, b);
    s.override(cfg);
    const r = await s.run('fix', ['--model', 'sol']);
    assert.equal(r.status, 2, r.stderr);
    assert.doesNotMatch(r.stderr, /Traceback/);
    assert.equal(s.calls().length, 0);
  }
});
test('PassTwo.test_a_subdirectory_override_can_narrow_but_never_widen_the_roots_privacy_rule', async (t) => {
  const s = new Sandbox(t, b);
  const sub = join(s.repo, 'sub');
  mkdirSync(sub);
  s.override('[privacy]\nallow=["none"]');
  s.override('[privacy]\nallow=["claude","codex","agy"]', sub);
  assert.equal((await s.run('fix', [], { repo: sub })).status, 78);
  assert.equal(s.calls().length, 0);
  s.override('[privacy]\nallow=["codex","agy"]');
  s.override('[privacy]\nallow=["codex","claude"]', sub);
  assert.deepEqual(
    [
      ...new Set(
        (await s.plan('fix', [], { repo: sub })).candidates.map((c) => c.cli),
      ),
    ],
    ['codex'],
  );
  s.override('[privacy]\nallow=["sol"]');
  s.override('[alias.sol]\nmodel="gpt-6.2-astra"', sub);
  assert.equal((await s.run('fix', [], { repo: sub })).status, 2);
  assert.equal(s.calls().length, 0);
});
test('PassTwo.test_the_stall_digest_sees_edits_from_a_subdirectory_and_inside_a_worktree_out_dir', async (t) => {
  const s = new Sandbox(t, b);
  const sub = join(s.repo, 'sub');
  mkdirSync(sub);
  writeFileSync(join(sub, 'b.txt'), '1\n');
  const digest = (cwd, skip) =>
    b.helpers.gitDigest(
      cwd,
      skip,
      '/usr/bin/git',
      b.helpers.discoveryEnv(s.env),
    );
  const d = await digest(sub);
  writeFileSync(join(sub, 'b.txt'), '22222\n');
  assert.notEqual(await digest(sub), d);
  const out = join(s.dir, 'out');
  mkdirSync(out);
  const wt = join(out, 'worktree');
  s.git(['-C', s.repo, 'worktree', 'add', '-q', '--detach', wt]);
  const w = await digest(wt, out);
  writeFileSync(join(wt, 'new.txt'), 'x');
  assert.notEqual(await digest(wt, out), w);
  const inner = join(s.repo, 'outdir');
  mkdirSync(inner);
  const d2 = await digest(s.repo, inner);
  writeFileSync(join(inner, 'run.log'), 'noise');
  assert.equal(await digest(s.repo, inner), d2);
});
test('PassTwo.test_background_children_of_a_cli_that_exits_normally_are_reaped', async (t) => {
  const s = new Sandbox(t, b);
  s.stubScript('codex', 'sleep 30 &\necho $! > "$STUB_DIR/bg.pid"\nexit 0\n');
  await ok(s);
  const pid = +text(join(s.stub, 'bg.pid'));
  assert(await s.waitFor(() => !alive(pid), 5));
});
test('PassTwo.test_a_second_sigterm_during_teardown_does_not_skip_the_sigkill', async (t) => {
  const s = new Sandbox(t, b);
  s.stubScript(
    'codex',
    `sh -c 'trap "" TERM; echo $$ > "$STUB_DIR/orphan.pid"; sleep 30' &
sleep 60
`,
  );
  const p = s.start('fix', ['--model', 'sol'], { out: join(s.dir, 'dbl') });
  assert(await s.waitFor(() => existsSync(join(s.stub, 'orphan.pid'))));
  const pid = +text(join(s.stub, 'orphan.pid'));
  p.kill('SIGTERM');
  await sleep(500);
  p.kill('SIGTERM');
  assert.equal((await p.result).status, 143);
  assert(!alive(pid));
});
test('PassTwo.test_tmux_clears_a_stale_end_and_hands_over_an_absolute_routing_path', async (t) => {
  const s = new Sandbox(t, b);
  s.installStub('tmux', text('tests/launcher/support/tmux_stub.sh'));
  const routing = join(s.dir, 'r.toml');
  copyFileSync('src/launcher/assets/routing.toml', routing);
  const out = join(s.dir, 'tmuxout');
  mkdirSync(out);
  writeFileSync(join(out, '.end'), 'EXIT=0 CLI=x MODEL=y\nDONE\n');
  await ok(s, 'fix', ['--tmux'], {
    out,
    env: { AGENT_RUN_ROUTING: relative(process.cwd(), routing) },
  });
  assert(!existsSync(join(out, '.end')));
  assert(
    text(join(s.stub, 'tmux.calls')).includes(`AGENT_RUN_ROUTING=${routing}`),
  );
});
test('PassTwo.test_a_bad_argument_with_an_explicit_out_still_leaves_an_end_file', async (t) => {
  const s = new Sandbox(t, b);
  const out = join(s.dir, 'o2');
  assert.equal((await s.run('fix', ['--model', 'nope'], { out })).status, 2);
  assert.match(text(join(out, '.end')), /^EXIT=2 .*\nSTOP/);
  const dashed = spawnSync(process.execPath, s.command('fix', ['--model', 'nope', '--out=-report']), {
    cwd: s.dir,
    env: s.env,
  });
  assert.equal(dashed.status, 2);
  assert.match(text(join(s.dir, '-report/.end')), /^EXIT=2 .*\nSTOP/);
  const ignored = join(s.dir, 'ignored');
  assert.equal((await s.run('fix', ['--', '--out', ignored])).status, 2);
  assert(!existsSync(ignored));
  assert.equal((await s.run('fix', ['--prompt', '--out', ignored])).status, 2);
  assert.match(text(join(ignored, '.end')), /^EXIT=2 /);
  assert.equal(
    (await s.run('fix', ['--model', '--dry-run'], { out: join(s.dir, 'dry') }))
      .status,
    2,
  );
  assert(!existsSync(join(s.dir, 'dry')));
  assert.match((await s.run('fix', ['--cli', ''])).stderr, /agent-run:/);
  assert.equal(
    (await s.run('fix', ['--prompt=--version', '--model', 'sol'])).status,
    0,
  );
  assert.equal(s.calls('codex').length, 1);
});
test('PassTwo.test_a_reused_out_dir_shows_only_this_runs_artifacts', async (t) => {
  const s = new Sandbox(t, b);
  const out = join(s.dir, 'reuse');
  mkdirSync(out);
  writeFileSync(join(out, 'last.md'), 'stale answer\n');
  writeFileSync(join(out, 'run.2026.notes'), 'keep');
  writeFileSync(join(out, 'run.1.sol.log'), 'stale\n');
  await ok(s, 'fix', ['--model', 'neon'], { out });
  assert(!existsSync(join(out, 'last.md')));
  assert(!existsSync(join(out, 'run.1.sol.log')));
  assert.equal(text(join(out, 'run.2026.notes')), 'keep');
  assert(existsSync(join(out, 'run.1.neon.log')));
});
test('PassTwo.test_a_cli_failing_with_one_of_our_own_exit_codes_is_reported_as_stop', async (t) => {
  const s = new Sandbox(t, b);
  s.mode('codex', 'exit2');
  assert.equal((await s.run('fix', ['--model', 'sol'])).status, 1);
  assert.match(end(s), /cli_exit=2/);
});
test('PassTwo.test_flag_filters_that_empty_the_list_are_usage_errors_not_privacy_blocks', async (t) => {
  const s = new Sandbox(t, b);
  assert.equal(
    (await s.run('review', ['--seat', 'opus', '--cli', 'codex'])).status,
    2,
  );
  assert.equal(s.calls().length, 0);
});
test('PassTwo.test_a_limit_message_before_a_long_stderr_is_still_found', async (t) => {
  const s = new Sandbox(t, b);
  s.mode(
    'codex',
    'longlimit',
    'ERROR: usage limit reached. try again in 2 hours',
  );
  const r = await s.run('fix', ['--model', 'sol']);
  assert.equal(r.status, 75, r.stderr);
  assert.equal(s.jsonl('limits.jsonl').length, 1);
  rmSync(join(s.state, 'cooldown/codex.json'));
  s.stubScript(
    'codex',
    'printf "usage limit reached"; head -c 2029 /dev/zero | tr "\\000" x; exit 1\n',
  );
  assert.equal((await s.run('fix', ['--model', 'sol'])).status, 75);
});
test('PassTwo.test_the_shim_script_path_is_never_overwritten_in_a_reused_out_dir', async (t) => {
  const s = new Sandbox(t, b);
  const out = join(s.dir, 'o3');
  mkdirSync(join(out, 'shims'), { recursive: true });
  const mine = join(out, 'shims/agent-run-shim');
  writeFileSync(mine, 'mine\n');
  assert.equal((await s.run('fix', ['--model', 'sol'], { out })).status, 2);
  assert.equal(text(mine), 'mine\n');
  assert.equal(s.calls().length, 0);
});
test('PassTwo.test_a_seat_must_run_its_own_model_even_inside_its_own_cli', async (t) => {
  const s = new Sandbox(t, b);
  s.override('[task.review.seats]\nsol="astra"');
  const r = await s.run('review', ['--seat', 'sol', '--dry-run']);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /own model/);
});
test('PassTwo.test_an_override_that_changes_order_must_say_what_to_do_about_rotate', async (t) => {
  const s = new Sandbox(t, b);
  s.override('[task.fix]\norder=["astra"]');
  const r = await s.run('fix', ['--dry-run']);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /rotate = \[\]/);
  s.override('[task.fix]\norder=["astra"]\nrotate=[]');
  await s.plan('fix');
});
