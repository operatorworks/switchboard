import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
function agy(t) {
  const dir = mkdtempSync(join(tmpdir(), 'agy-shim-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const p of ['real', 'shims', 'alias']) mkdirSync(join(dir, p));
  writeFileSync(join(dir, 'real/agy'), '#!/bin/sh\necho "$@"\n');
  chmodSync(join(dir, 'real/agy'), 0o755);
  symlinkSync(resolve('src/launcher/assets/agy.sh'), join(dir, 'shims/agy'));
  symlinkSync(resolve('src/launcher/assets/agy.sh'), join(dir, 'alias/agy'));
  return (args, env = {}) =>
    spawnSync('agy', args, {
      env: {
        PATH: `${dir}/shims:${dir}/alias:${dir}/real:/usr/bin:/bin`,
        ...env,
      },
      encoding: 'utf8',
      timeout: 5000,
    }).stdout.trim();
}
test('AgyShim.test_bare_agy_gets_neon_first_so_p_is_never_first', (t) => {
  const run = agy(t);
  assert.equal(run(['-p', 'hi']), '--model gemini-4-neon-high -p hi');
  assert.equal(
    run(['--dangerously-skip-permissions', '-p', 'hi']),
    '--model gemini-4-neon-high --dangerously-skip-permissions -p hi',
  );
});
test('AgyShim.test_a_named_model_and_subcommands_pass_through', (t) => {
  const run = agy(t);
  assert.equal(
    run(['--model', 'gemini-4-neon-low', '-p', 'hi']),
    '--model gemini-4-neon-low -p hi',
  );
  assert.equal(run(['--model=x', '-p', 'hi']), '--model=x -p hi');
  for (const command of [
    'usage',
    'models',
    'login',
    'logout',
    'update',
    'install',
    'changelog',
    'help',
    'conversations',
    'agent',
    'agents',
    'mcp',
    'plugin',
    'plugins',
    'acp',
    'remote-control',
    'mic-serve',
    '-h',
    '--help',
    '--version',
    'version',
  ])
    assert.equal(run([command]), command);
  assert.equal(run(['-p', '--model']), '--model gemini-4-neon-high -p --model');
});
test('AgyShim.test_default_can_be_overridden', (t) => {
  assert.equal(
    agy(t)(['-p', 'hi'], { AGY_DEFAULT_MODEL: 'gemini-4-neon-xhigh' }),
    '--model gemini-4-neon-xhigh -p hi',
  );
});
