import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { fixtureBuild } from './support/build.mjs';
import { Sandbox, text, FAR } from './support/sandbox.mjs';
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
test('Failover.test_limit_hit_fails_over_logs_and_sets_cooldown', async (t) => {
  const s = new Sandbox(t, b);
  s.mode('codex', 'limit', `You've hit your usage limit. Try again at ${FAR}`);
  await ok(s, 'implement', []);
  assert.deepEqual(
    s.calls().map((c) => c.cli),
    ['codex', 'agy'],
  );
  assert.deepEqual(
    s.jsonl('runs.jsonl').map((r) => r.result),
    ['limit', 'ok'],
  );
  const r = s.jsonl('limits.jsonl')[0];
  assert.equal(r.cli, 'codex');
  assert.equal(r.reset_at, FAR);
  assert.equal(r.reset_guess, false);
  assert.equal(
    JSON.parse(text(join(s.state, 'cooldown/codex.json'))).reset_at,
    FAR,
  );
});
test('Failover.test_limit_without_a_reset_time_guesses_and_says_so', async (t) => {
  const s = new Sandbox(t, b);
  s.mode('codex', 'limit', 'usage limit reached');
  await ok(s, 'implement', []);
  const row = s.jsonl('limits.jsonl')[0];
  assert.equal(row.reset_guess, true);
  const d = (Date.parse(row.reset_at) - Date.now()) / 1000;
  assert(d > 3000 && d < 3700);
});
test('Failover.test_agy_limit_takes_its_reset_from_agy_usage', async (t) => {
  const s = new Sandbox(t, b);
  await ok(s, 'implement', []);
  writeFileSync(
    join(s.stub, 'agy-usage.txt'),
    'Gemini Models\tWeekly Limit Remaining\t42%\t2099-02-01T00:00:00Z\nGemini Models\tFive Hour Limit Remaining\t0%\t2099-01-01T05:00:00Z\n',
  );
  s.mode('agy', 'limit', 'RESOURCE_EXHAUSTED: quota');
  await ok(s, 'implement', []);
  const r = s.jsonl('limits.jsonl')[0];
  assert.deepEqual(
    [r.cli, r.reset_at, r.reset_guess],
    ['agy', '2099-01-01T05:00:00Z', false],
  );
});
test('Failover.test_non_limit_failure_stops_without_failover', async (t) => {
  const s = new Sandbox(t, b);
  s.mode('codex', 'error');
  assert.equal((await s.run('implement')).status, 3);
  assert.deepEqual(
    s.calls().map((c) => c.cli),
    ['codex'],
  );
  assert.deepEqual(s.jsonl('limits.jsonl'), []);
  assert.deepEqual(end(s).split('\n').slice(0, 2), [
    'EXIT=3 CLI=codex MODEL=gpt-6.2-sol',
    'STOP',
  ]);
});
test('Failover.test_missing_cli_fails_over', async (t) => {
  const s = new Sandbox(t, b);
  rmSync(join(s.bin, 'codex'));
  await ok(s, 'implement', []);
  assert.deepEqual(
    s.jsonl('runs.jsonl').map((r) => r.result),
    ['missing', 'ok'],
  );
});
test('Failover.test_review_seat_never_falls_back_to_another_family', async (t) => {
  const s = new Sandbox(t, b);
  s.mode('codex', 'limit', `usage limit try again at ${FAR}`);
  assert.equal((await s.run('review', ['--seat', 'sol'])).status, 75);
  assert.deepEqual(
    s.calls().map((c) => c.cli),
    ['codex'],
  );
  assert.match(end(s), /BLOCKED/);
  assert.equal((await s.run('review')).status, 2);
});
test('Failover.test_pinned_model_does_not_fail_over', async (t) => {
  const s = new Sandbox(t, b);
  s.mode('codex', 'limit', `usage limit try again at ${FAR}`);
  assert.equal((await s.run('implement', ['--model', 'sol'])).status, 75);
  assert.deepEqual(
    s.calls().map((c) => c.cli),
    ['codex'],
  );
});
test('Failover.test_every_cli_in_cooldown_blocks_with_the_reset_time', async (t) => {
  const s = new Sandbox(t, b);
  await b.helpers.setCooldown(s.state, 'claude', new Date(FAR), {});
  assert.equal(
    (await s.run('review', ['--seat', 'opus', '--no-wait'])).status,
    75,
  );
  assert.equal(s.calls().length, 0);
  assert.match(end(s), new RegExp(`reset_at=${FAR}`));
});
test('Failover.test_wait_flag_sleeps_until_the_reset_then_runs', async (t) => {
  const s = new Sandbox(t, b);
  await b.helpers.setCooldown(
    s.state,
    'claude',
    new Date(Date.now() + 2500),
    {},
  );
  const start = performance.now();
  await ok(s, 'review', ['--seat', 'opus', '--wait']);
  assert(performance.now() - start > 900);
  assert.deepEqual(
    s.calls().map((c) => c.cli),
    ['claude'],
  );
  await ok(s, 'review', ['--seat', 'sol']);
});

test('Failover.test_cooldown_keeps_later_runs_off_the_exhausted_cli', async (t) => {
  const s = new Sandbox(t, b);
  s.mode('codex', 'limit', `usage limit, try again at ${FAR}`);
  await ok(s, 'implement', []);
  await ok(s, 'implement', []);
  assert.deepEqual(
    s.calls().map((c) => c.cli),
    ['codex', 'agy', 'agy'],
  );
  assert.equal(s.jsonl('limits.jsonl').length, 1);
});

test('TS.A task with failover disabled blocks on its primary cooldown', async (t) => {
  const s = new Sandbox(t, b);
  s.override('[task.fix]\norder=["sol","neon"]\nrotate=[]\nfailover=false\n');
  await b.helpers.setCooldown(s.state, 'codex', new Date(FAR), {});
  assert.equal((await s.run('fix', ['--no-wait'])).status, 75);
  assert.deepEqual(s.calls(), []);
  s.override('[task.fix]\nfailover=false\n');
  await b.helpers.nextCounter(s.state, 'fix');
  assert.equal((await s.run('fix', ['--no-wait'])).status, 0);
  assert.deepEqual(s.calls().map((call) => call.cli), ['agy']);
  assert.equal((await s.run('fix', ['--no-wait'])).status, 75);
  assert.equal(await b.helpers.nextCounter(s.state, 'fix', false), 2);
});

test('TS.usage_probe_timeout_persists_the_guessed_reset', async (t) => {
  const s = new Sandbox(t, b);
  s.installStub('agy', '#!/bin/sh\nif [ "$1" = usage ]; then exec sleep 12; fi\necho RESOURCE_EXHAUSTED >&2\nexit 1\n');
  assert.equal((await s.run('fix', ['--model', 'neon', '--timeout', '2s'])).status, 124);
  assert.equal(s.jsonl('runs.jsonl')[0].result, 'limit');
  assert.equal(s.jsonl('limits.jsonl')[0].reset_guess, true);
  assert.equal(JSON.parse(text(join(s.state, 'cooldown/agy.json'))).reset_at, s.jsonl('limits.jsonl')[0].reset_at);
});

test('TS.limit_journal_omits_a_credential_split_at_the_stdout_boundary', async (t) => {
  const s = new Sandbox(t, b);
  const canary = 'synthetic-private-suffix';
  const suffix = canary.slice(-8);
  const padded = ' usage limit reached'.padEnd(2048 - suffix.length);
  s.stubScript('codex', `printf '%s' '${canary}${padded}'\nexit 1\n`);
  assert.equal((await s.run('fix', ['--model', 'sol'], { env: { FIXTURE_TOKEN: canary } })).status, 75);
  const excerpt = s.jsonl('limits.jsonl')[0].matched_text;
  assert.match(excerpt, /usage limit/);
  assert(!excerpt.includes(suffix));
});

test('TS.limit_reset_at_the_stdout_boundary_survives_excerpt_redaction', async (t) => {
  const s = new Sandbox(t, b);
  const message = 'usage limit reached; try again at 2099-01-01T00:00:00Z'.padEnd(2048);
  s.stubScript('codex', `printf '%s' ' ${message}'\nexit 1\n`);
  assert.equal((await s.run('fix', ['--model', 'sol'])).status, 75);
  const [row] = s.jsonl('limits.jsonl');
  assert.equal(row.matched_text, '[REDACTED]');
  assert.equal(row.reset_at, '2099-01-01T00:00:00Z');
  assert.equal(row.reset_guess, false);
});
