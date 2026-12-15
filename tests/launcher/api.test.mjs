import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { readFileSync, rmSync } from 'node:fs';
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
      environment: s.env,
      signal: controller.signal,
      onEvent() {
        calls++;
        return new Promise(() => {});
      },
    },
  );
  assert(await s.waitFor(() => s.calls('codex').length > 0));
  const pid = +s.calls('codex')[0].PID;
  controller.abort();
  const r = await pending;
  assert.equal(r.exitCode, 143);
  assert.equal(r.marker, 'STOP');
  assert(r.evidenceWritten);
  assert(!alive(pid));
  assert.equal(calls, 1);
  for (const [name, count] of signals)
    assert.equal(process.listenerCount(name), count);
  s.mode('codex', 'ok');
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
    assert(!/src\/(?:core|adapters)\//.test(input));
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
