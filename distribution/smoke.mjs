import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import {
  chmodSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { manifest } from './manifest.mjs';
const root = mkdtempSync(
  join(process.env.RUNNER_TEMP || tmpdir(), 'agent-run-smoke-'),
);
const version = process.env.INSTALL_VERSION;
const env = {
  PATH: process.env.PATH,
  HOME: join(root, 'home'),
  XDG_CONFIG_HOME: join(root, 'config'),
  XDG_DATA_HOME: join(root, 'data'),
  CODEX_HOME: join(root, 'codex'),
  INSTALL_DIR: join(root, 'bin'),
  AGENT_RUN_STATE_DIR: join(root, 'state'),
  AGENT_RUN_NODE: process.execPath,
  DD_INSTRUMENT_SERVICE_WITH_APM: 'false',
  ...(process.env.BASE_URL ? { BASE_URL: process.env.BASE_URL } : {}),
  ...(version ? { INSTALL_VERSION: version } : {}),
};
const run = (exe, args, runEnv = env) =>
  new Promise((res, rej) => {
    const p = spawn(exe, args, {
      cwd: root,
      env: runEnv,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '',
      stderr = '';
    p.stdout.on('data', (b) => (stdout += b));
    p.stderr.on('data', (b) => (stderr += b));
    p.once('error', rej);
    p.once('exit', (code) => res({ code, stdout, stderr }));
  });
try {
  mkdirSync(env.HOME);
  const installer = resolve(
    process.env.INSTALL_SCRIPT || 'distribution/install.sh',
  );
  let r = await run('sh', [installer]);
  assert.equal(r.code, 0, r.stderr);
  const bin = join(env.INSTALL_DIR, 'agent-run');
  const output = await run(bin, ['--version']);
  assert.equal(output.code, 0);
  if (version) assert.equal(output.stdout.trim(), `agent-run ${version}`);
  assert.equal((await run(bin, ['--help'])).code, 0);
  const repo = join(root, 'repo');
  mkdirSync(repo);
  assert.equal((await run('git', ['init', '-q', repo])).code, 0);
  const prompt =
    'Reply only LAUNCHER_OK. Never use pkill, killall or pattern-based killing. Kill only PIDs/process groups you started and recorded.';
  r = await run(bin, [
    'implement',
    '--repo',
    repo,
    '--prompt',
    prompt,
    '--dry-run',
  ]);
  assert.equal(r.code, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout).candidates[0].alias, 'sol');
  const stubs = join(root, 'stubs');
  mkdirSync(stubs);
  for (const cli of ['claude', 'codex', 'agy']) {
    const path = join(stubs, cli);
    writeFileSync(
      path,
      '#!/bin/sh\n# Never use pkill, killall or pattern-based killing. Kill only PIDs/process groups you started and recorded.\ncat >/dev/null\n' +
        (cli === 'codex'
          ? 'echo "usage limit reached; try again in 2 hours" >&2\nexit 1\n'
          : 'echo LAUNCHER_OK\n'),
    );
    chmodSync(path, 0o755);
    env[`AGENT_RUN_${cli.toUpperCase()}_PATH`] = path;
  }
  const out = join(root, 'out');
  r = await run(bin, [
    'implement',
    '--repo',
    repo,
    '--prompt',
    prompt,
    '--out',
    out,
    '--no-wait',
    '--timeout',
    '30s',
    '--stall',
    '10s',
  ]);
  assert.equal(r.code, 0, r.stderr);
  assert.match(readFileSync(join(out, '.end'), 'utf8'), /\nDONE\n/);
  assert.deepEqual(
    readFileSync(join(env.AGENT_RUN_STATE_DIR, 'runs.jsonl'), 'utf8')
      .trim()
      .split('\n')
      .map(JSON.parse)
      .map((r) => [r.cli, r.result]),
    [
      ['codex', 'limit'],
      ['agy', 'ok'],
    ],
  );
  const prior = readlinkSync(bin);
  const tag = output.stdout.trim().slice('agent-run '.length);
  const origin = join(root, 'origin');
  const assets = join(origin, 'download', tag);
  mkdirSync(assets, { recursive: true });
  const installedArtifact = join(
    realpathSync(join(env.XDG_DATA_HOME, 'agent-run/releases', tag)),
    'agent-run.mjs',
  );
  const artifact = join(assets, 'agent-run.mjs');
  copyFileSync(installedArtifact, artifact);
  writeFileSync(
    join(assets, 'agent-run-manifest.json'),
    manifest({ version: tag.slice(1), artifact, baseUrl: `file://${origin}` }),
  );
  writeFileSync(artifact, 'corrupt');
  assert.notEqual(
    (
      await run('sh', [installer], {
        ...env,
        BASE_URL: `file://${origin}`,
        INSTALL_VERSION: tag,
      })
    ).code,
    0,
  );
  assert.equal(readlinkSync(bin), prior);
  assert.equal((await run(bin, ['--version'])).stdout, output.stdout);
  console.log(
    'PASS launcher install smoke: version/help/dry-run/stub-failover/checksum-rollback',
  );
} finally {
  rmSync(root, { recursive: true, force: true });
}
