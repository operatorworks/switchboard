import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';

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
test('Environment.test_markers_scrub_and_apm_flag', async (t) => {
  const s = new Sandbox(t, b);
  const env = {
    CLAUDE_CODE_OAUTH_TOKEN: 't',
    ANTHROPIC_API_KEY: 'k',
    OPENAI_API_KEY: 'o',
    ANTHROPIC_DEFAULT_SONNET_MODEL: 'override',
  };
  const out = join(s.dir, 'out1');
  await ok(s, 'design', ['--model', 'fable', '--timeout', '123s'], {
    env,
    out,
  });
  const c = s.calls('claude')[0];
  assert.equal(c.AGENT_RUN, '1');
  assert.equal(c.AGENT_RUN_ID, s.jsonl('runs.jsonl')[0].run_id);
  assert.match(text(join(out, 'STATUS.md')), new RegExp(c.AGENT_RUN_ID));
  assert.equal(c.AGENT_RUN_EXPECTED_SECONDS, '123');
  assert.equal(c.AGENT_RUN_CLI, 'claude');
  assert.equal(c.AGENT_BOT, 'testbot');
  assert.equal(c.DD_INSTRUMENT_SERVICE_WITH_APM, 'false');
  assert.equal(c.CLAUDE_CODE_OAUTH_TOKEN, '<unset>');
  assert.equal(c.ANTHROPIC_DEFAULT_SONNET_MODEL, '<unset>');
  assert.equal(c.ANTHROPIC_API_KEY, '<unset>');
  await ok(s, 'fix', ['--model', 'sol', '--timeout', '30d'], {
    env,
    out: join(s.dir, 'out2'),
  });
  const d = s.calls('codex')[0];
  assert.equal(d.AGENT_RUN, '1');
  assert.equal(d.AGENT_RUN_EXPECTED_SECONDS, '2592000');
  assert.equal(d.OPENAI_API_KEY, '<unset>');
  assert.equal(d.DD_INSTRUMENT_SERVICE_WITH_APM, 'false');
  assert.match(d.ARGV, /forced_login_method/);
});
test('Environment.test_default_expected_seconds_matches_the_tasks_timeout', async (t) => {
  const s = new Sandbox(t, b);
  await ok(s, 'implement', ['--model', 'sol']);
  assert.equal(s.calls('codex')[0].AGENT_RUN_EXPECTED_SECONDS, '5400');
});
test('Environment.test_prompt_reaches_claude_and_codex_on_stdin_and_agy_by_path', async (t) => {
  const s = new Sandbox(t, b);
  for (const [task, model] of [
    ['design', 'fable'],
    ['fix', 'sol'],
    ['fix', 'neon'],
  ])
    await ok(s, task, ['--model', model]);
  for (const c of s.calls())
    if (c.cli === 'agy') assert.match(c.ARGV, /prompt.md/);
    else assert.match(text(c.file + '.stdin'), /do the thing/);
});
test('Environment.test_worktree_runs_in_a_fresh_checkout', async (t) => {
  const s = new Sandbox(t, b);
  await ok(s, 'fix', ['--model', 'sol', '--worktree']);
  const wt = join(s.singleOut(), 'worktree');
  assert(existsSync(join(wt, '.git')));
  assert.equal(s.calls('codex')[0].CWD, wt);
});
