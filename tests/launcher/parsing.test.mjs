import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { fixtureBuild } from './support/build.mjs';
let b;
before(async () => {
  b = await fixtureBuild({ after() {} }, ['limits']);
});
after(() => rmSync(b.dir, { recursive: true, force: true }));
const now = new Date('2026-12-14T12:00:00Z');
const at = (s, n = now) =>
  b.helpers.parseReset(s, n)?.toISOString().slice(0, 16) ?? null;
test('Parsing.test_real_claude_message', () =>
  assert.equal(
    at(
      "You've hit your weekly limit · resets Nov 16, 4pm (UTC)",
      new Date('2026-11-15T12:00:00Z'),
    ),
    '2026-11-16T16:00',
  ));
test('Parsing.test_year_wraps_and_zones', (t) => {
  t.mock.method(Date.prototype, 'getTimezoneOffset', function () {
    return this.getUTCMonth() === 6 ? 240 : 300;
  });
  assert.equal(
    at('resets Jul 1, 2026 11:45pm', new Date('2026-07-01T03:30:00Z')),
    '2026-07-02T03:45',
  );
  assert.equal(
    at('resets Jan 2, 4pm (UTC)', new Date('2026-12-30T12:00:00Z')),
    '2027-01-02T16:00',
  );
  assert.equal(at('resets Dec 20, 7pm (America/New_York)'), '2026-12-21T00:00');
});
test('Parsing.test_other_shapes', () => {
  for (const [s, want] of [
    ['try again at Nov 22nd, 2026 3:45 PM', '2026-11-22T15:45'],
    ['limit reached; resets 2026-12-20T19:00:00Z', '2026-12-20T19:00'],
    ['retry in 2 hours 30 minutes', '2026-12-14T14:30'],
    ['resets 4pm (UTC)', '2026-12-14T16:00'],
    ['resets 9am (UTC)', '2026-12-15T09:00'],
    ['resets 0pm (UTC)', null],
    ['resets 13pm (UTC)', null],
    ['try again in 999999999999 days', null],
    ['something went wrong', null],
  ])
    assert.equal(at(s), want);
});
test('Parsing.test_agy_usage_picks_the_exhausted_window', () => {
  let s =
    'Gemini Models\tWeekly Limit Remaining\t42%\t2026-12-21T00:46:22Z\nGemini Models\tFive Hour Limit Remaining\t51%\t2026-12-15T02:20:09Z\nClaude and GPT models\tWeekly Limit Remaining\t100%\t\n';
  assert.equal(b.helpers.parseAgyUsage(s), null);
  s = s.replace('51%', '0%');
  assert.equal(
    b.helpers.parseAgyUsage(s).toISOString(),
    '2026-12-15T02:20:09.000Z',
  );
  assert.equal(
    b.helpers.parseAgyUsage(s.replace('42%', '0%')).toISOString(),
    '2026-12-21T00:46:22.000Z',
  );
  assert.equal(b.helpers.parseAgyUsage('nothing'), null);
});
