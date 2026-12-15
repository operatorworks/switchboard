import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, rmSync } from 'node:fs';
import { fixtureBuild } from './support/build.mjs';
import { Sandbox } from './support/sandbox.mjs';
let b;
before(async () => {
  b = await fixtureBuild({ after() {} }, [
    'config',
    'routing',
    'commands',
    'environment',
  ]);
});
after(() => rmSync(b.dir, { recursive: true, force: true }));
test('RoutingFile.test_shipped_routing_obeys_the_hard_rules', () => {
  const cfg = JSON.parse(
    JSON.stringify(
      b.helpers.validateConfig(
        b.helpers.parseRouting(
          readFileSync('src/launcher/assets/routing.toml', 'utf8'),
        ),
      ),
    ),
  );
  assert.deepEqual(cfg.alias.fable, {
    cli: 'claude',
    model: 'claude-fable-5-2',
  });
  assert.deepEqual(cfg.alias.sol, { cli: 'codex', model: 'gpt-6.2-sol' });
  assert.deepEqual(cfg.alias.astra, { cli: 'codex', model: 'gpt-6.2-astra' });
  assert.deepEqual(cfg.alias.neon, { cli: 'agy', model: 'gemini-4-neon-high' });
  for (const a of ['opus', 'sonnet']) assert.equal(cfg.alias[a].cli, 'claude');
  assert.doesNotMatch(JSON.stringify(cfg), /grok|opencode/);
  assert.deepEqual(
    Object.keys(cfg.task).sort(),
    [
      'research',
      'cross-review',
      'design',
      'implement',
      'fix',
      'review',
      'test-gen',
      'bulk-audit',
      'write',
    ].sort(),
  );
  for (const t of ['implement', 'fix'])
    assert.deepEqual(cfg.task[t].rotate, ['sol', 'neon']);
  assert.deepEqual(cfg.task.review.seats, {
    opus: 'opus',
    sol: 'sol',
    agy: 'neon',
  });
  assert.equal(cfg.task.review.failover ?? false, false);
});
test('RoutingFile.test_model_through_the_wrong_cli_is_rejected', () => {
  const base = b.helpers.parseRouting(
    readFileSync('src/launcher/assets/routing.toml', 'utf8'),
  );
  for (const [cli, model] of [
    ['grok', 'grok-4.7'],
    ['opencode', 'gpt-6.2-sol'],
    ['codex', 'claude-fable-5-2'],
    ['agy', 'claude-opus-5-5-high'],
    ['claude', 'gpt-6.2-sol'],
    ['claude', 'gemini-4-neon-high'],
    ['agy', 'gpt-6.2-astra'],
  ])
    assert.throws(() =>
      b.helpers.validateConfig(
        b.helpers.mergeConfig(base, { alias: { x: { cli, model } } }),
      ),
    );
});
test('RoutingFile.test_repo_override_cannot_smuggle_a_forbidden_alias', async (t) => {
  const s = new Sandbox(t, b);
  s.override('[alias.neon]\ncli="opencode"\nmodel="gemini-4-neon-high"');
  const r = await s.run('implement', ['--dry-run']);
  assert.equal(r.status, 2);
  assert.equal(s.calls().length, 0);
});
