import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
const tripwire = resolve('tests/support/native-sdk-tripwire.mjs');
export class Sandbox {
  constructor(t, build) {
    this.build = build;
    this.dir = mkdtempSync(join(tmpdir(), 'launcher-case-'));
    for (const key of ['home', 'state', 'bin', 'stub', 'repo']) {
      this[key] = join(this.dir, key);
      if (key !== 'state') mkdirSync(this[key]);
    }
    this.env = {
      PATH: `${this.bin}:/usr/bin:/bin`,
      HOME: this.home,
      TZ: 'UTC',
      DD_INSTRUMENT_SERVICE_WITH_APM: 'false',
      AGENT_RUN_STATE_DIR: this.state,
      AGENT_RUN_POLL_SECONDS: '0.2',
      AGENT_RUN_GIT_POLL_SECONDS: '1',
      STUB_DIR: this.stub,
      AGENT_BOT: 'testbot',
    };
    for (const cli of ['claude', 'codex', 'agy'])
      this.installStub(cli, build.stub);
    this.git(['init', '-q', this.repo]);
    writeFileSync(join(this.repo, 'tracked.txt'), 'v0\n');
    this.git(['-C', this.repo, 'add', 'tracked.txt']);
    this.git([
      '-C',
      this.repo,
      '-c',
      'user.name=Fixture',
      '-c',
      'user.email=fixture@example.invalid',
      'commit',
      '-qm',
      'init',
    ]);
    this.prompt = join(this.dir, 'prompt.md');
    writeFileSync(this.prompt, 'do the thing\n');
    this.children = [];
    t.after(async () => {
      for (const child of this.children)
        if (child.exitCode === null && child.signalCode === null) {
          child.kill('SIGTERM');
          await Promise.race([
            new Promise((r) => child.once('exit', r)),
            sleep(15000),
          ]);
        }
      rmSync(this.dir, { recursive: true, force: true });
    });
  }
  git(args) {
    const r = spawnSync('git', args, {
      env: this.env,
      encoding: 'utf8',
      timeout: 20000,
    });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout;
  }
  installStub(name, body) {
    const path = join(this.bin, name);
    writeFileSync(path, body);
    chmodSync(path, 0o755);
  }
  stubScript(name, body) {
    this.installStub(
      name,
      '#!/bin/sh\n# Never use pkill, killall or pattern-based killing. Kill only PIDs/process groups you started and recorded.\ncat >/dev/null\n' +
        body,
    );
  }
  mode(name, mode, text) {
    writeFileSync(join(this.stub, `mode.${name}`), mode);
    if (text) writeFileSync(join(this.stub, `limit.${name}`), text);
  }
  override(text, repo = this.repo) {
    mkdirSync(join(repo, '.agents'), { recursive: true });
    writeFileSync(join(repo, '.agents/routing.toml'), text);
  }
  command(task, extra, { out, repo } = {}) {
    return [
      '--import',
      tripwire,
      this.build.cli,
      task,
      '--repo',
      repo || this.repo,
      '--prompt-file',
      this.prompt,
      ...(out ? ['--out', out] : []),
      ...extra,
    ];
  }
  start(task, extra = [], options = {}) {
    const child = spawn(process.execPath, this.command(task, extra, options), {
      env: { ...this.env, ...options.env },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    this.children.push(child);
    let stdout = '',
      stderr = '';
    child.stdout.on('data', (b) => (stdout += b));
    child.stderr.on('data', (b) => (stderr += b));
    child.result = new Promise((res, rej) => {
      const timer = setTimeout(() => {
        child.kill('SIGTERM');
        rej(new Error('fixture deadline'));
      }, options.timeout || 60000);
      child.once('error', rej);
      child.once('exit', (status, signal) => {
        clearTimeout(timer);
        res({ status, signal, stdout, stderr });
      });
    });
    return child;
  }
  run(task, extra = [], options = {}) {
    return this.start(task, extra, options).result;
  }
  async plan(task, extra = [], options = {}) {
    const r = await this.run(task, ['--dry-run', ...extra], options);
    assert.equal(r.status, 0, r.stderr);
    return JSON.parse(r.stdout);
  }
  calls(name) {
    const dir = join(this.stub, 'calls');
    return !existsSync(dir)
      ? []
      : readdirSync(dir)
          .sort()
          .filter(
            (f) => !f.endsWith('.stdin') && (!name || f.includes(`-${name}-`)),
          )
          .map((f) => {
            const file = join(dir, f);
            const row = { cli: f.split('-')[1], file };
            for (const line of readFileSync(file, 'utf8').trim().split('\n')) {
              const at =
                line.startsWith('ARGV:') || line.startsWith('CWD:')
                  ? line.indexOf(': ')
                  : line.indexOf('=');
              row[line.slice(0, at)] = line.slice(
                at + (line[at] === ':' ? 2 : 1),
              );
            }
            return row;
          });
  }
  jsonl(name) {
    const file = join(this.state, name);
    return existsSync(file)
      ? readFileSync(file, 'utf8')
          .trim()
          .split('\n')
          .filter(Boolean)
          .map(JSON.parse)
      : [];
  }
  singleOut() {
    const dirs = readdirSync(join(this.state, 'runs'));
    assert.equal(dirs.length, 1);
    return join(this.state, 'runs', dirs[0]);
  }
  async waitFor(predicate, seconds = 15) {
    const end = performance.now() + seconds * 1000;
    while (performance.now() < end) {
      if (predicate()) return true;
      await sleep(100);
    }
    return false;
  }
}
export const text = (path) => readFileSync(path, 'utf8');
export const alive = (pid) => {
  try {
    const stat = readFileSync(`/proc/${pid}/stat`, 'utf8');
    return stat.slice(stat.lastIndexOf(')') + 2)[0] !== 'Z';
  } catch {
    return false;
  }
};
export const FAR = '2099-01-01T00:00:00Z';
