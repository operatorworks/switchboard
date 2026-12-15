import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  rmSync,
  symlinkSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fixtureBuild } from './support/build.mjs';
import { Sandbox, text } from './support/sandbox.mjs';
let b, checkout;
before(async () => {
  b = await fixtureBuild({ after() {} });
  checkout = join(b.dir, 'checkout');
  mkdirSync(join(checkout, 'dist/launcher'), { recursive: true });
  mkdirSync(join(checkout, 'bin'));
  mkdirSync(join(checkout, 'src/launcher'), { recursive: true });
  cpSync(join(b.dir, 'cli.js'), join(checkout, 'dist/launcher/cli.js'));
  cpSync('bin/agent-run', join(checkout, 'bin/agent-run'));
  cpSync('src/launcher/assets', join(checkout, 'src/launcher/assets'), {
    recursive: true,
  });
});
after(() => rmSync(b.dir, { recursive: true, force: true }));
function install(s, args = []) {
  return spawnSync(
    'sh',
    ['distribution/install.sh', '--from-checkout', checkout, ...args],
    {
      env: { PATH: `${s.bin}:/usr/bin:/bin`, HOME: s.home },
      encoding: 'utf8',
      timeout: 15000,
    },
  );
}
test('Installer.test_dry_run_changes_nothing_and_install_is_idempotent', (t) => {
  const s = new Sandbox(t, b);
  s.installStub('node', '#!/bin/sh\nexit 99\n');
  let r = install(s, ['--dry-run']);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(readdirSync(s.home), []);
  r = install(s);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(
    readlinkSync(join(s.home, '.local/bin/agent-run')),
    join(checkout, 'bin/agent-run'),
  );
  for (const p of [
    '.config/spark-agents/routing.toml',
    '.codex/astra.config.toml',
    '.local/shims/agy',
  ])
    assert(existsSync(join(s.home, p)));
  r = install(s);
  assert.match(r.stdout, /ok /);
  assert.doesNotMatch(r.stdout, /linked/);
});
test('Installer.test_codex_default_is_only_touched_on_request_and_only_the_stale_line', (t) => {
  const s = new Sandbox(t, b);
  const cfg = join(s.home, '.codex/config.toml');
  mkdirSync(join(s.home, '.codex'));
  const original =
    'array = [\n [1, 2],\n]\nmodel = "gpt-6.1-sol"\nmodel_reasoning_effort = "medium"\n[projects."/fixture"]\nmodel = "gpt-6.1-sol"';
  writeFileSync(cfg, original);
  assert.equal(install(s).status, 0);
  assert.equal(text(cfg), original);
  const before = statSync(cfg);
  assert.equal(install(s, ['--set-codex-default']).status, 0);
  assert.notEqual(statSync(cfg).ino, before.ino);
  assert.equal(statSync(cfg).mode, before.mode);
  assert.equal(text(cfg), original.replace('gpt-6.1-sol', 'gpt-6.2-sol'));
  assert.equal(text(cfg + '.bak-agent-run'), original);
});
test('Installer.test_a_multiline_value_that_looks_like_the_model_line_is_preserved', (t) => {
  const s = new Sandbox(t, b);
  const cfg = join(s.home, '.codex/config.toml');
  mkdirSync(join(s.home, '.codex'));
  writeFileSync(
    cfg,
    '# """\ninstructions = """\n\'\'\'\nmodel = "gpt-6.1-sol"\n"""\nmodel = "gpt-6.1-sol"\n',
  );
  assert.equal(install(s, ['--set-codex-default']).status, 0);
  assert.equal(
    text(cfg),
    '# """\ninstructions = """\n\'\'\'\nmodel = "gpt-6.1-sol"\n"""\nmodel = "gpt-6.2-sol"\n',
  );
});
test('Installer.test_a_symlink_that_only_starts_with_the_checkout_path_but_resolves_elsewhere_is_left_alone', (t) => {
  const s = new Sandbox(t, b);
  const target = join(s.home, '.local/bin/agent-run');
  mkdirSync(join(s.home, '.local/bin'), { recursive: true });
  const sneaky = checkout + '/../foreign-nonexistent';
  symlinkSync(sneaky, target);
  const r = install(s);
  assert.equal(readlinkSync(target), sneaky);
  assert.match(r.stderr, /Skipping/);
});
test('Installer.test_a_symlink_pointing_elsewhere_and_an_indented_table_are_left_alone', (t) => {
  const s = new Sandbox(t, b);
  const mine = join(s.home, 'mine.toml');
  writeFileSync(mine, 'mine\n');
  const target = join(s.home, '.config/spark-agents/routing.toml');
  mkdirSync(join(s.home, '.config/spark-agents'), { recursive: true });
  symlinkSync(mine, target);
  assert.match(install(s).stderr, /Skipping/);
  assert.equal(readlinkSync(target), mine);
  const cfg = join(s.home, '.codex/config.toml');
  const original =
    'model_reasoning_effort = "medium"\n  [profiles.x]\nmodel = "gpt-6.1-sol"\n';
  writeFileSync(cfg, original);
  install(s, ['--set-codex-default']);
  assert.equal(text(cfg), original);
  rmSync(cfg);
  symlinkSync(mine, cfg);
  writeFileSync(mine, 'model = "gpt-6.1-sol"\n');
  install(s, ['--set-codex-default']);
  assert.equal(text(mine), 'model = "gpt-6.1-sol"\n');
});
test('Installer.test_existing_real_files_are_not_overwritten', (t) => {
  const s = new Sandbox(t, b);
  const target = join(s.home, '.config/spark-agents/routing.toml');
  mkdirSync(join(s.home, '.config/spark-agents'), { recursive: true });
  writeFileSync(target, 'mine\n');
  const r = install(s);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(readFileSync(target, 'utf8'), 'mine\n');
  assert.match(r.stderr, /Skipping/);
});

test('TS.source_install_preserves_an_occupied_bin_before_linking_helpers', (t) => {
  const s = new Sandbox(t, b);
  const dir = join(s.home, '.local/bin');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'agent-run'), 'owned by caller');
  assert.notEqual(install(s).status, 0);
  assert.equal(text(join(dir, 'agent-run')), 'owned by caller');
  assert(!existsSync(join(s.home, '.config')));
});
