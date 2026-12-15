import { DatabaseSync } from 'node:sqlite';
import { spawnSync } from 'node:child_process';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { fixtureBuild } from './support/build.mjs';
import { Sandbox, alive } from './support/sandbox.mjs';
let b;
before(async () => {
  b = await fixtureBuild({ after() {} });
});
after(() => rmSync(b.dir, { recursive: true, force: true }));
test('TS.api_abort_and_observer_isolation', async (t) => {
  const s = new Sandbox(t, b);
  s.mode('codex', 'hang');
  const controller = new AbortController();
  const signals = ['SIGTERM', 'SIGHUP', 'SIGINT'].map((n) => [
    n,
    process.listenerCount(n),
  ]);
  let calls = 0;
  const pending = b.api.runTask(
    {
      task: 'fix',
      repo: s.repo,
      prompt: {
        kind: 'inline',
        text: 'Do the task. Never use pkill, killall or pattern-based killing. Kill only PIDs/process groups you started and recorded.',
      },
      model: 'sol',
      out: join(s.dir, 'api'),
    },
    {
      environment: { ...s.env, AGENT_RUN_POLL_SECONDS: '120' },
      signal: controller.signal,
      onEvent() {
        calls++;
        return new Promise(() => {});
      },
    },
  );
  assert(await s.waitFor(() => s.calls('codex').length > 0));
  const pid = +s.calls('codex')[0].PID;
  const abortAt = Date.now();
  controller.abort();
  const r = await pending;
  assert(Date.now() - abortAt < 10000);
  assert.equal(r.exitCode, 143);
  assert.equal(r.marker, 'STOP');
  assert(r.evidenceWritten);
  assert(!alive(pid));
  assert.equal(calls, 1);
  for (const [name, count] of signals)
    assert.equal(process.listenerCount(name), count);
  const input = {
    task: 'fix',
    repo: s.repo,
    model: 'sol',
    prompt: { kind: 'file', path: s.prompt },
    out: join(s.dir, 'cancel-test'),
  };
  const gitMarker = join(s.dir, 'git-called');
  s.installStub('slow-git', `#!/bin/sh\necho yes > "${gitMarker}"\nsleep 12\n`);
  const environment = { ...s.env, AGENT_RUN_GIT_PATH: join(s.bin, 'slow-git') };
  assert.equal(
    (await b.api.runTask(input, { environment, signal: AbortSignal.abort() }))
      .exitCode,
    143,
  );
  assert(!existsSync(gitMarker));
  const discovery = new AbortController();
  const discovering = b.api.runTask(input, {
    environment,
    signal: discovery.signal,
  });
  assert(await s.waitFor(() => existsSync(gitMarker)));
  discovery.abort();
  assert.equal((await discovering).exitCode, 143);
  rmSync(join(input.out, '.end'));
  mkdirSync(join(input.out, '.end'));
  const io = await b.api.runTask(input, { environment: s.env });
  assert.equal(io.exitCode, 1);
  assert.equal(io.artifacts.end.writeStatus, 'failed');
  rmSync(join(input.out, '.end'), { recursive: true });
  // Make STATUS.md unwritable after the native process starts, then reuse the output in this host.
  s.stubScript(
    'codex',
    `rm "${input.out}/STATUS.md"; mkdir "${input.out}/STATUS.md"; sleep 5\n`,
  );
  const config = join(s.dir, 'heartbeat.toml');
  writeFileSync(
    config,
    readFileSync('src/launcher/assets/routing.toml', 'utf8').replace(
      /heartbeat = [^\n]+/,
      'heartbeat = "0.1s"',
    ),
  );
  const heartbeatFailure = await b.api.runTask(
    { ...input, routingPath: config },
    { environment: s.env },
  );
  assert.equal(heartbeatFailure.exitCode, 1);
  rmSync(join(input.out, 'STATUS.md'), { recursive: true });
  s.installStub('codex', b.stub);
  s.mode('codex', 'ok');
  assert.equal(
    (await b.api.runTask(input, { environment: s.env })).exitCode,
    0,
  );
  const leaseWal = join(input.out, '.agent-run-lease.sqlite-wal');
  const committed = await b.api.runTask(input, {
    environment: s.env,
    onEvent(event) {
      if (event.kind === 'finished')
        symlinkSync(join(s.dir, 'unused'), leaseWal);
    },
  });
  assert.equal(committed.exitCode, 0);
  assert.equal(committed.evidenceWritten, true);
  assert.match(readFileSync(join(input.out, '.end'), 'utf8'), /\nDONE\n/);
  rmSync(leaseWal);
  s.stubScript('codex', `mkdir "${input.out}/.end"\n`);
  const failedEnd = await b.api.runTask(input, { environment: s.env });
  assert.equal(failedEnd.exitCode, 1);
  assert.equal(failedEnd.evidenceWritten, false);
  assert.match(
    readFileSync(join(input.out, 'STATUS.md'), 'utf8'),
    /state: STOP/,
  );
  rmSync(join(input.out, '.end'), { recursive: true });
  s.installStub('codex', b.stub);
  const db = new DatabaseSync(join(input.out, '.agent-run-lease.sqlite'));
  db.exec('BEGIN EXCLUSIVE');
  try {
    const abort = AbortSignal.timeout(700);
    const stopped = await b.api.runTask(input, {
      environment: s.env,
      signal: abort,
    });
    assert.equal(stopped.exitCode, 143);
    assert.deepEqual(stopped.artifacts, {});
  } finally {
    db.close();
  }
  const coordination = new DatabaseSync(
    join(s.state, '.agent-run-coordination.sqlite'),
  );
  try {
    let unlockAt;
    const completed = await b.api.runTask(
      { ...input, timeout: '2s' },
      {
        environment: s.env,
        onEvent(event) {
          if (event.kind === 'starting') unlockAt = performance.now() + 2300;
          if (event.kind === 'attempt-end') {
            coordination.exec('BEGIN EXCLUSIVE');
            setTimeout(() => coordination.exec('ROLLBACK'), unlockAt - performance.now());
          }
        },
      },
    );
    assert.equal(completed.exitCode, 0);
    assert.equal(s.jsonl('runs.jsonl').at(-1).result, 'ok');
    assert.match(readFileSync(join(input.out, '.end'), 'utf8'), /\nDONE\n/);
    const started = performance.now();
    const stuck = await b.api.runTask(
      { ...input, timeout: '2s' },
      {
        environment: s.env,
        onEvent(event) {
          if (event.kind === 'attempt-end') coordination.exec('BEGIN EXCLUSIVE');
        },
      },
    );
    assert.equal(stuck.exitCode, 124);
    assert(performance.now() - started < 8000);
    assert.match(readFileSync(join(input.out, '.end'), 'utf8'), /reason=run timeout budget used/);
  } finally {
    coordination.close();
  }
  for (const onEvent of [
    () => {
      throw new Error('private observer error');
    },
    () => Promise.reject(new Error('private rejection')),
  ]) {
    const done = await b.api.runTask(
      {
        task: 'fix',
        repo: s.repo,
        prompt: { kind: 'file', path: s.prompt },
        model: 'sol',
      },
      { environment: s.env, onEvent },
    );
    assert.equal(done.exitCode, 0);
    assert.equal(done.artifacts['run.1.sol.log'].writeStatus, 'written');
  }
});
test('TS.root_and_launcher_import_isolation', async () => {
  const root = await build({
    entryPoints: ['src/index.ts'],
    outfile: join(b.dir, 'root.mjs'),
    bundle: true,
    platform: 'node',
    format: 'esm',
    metafile: true,
    write: false,
  });
  assert(
    Object.keys(root.metafile.inputs).every(
      (path) => !path.includes('launcher'),
    ),
  );
  for (const output of Object.values(b.meta.outputs))
    for (const dep of output.imports) assert(dep.path.startsWith('node:'));
  for (const input of Object.keys(b.meta.inputs))
    assert(
      input.startsWith('src/launcher/') ||
        input.startsWith('node_modules/smol-toml/'),
    );
  assert(Object.keys(b.meta.inputs).some((p) => p.includes('smol-toml')));
  const types = readFileSync('src/launcher/types.ts', 'utf8');
  assert.doesNotMatch(
    types,
    /@openai|@anthropic|@ag-ui|@opentelemetry|smol-toml/,
  );
  assert.deepEqual(Object.keys(b.api).sort(), [
    'LauncherConfigError',
    'loadRouting',
    'planTask',
    'runTask',
  ]);
  const s = new Sandbox({ after() {} }, b);
  try {
    const host = join(s.dir, 'sea-host.cjs');
    writeFileSync(
      host,
      "require('node:sea').isSea=()=>true;require('node:module').syncBuiltinESMExports();",
    );
    const unsupported = spawnSync(
      process.execPath,
      ['--require', host, ...s.command('fix', ['--dry-run'])],
      { env: s.env, encoding: 'utf8' },
    );
    assert.equal(unsupported.status, 2);
    assert.match(unsupported.stderr, /unsupported Node host/);
    const result = await b.api.runTask(
      {
        task: 'fix',
        repo: s.repo,
        prompt: { kind: 'file', path: s.prompt },
        model: 'sol',
      },
      { environment: s.env },
    );
    assert.equal(result.exitCode, 0);
    assert.equal(s.calls()[0].cli, 'codex');
  } finally {
    rmSync(s.dir, { recursive: true, force: true });
  }
});

test('TS.The finished observer sees the published terminal decision', async (t) => {
  const s = new Sandbox(t, b);
  const out = join(s.dir, 'finished');
  const abort = new AbortController();
  let published;
  const result = await b.api.runTask(
    { task: 'fix', repo: s.repo, prompt: { kind: 'inline', text: 'fixture' }, model: 'sol', out },
    { environment: s.env, signal: abort.signal, onEvent(event) {
      if (event.kind === 'finished') {
        published = existsSync(join(out, '.end'));
        abort.abort();
      }
    } },
  );
  assert.equal(published, true);
  assert.equal(result.exitCode, 0);
});

test('TS.routing_and_log_fifos_return_terminal_evidence', async (t) => {
  const s = new Sandbox(t, b);
  const out = join(s.dir, 'fifo-out');
  const routing = join(s.dir, 'routing');
  assert.equal(spawnSync('mkfifo', [routing]).status, 0);
  assert.equal((await s.run('fix', ['--routing', routing], { out })).status, 2);
  assert.equal(s.calls().length, 0);
  s.stubScript('codex', `rm "${out}/run.log" && mkfifo "${out}/run.log"\n`);
  assert.equal((await s.run('fix', ['--model', 'sol'], { out })).status, 1);
  assert.match(readFileSync(join(out, '.end'), 'utf8'), /reason=io/);
});

test('TS.settled_group_storage_failure_allows_same_host_recovery', async (t) => {
  const s = new Sandbox(t, b);
  const parent = join(s.dir, 'linked-parent');
  symlinkSync(s.dir, parent);
  const out = join(parent, 'settlement');
  const input = { task: 'fix', repo: s.repo, prompt: { kind: 'inline', text: 'fixture' }, model: 'sol', out };
  const sidecar = join(out, '.agent-run-lease.sqlite-wal');
  s.stubScript('codex', `ln -s missing "${sidecar}"\n`);
  assert.equal((await b.api.runTask(input, { environment: s.env })).exitCode, 1);
  rmSync(sidecar);
  s.installStub('codex', b.stub);
  assert.equal((await b.api.runTask({ ...input, out: join(s.dir, 'settlement') }, { environment: s.env })).exitCode, 0);
});

test('TS.cancel_before_native_authorization_does_not_wait_for_the_lease_lock', async (t) => {
  const s = new Sandbox(t, b);
  const out = join(s.dir, 'locked-anchor');
  const controller = new AbortController();
  let lock;
  let watchdog;
  let unlocked = false;
  try {
    const result = await b.api.runTask(
      { task: 'fix', repo: s.repo, out, model: 'sol', prompt: { kind: 'inline', text: 'fixture' } },
      { environment: s.env, signal: controller.signal, onEvent(event) {
        if (event.kind === 'attempt-start') {
          lock = new DatabaseSync(join(out, '.agent-run-lease.sqlite'));
          lock.exec('BEGIN EXCLUSIVE');
          setTimeout(() => controller.abort(), 300);
          watchdog = setTimeout(() => { lock.exec('ROLLBACK'); unlocked = true; }, 3000);
        }
      } },
    );
    assert.equal(result.exitCode, 143);
    assert(!unlocked);
    assert.deepEqual(s.calls(), []);
  } finally {
    clearTimeout(watchdog);
    lock?.close();
  }
});

test('TS.unconfirmed_supervisor_and_failed_journal_retain_cleanup_diagnosis', async (t) => {
  const local = await fixtureBuild(t);
  const s = new Sandbox(t, local);
  const result = await local.api.runTask(
    { task: 'fix', model: 'sol', repo: s.repo, prompt: { kind: 'inline', text: 'fixture' } },
    { environment: s.env, onEvent(event) {
      if (event.kind === 'attempt-start') {
        writeFileSync(local.cli, 'process.exitCode = 1;\n');
        mkdirSync(join(s.state, 'runs.jsonl'));
      }
    } },
  );
  assert.equal(result.exitCode, 1);
  assert.equal(result.reason, 'cleanup-unconfirmed');
  assert.match(readFileSync(join(result.out, '.end'), 'utf8'), /reason=cleanup-unconfirmed/);
});
