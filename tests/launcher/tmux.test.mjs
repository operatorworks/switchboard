import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { rmSync, existsSync, mkdirSync } from 'node:fs';
import { join, relative } from 'node:path';

import { fixtureBuild } from './support/build.mjs';
import { Sandbox, text } from './support/sandbox.mjs';
let b;
before(async () => {
  b = await fixtureBuild({ after() {} }, [
    'config',
    'state',
    'limits',
    'shims',
    'environment',
    'run',
  ]);
});
after(() => rmSync(b.dir, { recursive: true, force: true }));
const ok = async (s, task = 'fix', args = ['--model', 'sol'], options = {}) => {
  const r = await s.run(task, args, options);
  assert.equal(r.status, 0, r.stderr);
  return r;
};
test('Tmux.test_tmux_session_is_named_with_the_agentrun_prefix', async (t) => {
  const s = new Sandbox(t, b);
  s.installStub('tmux', text('tests/launcher/support/tmux_stub.sh'));
  const invalidOut = join(s.dir, 'invalid-out');
  mkdirSync(join(invalidOut, 'run.log'), { recursive: true });
  const io = await s.run('fix', ['--tmux'], { out: invalidOut });
  assert.equal(io.status, 1);
  assert.match(io.stderr, /io/);
  const r = await ok(s, 'implement', [
    '--tmux',
    '--bot',
    'fixture',
    '--timeout',
    '30m',
  ]);
  const info = JSON.parse(r.stdout);
  assert(info.tmux_session.startsWith('agentrun-repo-implement-'));
  assert(info.tmux_session.endsWith(info.run_id));
  const lines = text(join(s.stub, 'tmux.calls')).trim().split('\n');
  assert.equal(lines.length, 1);
  assert(lines[0].startsWith(`new-session -d -s ${info.tmux_session} `));
  assert(lines[0].includes(`--run-id ${info.run_id}`));
  assert(lines[0].includes('AGENT_RUN_STATE_DIR='));
  assert(!lines[0].includes('--tmux'));
  assert.equal(s.calls().length, 0);
  const evidence = join(info.out, '.end');
  assert.equal((await s.run('fix', [], { out: info.out })).status, 1);
  assert.equal(existsSync(evidence), false);
  const token = /--reservation ([a-f0-9]+)/.exec(lines[0])[1];
  assert.equal(
    (await s.run('unknown', ['--reservation', token], { out: info.out }))
      .status,
    2,
  );
  assert.match(text(evidence), /reason=config/);
  s.installStub('tmux', '#!/bin/sh\ntouch "$STUB_DIR/ready"\nexec sleep 30\n');
  const handoff = s.start('fix', ['--tmux'], { out: info.out });
  assert(await s.waitFor(() => existsSync(join(s.stub, 'ready'))));
  handoff.kill('SIGTERM');
  assert.equal((await handoff.result).status, 143);
  assert.match(
    text(evidence),
    /^EXIT=143 .*\nSTOP\nreason=agent-run terminated\n$/,
  );
  s.installStub('tmux', '#!/bin/sh\nexit 1\n');
  assert.equal((await s.run('fix', ['--tmux'], { out: info.out })).status, 2);
  assert.match(text(evidence), /reason=tmux launch failed/);
  s.installStub(
    'tmux',
    '#!/bin/sh\n# Never use pkill, killall or pattern-based killing. Kill only PIDs/process groups you started and recorded.\nfor command do :; done\nAGENT_RUN_SERVER_SECRET=server-private-canary sh -c "$command"\n',
  );
  s.stubScript(
    'codex',
    `printenv AGENT_RUN_SERVER_SECRET > ${JSON.stringify(join(s.stub, 'server-secret'))} || true\n`,
  );
  await ok(s, 'fix', ['--tmux', '--model', 'sol', '--bot=-fixture'], {
    env: {
      AGENT_RUN_ROUTING: '',
      PATH: relative(process.cwd(), s.bin) + ':/usr/bin:/bin',
    },
  });
  assert.equal(text(join(s.stub, 'server-secret')), '');
});
test('Tmux.test_the_inner_run_inside_tmux_exports_the_same_run_id', async (t) => {
  const s = new Sandbox(t, b);
  await ok(s, 'fix', ['--model', 'sol', '--run-id', 'fixed-id-1']);
  assert.equal(s.calls('codex')[0].AGENT_RUN_ID, 'fixed-id-1');
  assert.equal(s.jsonl('runs.jsonl')[0].run_id, 'fixed-id-1');
});
