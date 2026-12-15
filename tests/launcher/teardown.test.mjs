import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { fixtureBuild } from './support/build.mjs';
import { Sandbox, text, alive } from './support/sandbox.mjs';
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
const end = (s) => text(join(s.singleOut(), '.end'));
test('Teardown.test_descendants_that_ignore_sigterm_are_killed_before_the_run_ends', async (t) => {
  const s = new Sandbox(t, b);
  s.stubScript(
    'codex',
    `sh -c 'trap "" TERM; echo $$ > "$STUB_DIR/orphan.pid"; sleep 30' &
echo started
sleep 60
`,
  );
  assert.equal(
    (
      await s.run('fix', [
        '--model',
        'sol',
        '--stall',
        '2s',
        '--timeout',
        '30s',
      ])
    ).status,
    1,
  );
  assert(!alive(+text(join(s.stub, 'orphan.pid'))));
  const trapped = join(s.dir, 'trapped');
  s.stubScript('codex', 'trap "" TERM\nexec sleep 60\n');
  assert.equal(
    (await s.run('fix', ['--model', 'sol', '--stall', '2s'], { out: trapped }))
      .status,
    1,
  );
  const row = s.jsonl('runs.jsonl').at(-1);
  assert.equal(row.exit_code, null);
  assert.equal(row.termination_signal, 'SIGKILL');
  assert.match(text(join(trapped, 'run.log')), /EXIT=- \(codex\)/);
  // Only the owned native supervisor loses enumeration. The controller can still verify drainage.
  const preload = join(s.dir, 'unknown-members.cjs');
  writeFileSync(
    preload,
    `
    if(process.argv.includes('--internal-supervise') && process.env.AGENT_RUN_CLI) {
      const fs=require('node:fs'), original=fs.readdirSync;
      fs.readdirSync=function(path,...args) {
        if(path==='/proc') throw new Error('fixture: unavailable');
        return original.call(this,path,...args);
      };
      require('node:module').syncBuiltinESMExports();
    }
  `,
  );
  s.stubScript(
    'codex',
    'sleep 10 & echo $! > "$STUB_DIR/unknown.pid"\nexit 0\n',
  );
  const unknown = await s.run('fix', ['--model', 'sol'], {
    env: { NODE_OPTIONS: '--require=' + preload },
  });
  assert.equal(unknown.status, 0, unknown.stderr);
  assert(!alive(+text(join(s.stub, 'unknown.pid'))));
});
test('Teardown.test_shimmed_test_commands_stay_in_the_agents_group_and_die_with_it', async (t) => {
  const s = new Sandbox(t, b);
  s.installStub(
    'pytest',
    '#!/bin/sh\necho $$ > "$STUB_DIR/pytest.pid"\nsleep 30\n',
  );
  s.stubScript('codex', 'pytest &\necho started\nsleep 60\n');
  assert.equal(
    (
      await s.run('fix', [
        '--model',
        'sol',
        '--stall',
        '2s',
        '--timeout',
        '30s',
      ])
    ).status,
    1,
  );
  assert(!alive(+text(join(s.stub, 'pytest.pid'))));
});
test('Teardown.test_sigterm_while_waiting_for_a_reset_still_writes_end', async (t) => {
  const s = new Sandbox(t, b);
  await b.helpers.setCooldown(
    s.state,
    'claude',
    new Date(Date.now() + 7200000),
    {},
  );
  const out = join(s.dir, 'waitout');
  const p = s.start(
    'review',
    ['--seat', 'opus', '--no-wait', '--wait', '--max-wait', '100h'],
    { out },
  );
  assert(
    await s.waitFor(
      () =>
        existsSync(join(out, 'STATUS.md')) &&
        text(join(out, 'STATUS.md')).includes('waiting-for-reset'),
    ),
  );
  p.kill('SIGTERM');
  assert.equal((await p.result).status, 143);
  assert.match(text(join(out, '.end')), /STOP/);
  assert.match(text(join(out, '.end')), /terminated/);
});
test('Teardown.test_sighup_kills_the_child_and_writes_end', async (t) => {
  const s = new Sandbox(t, b);
  s.mode('codex', 'hang');
  const out = join(s.dir, 'hupout');
  const p = s.start('fix', ['--model', 'sol'], { out });
  assert(await s.waitFor(() => s.calls('codex').length > 0));
  const pid = +s.calls('codex')[0].PID;
  p.kill('SIGHUP');
  assert.equal((await p.result).status, 143);
  assert.match(text(join(out, '.end')), /STOP/);
  assert(!alive(pid));
  assert.equal(s.jsonl('runs.jsonl').at(-1).exit_code, 143);
  assert.match(text(join(out, 'run.log')), /EXIT=143 \(codex\)/);
});
test('Teardown.test_an_old_end_file_does_not_survive_into_a_new_run', async (t) => {
  const s = new Sandbox(t, b);
  const out = join(s.dir, 'reused');
  mkdirSync(out);
  writeFileSync(join(out, '.end'), 'EXIT=0 CLI=codex MODEL=old\nDONE\n');
  s.mode('codex', 'slow');
  const p = s.start('fix', ['--model', 'sol'], { out });
  assert(await s.waitFor(() => s.calls().length > 0));
  assert(!existsSync(join(out, '.end')));
  assert.equal((await p.result).status, 0);
  assert.match(text(join(out, '.end')), /MODEL=gpt-6.2-sol/);
});
test('Teardown.test_a_signal_death_is_reported_as_128_plus_the_signal', async (t) => {
  const s = new Sandbox(t, b);
  s.mode('codex', 'kill');
  assert.equal((await s.run('fix', ['--model', 'sol'])).status, 137);
  assert.match(end(s), /EXIT=137/);
});
