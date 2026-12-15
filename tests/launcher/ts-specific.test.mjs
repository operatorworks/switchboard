import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { fixtureBuild } from './support/build.mjs';
import { Sandbox, alive, text } from './support/sandbox.mjs';
let b;
before(async () => {
  b = await fixtureBuild({ after() {} }, [
    'config',
    'state',
    'environment',
    'artifacts',
    'limits',
    'activity',
  ]);
});
after(() => rmSync(b.dir, { recursive: true, force: true }));
const base = () =>
  b.helpers.parseRouting(text('src/launcher/assets/routing.toml'));
function worker(s, code) {
  const p = spawn(
    process.execPath,
    [
      '--import',
      resolve('tests/support/native-sdk-tripwire.mjs'),
      '--input-type=module',
      '-e',
      `// Never use pkill, killall or pattern-based killing. Kill only PIDs/process groups you started and recorded.\nimport * as h from ${JSON.stringify(pathToFileURL(join(b.dir, 'private.mjs')).href)};\n${code}`,
    ],
    { env: s.env, stdio: ['ignore', 'pipe', 'pipe'] },
  );
  let stdout = '',
    stderr = '';
  p.stdout.on('data', (b) => (stdout += b));
  p.stderr.on('data', (b) => (stderr += b));
  p.result = new Promise((res, rej) => {
    p.once('error', rej);
    p.once('exit', (status) => res({ status, stdout, stderr }));
  });
  s.children.push(p);
  return p;
}
test('TS.forbidden_cli_config_refusal', async (t) => {
  const s = new Sandbox(t, b);
  for (const cli of ['grok', 'opencode'])
    for (const cfg of [
      `[alias.unused]\ncli="${cli}"\nmodel="gpt-6.2-sol"`,
      `[limits]\n${cli}="limit"`,
    ]) {
      s.override(cfg);
      assert.equal((await s.run('fix', ['--dry-run'])).status, 2);
      assert.equal(s.calls().length, 0);
    }
  for (const [alias, flags] of [
    ['fable', ['--model', 'gpt-6.2-sol']],
    ['fable', ['--fallback-model=sonnet']],
    ['sol', ['-c', 'forced_login_method=api']],
    ['sol', ['--profile', 'foreign']],
    ['sol', ['-c', 'model_provider=foreign']],
    ['neon', ['--model', 'gemini-4-neon-high']],
  ])
    assert.throws(() =>
      b.helpers.validateConfig(
        b.helpers.mergeConfig(base(), {
          task: { fix: { extra: { [alias]: flags } } },
        }),
      ),
    );
  assert.throws(() =>
    b.helpers.validateConfig(
      b.helpers.mergeConfig(base(), {
        alias: { codex: { cli: 'codex', model: 'gpt-6.2-sol' } },
      }),
    ),
  );
  for (const [seat, alias, model] of [
    ['sol', 'astra', 'gpt-6.2-astra-sol'],
    ['opus', 'fable', 'claude-fable-opus'],
  ])
    assert.throws(() =>
      b.helpers.validateConfig(
        b.helpers.mergeConfig(base(), {
          alias: { [alias]: { model } },
          task: { review: { seats: { [seat]: alias } } },
        }),
      ),
    );
  s.override('[executables]\ngit="git"');
  assert.equal((await s.run('fix', ['--dry-run'])).status, 2);
  const forbidden = join(s.bin, 'opencode-wrapper');
  s.installStub('opencode-wrapper', '#!/bin/sh\nexit 0\n');
  const alias = join(s.bin, 'trusted');
  symlinkSync(forbidden, alias);
  s.override('');
  assert.equal(
    (
      await s.run('fix', ['--dry-run'], {
        env: { AGENT_RUN_CODEX_PATH: alias },
      })
    ).status,
    2,
  );
});
test('TS.codex_oauth_scrub', async (t) => {
  const s = new Sandbox(t, b);
  const env = {
    CLAUDE_CODE_OAUTH_TOKEN: 'sentinel-oauth-value',
    OPENAI_API_KEY: 'sentinel-openai-value',
  };
  const snapshot = JSON.stringify(env);
  for (const [task, model, cli] of [
    ['fix', 'sol', 'codex'],
    ['design', 'fable', 'claude'],
  ]) {
    assert.equal((await s.run(task, ['--model', model], { env })).status, 0);
    assert.equal(s.calls(cli)[0].CLAUDE_CODE_OAUTH_TOKEN, '<unset>');
  }
  assert.equal(JSON.stringify(env), snapshot);
  const child = b.helpers.childEnv(env, 'codex', {
    runId: 'x',
    task: 'fix',
    bot: 'testbot',
    timeout: 2.5,
    testTimeout: 900,
    shims: '/fixture',
    wrap: [],
    timeoutPath: undefined,
  });
  assert.equal(child.AGENT_RUN_EXPECTED_SECONDS, '2');
  assert.equal(env.CLAUDE_CODE_OAUTH_TOKEN, 'sentinel-oauth-value');
});
test('TS.toml_conformance', () => {
  const cfg = b.helpers.parseRouting(
    '[defaults]\n"prompt_footer"="""line one\nline two"""\n[alias.x]\ncli="codex"\nmodel=\'gpt-6.2-sol\'\n[task]\nx={order=["x"],timeout="2m"} # comment\n',
  );
  assert.equal(
    b.helpers.validateConfig(cfg).defaults.prompt_footer,
    'line one\nline two',
  );
  assert.equal(
    b.helpers.parseRouting('alias.x.cli="codex"\nalias.x.model="gpt-6.2-sol"')
      .alias.x.cli,
    'codex',
  );
  for (const bad of [
    '[defaults]\ntest_timeout=1\ntest_timeout=2',
    '[privacy',
    '__proto__.polluted=true',
    'constructor.x=1',
    '[alias.__proto__]\ncli="codex"',
  ])
    assert.throws(() => b.helpers.parseRouting(bad));
  const minimal = {
    alias: { sol: { cli: 'codex', model: 'gpt-6.2-sol' } },
    task: { custom: { order: ['sol'] } },
  };
  assert.deepEqual(b.helpers.validateConfig(minimal).defaults, {});
  assert.throws(
    () =>
      b.helpers.validateConfig({
        ...minimal,
        task: { custom: { order: ['toString'] } },
      }),
    /unknown alias/,
  );
  assert.equal({}.polluted, undefined);
  const ledger = JSON.parse(text('tests/launcher/support/parity.json'));
  const found = readdirSync('tests/launcher')
    .filter((p) => p.endsWith('.test.mjs'))
    .flatMap((p) =>
      [...text(join('tests/launcher', p)).matchAll(/test\(\s*'([^']+)'/g)].map(
        (m) => m[1],
      ),
    )
    .filter((n) => !n.startsWith('TS.'));
  assert.equal(new Set(ledger).size, 84);
  assert.deepEqual(found.sort(), ledger);
});
test('TS.regex_contract', () => {
  const cfg = b.helpers.validateConfig(base());
  for (const [cli, yes, no] of [
    ['claude', "You've hit your weekly limit", 'test got 429'],
    ['codex', 'usage limit reached', 'rate limit exceeded'],
    ['agy', 'RESOURCE_EXHAUSTED', 'test got 429'],
  ]) {
    const rx = new RegExp(cfg.limits[cli], 'i');
    assert(rx.test(yes));
    assert(!rx.test(no));
  }
  for (const rx of ['(', '(?i)usage'])
    assert.throws(() =>
      b.helpers.validateConfig(
        b.helpers.mergeConfig(base(), { limits: { codex: rx } }),
      ),
    );
  const now = new Date('2026-03-01T00:00:00Z');
  assert.equal(
    b.helpers
      .parseReset('resets Mar 8, 2026 2:30am (America/New_York)', now)
      .toISOString(),
    '2026-03-08T07:30:00.000Z',
  );
  assert.equal(
    b.helpers
      .parseReset('resets Nov 1, 2026 1:30am (America/New_York)', now)
      .toISOString(),
    '2026-11-01T05:30:00.000Z',
  );
  for (const n of ['2026-11-01T05:10:00Z', '2026-11-01T06:10:00Z'])
    assert.equal(
      b.helpers
        .parseReset('resets 1:30am (America/New_York)', new Date(n))
        .toISOString(),
      n.replace('10', '30').replace('Z', '.000Z'),
    );
  assert.equal(
    b.helpers
      .parseReset(
        'resets at 1:50 am (Australia/Lord_Howe)',
        new Date('2026-04-04T15:05:00Z'),
      )
      .toISOString(),
    '2026-04-04T15:20:00.000Z',
  );
  assert.equal(b.helpers.parseReset('2099-02-29T12:00:00Z', now), null);
});
test('TS.portable_executables_and_xdg', async (t) => {
  const s = new Sandbox(t, b);
  const config = join(s.dir, 'config');
  mkdirSync(join(config, 'spark-agents'), { recursive: true });
  copyFileSync(
    'src/launcher/assets/routing.toml',
    join(config, 'spark-agents/routing.toml'),
  );
  const env = {
    XDG_CONFIG_HOME: config,
    AGENT_RUN_STATE_DIR: '',
    XDG_STATE_HOME: join(s.dir, 'xdg-state'),
  };
  assert.equal((await s.plan('fix', [], { env })).candidates[0].alias, 'sol');
  assert(!existsSync(env.XDG_STATE_HOME));
  const badGit = join(s.dir, 'nongit');
  mkdirSync(join(badGit, 'sub'), { recursive: true });
  symlinkSync(join(s.dir, 'missing'), join(badGit, '.git'));
  assert.equal(
    (await s.run('fix', ['--dry-run'], { repo: join(badGit, 'sub') })).status,
    2,
  );
  const routing = join(s.dir, 'routing.toml');
  writeFileSync(
    routing,
    text('src/launcher/assets/routing.toml') +
      `\n[executables]\ncodex="${join(s.bin, 'codex')}"\n`,
  );
  const p = await s.plan('fix', ['--routing', routing]);
  assert.equal(p.candidates[0].argv[0], join(s.bin, 'codex'));
  const override = join(s.bin, 'custom');
  copyFileSync(join(s.bin, 'codex'), override);
  assert.equal(
    (
      await s.plan('fix', ['--routing', routing], {
        env: { AGENT_RUN_CODEX_PATH: override },
      })
    ).candidates[0].argv[0],
    override,
  );
  assert.equal(
    (
      await s.run('fix', ['--dry-run'], {
        env: { AGENT_RUN_ROUTING: join(s.dir, 'missing') },
      })
    ).status,
    2,
  );
  s.override('[privacy]\nallow=["none"]');
  assert.equal(
    (
      await s.run('fix', [], {
        env: { GIT_DIR: join(s.dir, 'fake'), GIT_CEILING_DIRECTORIES: s.repo },
      })
    ).status,
    78,
  );
});
test('TS.concurrent_rotation', async (t) => {
  const s = new Sandbox(t, b);
  const results = await Promise.all(
    Array.from(
      { length: 4 },
      () =>
        worker(
          s,
          `console.log(await h.nextCounter(${JSON.stringify(s.state)},'implement'));`,
        ).result,
    ),
  );
  for (const r of results) assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(results.map((r) => +r.stdout.trim()).sort(), [0, 1, 2, 3]);
  assert.equal(
    (
      await s.run('implement', [], {
        env: { AGENT_RUN_TIMEOUT_PATH: 'bad/path' },
      })
    ).status,
    2,
  );
  assert.equal(await b.helpers.nextCounter(s.state, 'implement', false), 4);
  assert.equal((await s.run('implement', ['--model', 'sol'])).status, 0);
  assert.equal((await s.run('implement', ['--timeout', 'soon'])).status, 2);
  assert.equal(await b.helpers.nextCounter(s.state, 'implement', false), 4);
});
test('TS.concurrent_cooldown', async (t) => {
  const s = new Sandbox(t, b);
  const dates = ['2099-01-01', '2099-04-01', '2099-03-01', '2099-02-01'];
  const rs = await Promise.all(
    dates.map(
      (d) =>
        worker(
          s,
          `await h.setCooldown(${JSON.stringify(s.state)},'codex',new Date('${d}'),{});`,
        ).result,
    ),
  );
  for (const r of rs) assert.equal(r.status, 0, r.stderr);
  assert.equal(
    b.helpers.readCooldown(s.state, 'codex').toISOString(),
    '2099-04-01T00:00:00.000Z',
  );
  writeFileSync(
    join(s.state, 'cooldown/codex.json'),
    JSON.stringify({ reset_at: '2099-02-30T00:00:00Z' }),
  );
  assert.equal(b.helpers.readCooldown(s.state, 'codex'), null);
  const foreign = join(s.dir, 'foreign-cooldown');
  mkdirSync(foreign);
  const isolated = join(s.dir, 'isolated');
  mkdirSync(isolated);
  symlinkSync(foreign, join(isolated, 'cooldown'));
  assert.throws(() => b.helpers.readCooldown(isolated, 'codex'));
  const fifo = join(s.state, 'rotation.json');
  assert.equal(spawnSync('mkfifo', [fifo], { env: s.env }).status, 0);
  assert.equal((await s.run('implement', ['--dry-run'])).status, 2);
  rmSync(fifo);
  const holder = worker(
    s,
    `await h.transaction(${JSON.stringify(s.state)},'.agent-run-coordination.sqlite',()=>{console.log('locked');const until=Date.now()+1500;while(Date.now()<until){};});`,
  );
  assert(
    await s.waitFor(() =>
      existsSync(join(s.state, '.agent-run-coordination.sqlite')),
    ),
  );
  await sleep(200);
  const controller = new AbortController();
  const pending = b.helpers.nextCounter(
    s.state,
    'fix',
    true,
    controller.signal,
  );
  controller.abort();
  await assert.rejects(pending);
  await holder.result;
  assert.equal(await b.helpers.nextCounter(s.state, 'fix', false), 0);
  const reader = new DatabaseSync(
    join(s.state, '.agent-run-coordination.sqlite'),
  );
  try {
    reader.exec('BEGIN; SELECT count(*) FROM sqlite_schema');
    const waiting = b.helpers.nextCounter(s.state, 'fix', true);
    const unlock = setTimeout(() => reader.exec('ROLLBACK'), 150);
    try {
      assert.equal(await waiting, 0);
    } finally {
      clearTimeout(unlock);
    }
  } finally {
    reader.close();
  }
  assert.equal(await b.helpers.nextCounter(s.state, 'fix', false), 1);
});
test('TS.concurrent_jsonl_and_owner_recovery', async (t) => {
  const s = new Sandbox(t, b);
  const path = join(s.state, 'runs.jsonl');
  const rs = await Promise.all(
    Array.from(
      { length: 4 },
      (_, i) =>
        worker(
          s,
          `for(let n=0;n<12;n++)await h.appendJsonl(${JSON.stringify(path)},{worker:${i},n});`,
        ).result,
    ),
  );
  for (const r of rs) assert.equal(r.status, 0, r.stderr);
  assert.equal(s.jsonl('runs.jsonl').length, 48);
  const holder = worker(
    s,
    `await h.transaction(${JSON.stringify(s.state)},'.agent-run-coordination.sqlite',()=>{console.log('locked');while(true){};});`,
  );
  await sleep(250);
  holder.kill('SIGKILL');
  await holder.result;
  await b.helpers.appendJsonl(path, { recovered: true });
  assert.equal(s.jsonl('runs.jsonl').length, 49);
  writeFileSync(path, text(path) + 'torn');
  await assert.rejects(b.helpers.appendJsonl(path, { bad: true }));
  assert(text(path).endsWith('torn'));
  const removed = join(s.dir, 'removed');
  const staleLease = await b.helpers.acquireLease(removed);
  await b.helpers.transaction(removed, '.agent-run-lease.sqlite', (db) =>
    db.exec('DELETE FROM lease'),
  );
  await assert.rejects(staleLease.release(), /ownership changed/);
  const recycled = join(s.dir, 'recycled');
  await b.helpers.acquireLease(recycled);
  await b.helpers.transaction(recycled, '.agent-run-lease.sqlite', (db) => {
    const record = JSON.parse(
      db.prepare('SELECT value FROM lease').get().value,
    );
    record.identity = 'prior-start';
    record.groups = [{ pid: process.pid, identity: 'prior-start' }];
    db.prepare('UPDATE lease SET value=?').run(JSON.stringify(record));
  });
  await (await b.helpers.acquireLease(recycled)).release();
  const replacement = new Sandbox(t, b);
  const transferred = join(replacement.dir, 'transferred');
  const result = await b.api.runTask(
    {
      task: 'fix',
      repo: s.repo,
      model: 'sol',
      out: transferred,
      prompt: { kind: 'file', path: replacement.prompt },
    },
    {
      environment: replacement.env,
      onEvent(event) {
        if (event.kind !== 'finished') return;
        queueMicrotask(() => {
          const db = new DatabaseSync(
            join(transferred, '.agent-run-lease.sqlite'),
          );
          try {
            db.exec(
              "UPDATE lease SET value=json_set(value,'$.token','replacement')",
            );
            writeFileSync(join(transferred, '.end'), 'replacement owner');
          } finally {
            db.close();
          }
        });
      },
    },
  );
  assert.equal(result.evidenceWritten, false);
  assert.equal(text(join(transferred, '.end')), 'replacement owner');
  const out = join(s.dir, 'owned');
  s.mode('codex', 'hang');
  const active = s.start('fix', ['--model', 'sol'], { out });
  assert(await s.waitFor(() => s.calls().length > 0));
  assert.equal((await s.run('fix', ['--model', 'sol'], { out })).status, 1);
  assert.equal((await s.run('fix', ['--model', 'missing'], { out })).status, 2);
  assert(!existsSync(join(out, '.end')));
  active.kill('SIGTERM');
  assert.equal((await active.result).status, 143);
  // Record the full owned group before intentionally losing its anchor.
  const lost = new Sandbox(t, b);
  lost.stubScript(
    'codex',
    'echo $$ > "$STUB_DIR/native.pid"\ntrap "" TERM\nsleep 60\n',
  );
  const lostOut = join(lost.dir, 'lost-anchor');
  const parent = lost.start('fix', ['--model', 'sol'], { out: lostOut });
  assert(await lost.waitFor(() => existsSync(join(lost.stub, 'native.pid'))));
  await sleep(100);
  const lease = await b.helpers.transaction(
    lostOut,
    '.agent-run-lease.sqlite',
    (db) =>
      JSON.parse(db.prepare('SELECT value FROM lease WHERE id=1').get().value),
  );
  const group = lease.groups[0];
  assert(group);
  const members = b.helpers.groupMembers(group.pid);
  assert(members?.length > 1);
  try {
    rmSync(join(lostOut, 'STATUS.md'));
    mkdirSync(join(lostOut, 'STATUS.md'));
    process.kill(group.pid, 'SIGKILL');
    assert.equal((await parent.result).status, 1);
    const evidence = text(join(lostOut, '.end'));
    assert.match(evidence, /^EXIT=1 CLI=codex MODEL=gpt-6\.2-sol\nSTOP\nreason=cleanup-unconfirmed\n$/);
    const contender = await lost.run(
      'fix',
      ['--model', 'sol', '--timeout', '1s'],
      { out: lostOut },
    );
    assert.equal(contender.status, 1);
    assert.equal(text(join(lostOut, '.end')), evidence);
  } finally {
    for (const member of members)
      if (
        b.helpers.processIdentity(member.pid) === member.identity &&
        alive(member.pid)
      )
        process.kill(member.pid, 'SIGKILL');
    assert(
      await lost.waitFor(() => members.every((member) => !alive(member.pid))),
    );
  }
  // Lose only the recorded progress probe's anchor while the provider returns a limit.
  for (const [timeout, expectedCode] of [['20s', 1], ['2s', 124]]) {
    const aux = new Sandbox(t, b);
    const auxOut = join(aux.dir, 'probe-output');
    const ready = join(aux.stub, 'probe.pid');
    aux.installStub(
      'git',
      `#!/bin/sh
if [ "$3" = status ]; then
  if [ -e "$STUB_DIR/baseline" ]; then echo $$ > "$STUB_DIR/probe.pid"; exec sleep 8; fi
  touch "$STUB_DIR/baseline"
fi
exec /usr/bin/git "$@"
`,
    );
    aux.stubScript(
      'codex',
      'while [ ! -f "$STUB_DIR/probe.pid" ]; do sleep 0.1; done; echo "usage limit reached" >&2; exit 1\n',
    );
    const run = aux.start('implement', ['--timeout', timeout], {
      out: auxOut,
      env: { AGENT_RUN_GIT_POLL_SECONDS: '0.2' },
    });
    assert(await aux.waitFor(() => existsSync(ready)));
    const probePid = Number(text(ready));
    const records = await b.helpers.transaction(
      auxOut,
      '.agent-run-lease.sqlite',
      (db) =>
        JSON.parse(db.prepare('SELECT value FROM lease').get().value).groups,
    );
    const probe = records.find((g) =>
      b.helpers.groupMembers(g.pid)?.some((m) => m.pid === probePid),
    );
    assert(probe && b.helpers.processIdentity(probe.pid) === probe.identity);
    const identity = b.helpers.processIdentity(probePid);
    try {
      process.kill(probe.pid, 'SIGKILL');
      assert.equal((await run.result).status, expectedCode);
      assert.match(text(join(auxOut, '.end')), expectedCode === 124
        ? /reason=timeout cleanup=unconfirmed\n$/ : /reason=cleanup-unconfirmed\n$/);
      assert.equal(aux.calls('agy').length, 0);
      assert.deepEqual(aux.jsonl('runs.jsonl').map((r) => [r.exit_code, r.result]), [[1, 'limit']]);
    } finally {
      if (
        identity &&
        b.helpers.processIdentity(probePid) === identity &&
        alive(probePid)
      )
        process.kill(probePid, 'SIGKILL');
    }
  }
});
test('TS.sigint_and_exit_collisions', async (t) => {
  const s = new Sandbox(t, b);
  for (const code of [2, 75, 78, 124, 143]) {
    s.stubScript('codex', `exit ${code}\n`);
    const out = join(s.dir, `exit${code}`);
    assert.equal((await s.run('fix', ['--model', 'sol'], { out })).status, 1);
    assert(text(join(out, '.end')).includes(`cli_exit=${code}`));
    assert.equal(s.jsonl('runs.jsonl').at(-1).exit_code, code);
  }
  s.stubScript('codex', 'kill -TERM $$\n');
  assert.equal((await s.run('fix', ['--model', 'sol'])).status, 1);
  s.mode('codex', 'hang');
  s.installStub('codex', b.stub);
  const p = s.start('fix', ['--model', 'sol'], { out: join(s.dir, 'int') });
  assert(await s.waitFor(() => s.calls('codex').length > 0));
  await sleep(300);
  p.kill('SIGINT');
  assert.equal((await p.result).status, 143);
  assert.match(text(join(s.dir, 'int/.end')), /terminated/);
  assert(!alive(+s.calls('codex').at(-1).PID));
});
test('TS.live_gate_never_runs_in_ci', (t) => {
  const s = new Sandbox(t, b);
  for (const env of [
    { AGENT_RUN_LIVE: '' },
    { AGENT_RUN_LIVE: '1', CI: 'true' },
    { AGENT_RUN_LIVE: '1', GITHUB_ACTIONS: 'true' },
  ]) {
    const r = spawnSync(
      process.execPath,
      ['scripts/launcher-live.mjs', '--cli', 'codex', '--model', 'sol'],
      { env: { ...s.env, ...env }, encoding: 'utf8' },
    );
    assert.match(r.stdout, /SKIP launcher live/);
    assert.equal(s.calls().length, 0);
  }
});
test('TS.secret_canary_and_safe_prompts', async (t) => {
  const s = new Sandbox(t, b);
  const canary = 'long-private-canary-8a2cf';
  const env = { ANTHROPIC_API_KEY: canary };
  const secretOut = join(s.dir, 'out-' + canary);
  const secretRepo = join(s.dir, canary);
  s.git(['init', '-q', secretRepo]);
  const held = await b.helpers.acquireLease(secretOut);
  try {
    const busy = await b.api.runTask(
      {
        task: 'fix',
        repo: s.repo,
        out: secretOut,
        prompt: { kind: 'file', path: s.prompt },
      },
      { environment: { ...s.env, ...env } },
    );
    assert.equal(busy.exitCode, 1);
    assert(!JSON.stringify(busy).includes(canary));
    assert.equal(
      (
        await s.run('fix', ['--tmux'], {
          out: secretOut,
          env: { ...env, AGENT_RUN_TMUX_PATH: join(s.bin, 'codex') },
        })
      ).status,
      1,
    );
  } finally {
    await held.release();
  }
  s.installStub('tmux', text('tests/launcher/support/tmux_stub.sh'));
  const handoff = await s.run('fix', ['--tmux'], {
    out: secretOut,
    repo: secretRepo,
    env,
  });
  assert.equal(handoff.status, 2);
  assert(!handoff.stdout.includes(canary));
  assert(!existsSync(join(s.stub, 'tmux.calls')));
  s.stubScript(
    'codex',
    'printf "%s%70s" "$ANTHROPIC_API_KEY" "" >&2\necho "usage limit reached $ANTHROPIC_API_KEY; try again in 2 hours" >&2\nexit 1\n',
  );
  const r = await s.run('fix', ['--model', 'sol'], { env });
  assert.equal(r.status, 75);
  for (const name of ['runs.jsonl', 'limits.jsonl'])
    assert(!text(join(s.state, name)).includes(canary));
  for (const name of ['STATUS.md', '.end'])
    assert(!text(join(s.singleOut(), name)).includes(canary));
  assert(!text(join(s.state, 'limits.jsonl')).includes(canary.slice(-8)));
  assert(!r.stderr.includes(canary));
  const p = await s.plan('fix', [], {
    env: { ...env, AGENT_RUN_STATE_DIR: join(s.dir, canary) },
  });
  assert(!JSON.stringify(p).includes(canary));
  assert.equal((await s.run('fix', ['--bot', canary], { env })).status, 2);
  assert.match(
    text(join(s.singleOut(), 'prompt.md')),
    /Never use pkill, killall or pattern-based killing/,
  );
  assert.match(text(join(s.singleOut(), 'prompt.md')), /started and recorded/);
  assert.equal(
    b.helpers.redact('testbot ok t k o', {
      OPENAI_API_KEY: 'o',
      ANTHROPIC_API_KEY: 'k',
      CLAUDE_CODE_OAUTH_TOKEN: 't',
    }),
    'testbot ok t k o',
  );
});

test('TS.recovery_recognizes_an_exited_unreaped_owner', async (t) => {
  const s = new Sandbox(t, b);
  const out = join(s.dir, 'zombie-owner');
  const pidFile = join(s.stub, 'owned-child.pid');
  const holder = spawn('/bin/sh', ['-c', 'sleep 0.3 & echo $! > "$1"; exec sleep 15', 'fixture', pidFile], { stdio: 'ignore' });
  const done = new Promise((resolve, reject) => holder.once('error', reject).once('exit', resolve));
  try {
    assert(await s.waitFor(() => existsSync(pidFile)));
    const pid = Number(text(pidFile));
    const stat = () => text(`/proc/${pid}/stat`).split(') ')[1].split(' ');
    assert(await s.waitFor(() => stat()[0] === 'Z'));
    await b.helpers.acquireLease(out);
    await b.helpers.transaction(out, '.agent-run-lease.sqlite', (db) => {
      db.prepare("UPDATE lease SET value=json_set(value, '$.pid', ?, '$.identity', ?)").run(pid, stat()[19]);
    });
    const recovered = await b.helpers.acquireLease(out);
    await recovered.release();
  } finally {
    holder.kill('SIGTERM');
    await done;
  }
});
