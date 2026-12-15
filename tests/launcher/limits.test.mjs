import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, rmSync, writeFileSync } from 'node:fs';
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
test('LimitDetection.test_a_status_code_in_ordinary_output_is_not_a_usage_limit', async (t) => {
  const s = new Sandbox(t, b);
  s.mode('codex', 'noise');
  assert.equal((await s.run('implement')).status, 3);
  assert.deepEqual(
    s.calls().map((c) => c.cli),
    ['codex'],
  );
  assert.deepEqual(s.jsonl('limits.jsonl'), []);
  assert(!existsSync(join(s.state, 'cooldown')));
});
test('LimitDetection.test_a_pinned_run_that_hits_a_limit_reports_the_reset_in_end', async (t) => {
  const s = new Sandbox(t, b);
  s.mode('codex', 'limit', `usage limit try again at ${FAR}`);
  assert.equal((await s.run('fix', ['--model', 'sol'])).status, 75);
  assert.match(end(s), new RegExp(`reset_at=${FAR}`));
});
test('LimitDetection.test_cooldown_never_shortens_an_active_one', async (t) => {
  const s = new Sandbox(t, b);
  for (const date of ['2099-02-01', '2099-01-01'])
    assert.equal(
      (
        await b.helpers.setCooldown(s.state, 'codex', new Date(date), {})
      ).toISOString(),
      '2099-02-01T00:00:00.000Z',
    );
  assert.equal(
    b.helpers.readCooldown(s.state, 'codex').toISOString(),
    '2099-02-01T00:00:00.000Z',
  );
  assert.equal(
    (
      await b.helpers.setCooldown(s.state, 'codex', new Date('2099-03-01'), {})
    ).toISOString(),
    '2099-03-01T00:00:00.000Z',
  );
});
test('LimitDetection.test_reset_parsing_edge_cases', async (_t) => {
  const now = new Date('2026-12-14T12:00:00Z');
  const at = (s) => b.helpers.parseReset(s, now)?.toISOString().slice(0, 16);
  for (const [s, w] of [
    ['please try again in 45m', '2026-12-14T12:45'],
    [
      'Usage limit reached in your workspace. Try again in 2 hours.',
      '2026-12-14T14:00',
    ],
    [
      '2026-12-14T02:00:00Z ERROR: hit your weekly limit - resets Dec 20, 4pm (UTC)',
      '2026-12-20T16:00',
    ],
    [
      '2026-12-14T02:00:00Z quota; retry at 2026-12-14T20:30:00Z',
      '2026-12-14T20:30',
    ],
  ])
    assert.equal(at(s), w);
  assert.doesNotThrow(() =>
    b.helpers.parseReset(
      'resets Feb 29, 4pm (UTC)',
      new Date('2028-03-05T00:00:00Z'),
    ),
  );
  assert.equal(
    b.helpers.parseReset(
      'resets Feb 29, 4pm (UTC)',
      new Date('2028-03-05T00:00:00Z'),
    ),
    null,
  );
  assert.equal(
    b.helpers
      .parseAgyUsage(
        'Gemini Models\tFive Hour Limit Remaining\t0%\t2026-12-15T02:20:09\n',
      )
      .toISOString(),
    '2026-12-15T02:20:09.000Z',
  );
});
test('LimitDetection.test_agy_usage_is_asked_when_the_limit_message_has_only_a_past_timestamp', async (t) => {
  const s = new Sandbox(t, b);
  await ok(s, 'implement', []);
  writeFileSync(
    join(s.stub, 'agy-usage.txt'),
    'Gemini Models\tFive Hour Limit Remaining\t0%\t2099-01-01T05:00:00Z\n',
  );
  s.mode(
    'agy',
    'limit',
    '2026-01-01T00:00:00Z RESOURCE_EXHAUSTED: quota exceeded',
  );
  await ok(s, 'implement', []);
  const r = s.jsonl('limits.jsonl')[0];
  assert.deepEqual(
    [r.reset_at, r.reset_guess],
    ['2099-01-01T05:00:00Z', false],
  );
});
