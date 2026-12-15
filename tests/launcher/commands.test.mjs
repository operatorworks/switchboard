import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { fixtureBuild } from './support/build.mjs';
import { Sandbox } from './support/sandbox.mjs';
let b;
before(async () => {
  b = await fixtureBuild({ after() {} }, []);
});
after(() => rmSync(b.dir, { recursive: true, force: true }));
test('Commands.test_each_cli_gets_its_own_models_and_flag_order', async (t) => {
  const s = new Sandbox(t, b);
  for (const [task, alias] of [
    ['design', 'fable'],
    ['test-gen', 'sonnet'],
    ['research', 'astra'],
  ])
    assert.equal((await s.plan(task)).candidates[0].alias, alias);
  const cs = (await s.plan('design')).candidates;
  assert.deepEqual(cs[0].argv.slice(0, 4), [
    'claude',
    '--model',
    'claude-fable-5-2',
    '-p',
  ]);
  assert.deepEqual(cs[1].argv.slice(0, 4), [
    'codex',
    'exec',
    '-m',
    'gpt-6.2-astra',
  ]);
  const a = cs[2].argv;
  assert.equal(a[0], 'agy');
  for (const flag of ['--model', '--dangerously-skip-permissions'])
    assert(a.indexOf(flag) < a.indexOf('-p'));
  assert.equal(a.at(-2), '-p');
  for (const c of cs) assert.doesNotMatch(c.argv.join(' '), /grok|opencode/);
});
test('Commands.test_research_astra_uses_live_web_search_and_claude_is_read_only', async (t) => {
  const s = new Sandbox(t, b);
  const cs = (await s.plan('research')).candidates;
  assert(cs[0].argv.includes('web_search=live'));
  assert(cs[1].argv.includes('--allowedTools'));
  assert(!cs[1].argv.includes('--dangerously-skip-permissions'));
});
test('Commands.test_repo_override_wins_per_field_and_privacy_filters', async (t) => {
  const s = new Sandbox(t, b);
  s.override(
    '[task.implement]\norder=["astra","neon"]\nrotate=[]\ntimeout="7m"',
  );
  const p = await s.plan('implement');
  assert.deepEqual(
    p.candidates.map((c) => c.alias),
    ['astra', 'neon'],
  );
  assert.equal(p.timeout_s, 420);
  assert.equal((await s.plan('fix')).timeout_s, 3600);
  s.override('[privacy]\nallow=["codex"]');
  assert.deepEqual(
    (await s.plan('implement')).candidates.map((c) => c.alias),
    ['sol', 'astra'],
  );
  s.override('[privacy]\nallow=["none"]');
  assert.deepEqual((await s.plan('implement')).candidates, []);
});
test('Commands.test_cross_review_skips_the_writers_cli', async (t) => {
  const s = new Sandbox(t, b);
  for (const [writer, want] of [
    ['astra', ['fable', 'neon']],
    ['fable', ['astra', 'neon']],
  ])
    assert.deepEqual(
      (await s.plan('cross-review', ['--writer', writer])).candidates.map(
        (c) => c.alias,
      ),
      want,
    );
});
test('Commands.test_every_run_has_a_timeout_and_a_stall_limit', async (t) => {
  const s = new Sandbox(t, b);
  for (const task of ['research', 'implement', 'review', 'bulk-audit']) {
    const p = await s.plan(task, task === 'review' ? ['--seat', 'opus'] : []);
    assert(p.timeout_s > 0 && p.stall_s > 0);
  }
  assert.equal(
    (await s.run('implement', ['--timeout', '0s', '--dry-run'])).status,
    2,
  );
});
