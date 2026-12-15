import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';

import { fixtureBuild } from './support/build.mjs';
import { Sandbox, text } from './support/sandbox.mjs';
let b;
before(async () => {
  b = await fixtureBuild({ after() {} }, [
    'activity',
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
const ok = async (s, task = 'fix', args = ['--model', 'sol'], options = {}) => {
  const r = await s.run(task, args, options);
  assert.equal(r.status, 0, r.stderr);
  return r;
};
test('Progress.test_silent_edits_to_an_already_dirty_file_count_as_progress', async (t) => {
  const s = new Sandbox(t, b);
  s.stubScript(
    'claude',
    'for i in 1 2 3 4 5 6; do sleep 1; echo "edit $i" >> tracked.txt; done\n',
  );
  await ok(
    s,
    'design',
    ['--model', 'fable', '--stall', '2s', '--timeout', '60s'],
    { env: { AGENT_RUN_GIT_POLL_SECONDS: '0.5' } },
  );
  assert.equal(s.jsonl('runs.jsonl')[0].result, 'ok');
});
test('Progress.test_cpu_work_counts_as_progress', async (t) => {
  const s = new Sandbox(t, b);
  const anchor = spawnSync(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      `
    import {groupCpuTicks,groupMembers} from ${JSON.stringify(pathToFileURL(join(b.dir, 'private.mjs')).href)};
    const ticks=()=>groupMembers(process.pid).find(m=>m.pid===process.pid).ticks;
    const before=ticks(); const stop=performance.now()+250;
    while(performance.now()<stop){}
    process.exitCode = ticks()>before && groupCpuTicks(process.pid)===0n ? 0 : 1;
  `,
    ],
    { env: s.env, detached: true, timeout: 5000 },
  );
  assert.equal(anchor.status, 0);
  s.stubScript(
    'codex',
    `${JSON.stringify(process.execPath)} -e 'const until=Date.now()+3500;while(Date.now()<until){}'
`,
  );
  await ok(s, 'fix', ['--model', 'sol', '--stall', '1s', '--timeout', '60s'], {
    env: { AGENT_RUN_GIT_POLL_SECONDS: '600' },
  });
  assert.equal(s.jsonl('runs.jsonl')[0].result, 'ok');
});
test('Progress.test_every_candidate_stalling_is_stop_not_blocked', async (t) => {
  const s = new Sandbox(t, b);
  for (const cli of ['claude', 'codex', 'agy']) s.mode(cli, 'stall');
  const r = await b.api.runTask(
    {
      task: 'design',
      repo: s.repo,
      prompt: { kind: 'file', path: s.prompt },
      stall: '1s',
      timeout: '120s',
    },
    { environment: s.env },
  );
  assert.equal(r.exitCode, 1);
  assert.equal(r.reason, 'stall');
  assert.deepEqual(
    s.jsonl('runs.jsonl').map((r) => r.result),
    ['stall', 'stall', 'stall'],
  );
  assert.equal(end(s).split('\n')[1], 'STOP');
});
test('Progress.test_claude_streams_events_and_the_final_answer_lands_in_last_md', async (t) => {
  const s = new Sandbox(t, b);
  s.mode('claude', 'stream');
  await ok(s, 'design', ['--model', 'fable']);
  assert.match(
    s.calls('claude')[0].ARGV,
    /--output-format stream-json --verbose/,
  );
  assert.equal(text(join(s.singleOut(), 'last.md')), 'final answer\n');
});
