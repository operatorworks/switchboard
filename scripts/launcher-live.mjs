import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
  chmodSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { launcherInputs } from './launcher-inputs.mjs';
const args = process.argv.slice(2);
if (process.env.AGENT_RUN_LIVE !== '1')
  console.log('SKIP launcher live: set AGENT_RUN_LIVE=1');
else if (process.env.CI === 'true' || process.env.GITHUB_ACTIONS === 'true') {
  console.log('SKIP launcher live: CI refuses model calls');
  process.exitCode = 2;
} else if (
  !args.includes('--stub-failover') &&
  (!args.includes('--cli') || !args.includes('--model'))
) {
  console.error('agent-run live: select --cli and --model or --stub-failover');
  process.exitCode = 2;
} else {
  const scratch = mkdtempSync(join(tmpdir(), 'agent-run-live-'));
  const source = realpathSync(
    resolve(
      args.includes('--artifact')
        ? args[args.indexOf('--artifact') + 1]
        : 'dist/launcher/cli.js',
    ),
  );
  const run = (exe, argv, env, cwd = scratch) =>
    new Promise((res, rej) => {
      const p = spawn(exe, argv, {
        cwd,
        env,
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
    const cliPath = join(scratch, 'agent-run.mjs');
    const bytes = readFileSync(source);
    writeFileSync(cliPath, bytes, { flag: 'wx', mode: 0o400 });
    const identity = JSON.parse(
      (
        await run(
          process.execPath,
          [cliPath, '--internal-build-identity'],
          process.env,
        )
      ).stdout,
    );
    assert.equal(identity.inputs_sha256, launcherInputs());
    assert.equal(
      identity.version,
      JSON.parse(readFileSync('package.json', 'utf8')).version,
    );
    const repo = join(scratch, 'repo');
    mkdirSync(repo);
    assert.equal((await run('git', ['init', '-q', repo], process.env)).code, 0);
    const routing = join(scratch, 'routing.toml');
    writeFileSync(routing, readFileSync('src/launcher/assets/routing.toml'));
    const prompt = join(scratch, 'prompt');
    writeFileSync(
      prompt,
      'Reply only LAUNCHER_OK. Do not run tools or modify files. Never use pkill, killall or pattern-based killing. Kill only PIDs/process groups you started and recorded.',
    );
    const out = join(scratch, 'out');
    const state = join(scratch, 'state');
    const env = {
      ...process.env,
      AGENT_RUN_STATE_DIR: state,
      DD_INSTRUMENT_SERVICE_WITH_APM: 'false',
    };
    const stub = args.includes('--stub-failover');
    let cli = stub ? '' : args[args.indexOf('--cli') + 1];
    const model = stub ? '' : args[args.indexOf('--model') + 1];
    if (!stub && !['claude', 'codex', 'agy'].includes(cli))
      throw new Error('invalid cli');
    if (stub) {
      const bin = join(scratch, 'bin');
      mkdirSync(bin);
      for (const name of ['claude', 'codex', 'agy']) {
        const path = join(bin, name);
        writeFileSync(
          path,
          '#!/bin/sh\n# Never use pkill, killall or pattern-based killing. Kill only PIDs/process groups you started and recorded.\ncat >/dev/null\n' +
            (name === 'codex'
              ? 'echo "usage limit reached; try again in 2 hours" >&2\nexit 1\n'
              : 'echo LAUNCHER_OK\n'),
        );
        chmodSync(path, 0o755);
        env[`AGENT_RUN_${name.toUpperCase()}_PATH`] = path;
      }
      env.HOME = join(scratch, 'home');
      mkdirSync(env.HOME);
      env.XDG_CONFIG_HOME = join(scratch, 'config');
      env.PATH = `${bin}:/usr/bin:/bin`;
    }
    const argv = [
      cliPath,
      stub ? 'implement' : 'design',
      '--repo',
      repo,
      '--prompt-file',
      prompt,
      '--routing',
      routing,
      '--timeout',
      '120s',
      '--stall',
      '60s',
      '--no-wait',
      '--out',
      out,
      ...(stub ? [] : ['--model', model, '--cli', cli]),
    ];
    const result = await run(process.execPath, argv, env);
    const end = readFileSync(join(out, '.end'), 'utf8');
    if (result.code !== 0 || !end.includes('\nDONE\n')) {
      console.log(
        'BLOCKED launcher live: check private artifacts and retry after auth/reset',
      );
      process.exitCode = 1;
    } else {
      const runs = readFileSync(join(state, 'runs.jsonl'), 'utf8')
        .trim()
        .split('\n')
        .map(JSON.parse);
      if (stub) {
        assert.deepEqual(
          runs.map((r) => [r.cli, r.result, r.exit_code]),
          [
            ['codex', 'limit', 1],
            ['agy', 'ok', 0],
          ],
        );
        const limits = readFileSync(join(state, 'limits.jsonl'), 'utf8')
          .trim()
          .split('\n')
          .map(JSON.parse);
        assert.equal(limits.length, 1);
        assert.equal(limits[0].reset_guess, false);
        assert.equal(limits[0].cli, 'codex');
        assert(existsSync(join(state, 'cooldown/codex.json')));
        console.log(
          'PASS launcher stub-failover attempts=codex:limit,agy:ok cooldown=codex marker=DONE exit=0',
        );
      } else {
        assert.equal(runs.length, 1);
        assert.equal(runs[0].cli, cli);
        assert.equal(runs[0].result, 'ok');
        assert.equal(runs[0].exit_code, 0);
        const output = readFileSync(
          join(out, cli === 'agy' ? 'run.log' : 'last.md'),
          'utf8',
        );
        assert(output.includes('LAUNCHER_OK'));
        if (cli !== 'agy') assert.equal(output.trim(), 'LAUNCHER_OK');
        console.log(
          `PASS launcher live ${cli} exit=0 marker=DONE ${cli === 'agy' ? 'output' : 'last'}=LAUNCHER_OK`,
        );
      }
      console.log(
        `artifact_sha256=${createHash('sha256').update(bytes).digest('hex')}`,
      );
    }
  } catch {
    console.error('agent-run live: verification failed; no PASS recorded');
    process.exitCode = 1;
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}
