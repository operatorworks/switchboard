import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  readdirSync,
  readFileSync,
  writeFileSync,
  chmodSync,
  mkdirSync,
} from 'node:fs';
import { join } from 'node:path';
import { run, testEnvironment } from './support/exec.mjs';
export function verifyLauncher({ root, installed, consumer, compiler }) {
  const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  const files = readdirSync(join(installed, 'dist/launcher')).sort();
  assert.deepEqual(files, ['cli.js', 'index.d.ts', 'index.js', 'types.d.ts']);
  for (const file of ['index.d.ts', 'types.d.ts'])
    assert.doesNotMatch(
      readFileSync(join(installed, 'dist/launcher', file), 'utf8'),
      /smol-toml|esbuild|\.sh|\.toml|@openai|@anthropic|@ag-ui|@opentelemetry/,
    );
  for (const file of ['index.js', 'cli.js'])
    assert.match(
      readFileSync(join(installed, 'dist/launcher', file), 'utf8'),
      /Redistribution and use/,
    );
  const fixture = join(consumer, 'launcher-repo');
  mkdirSync(fixture);
  const stub = join(consumer, 'stub-codex');
  writeFileSync(
    stub,
    '#!/bin/sh\n# Never use pkill, killall or pattern-based killing. Kill only PIDs/process groups you started and recorded.\ncat >/dev/null\necho LAUNCHER_OK\n',
  );
  chmodSync(stub, 0o755);
  const environment = {
    ...testEnvironment(),
    HOME: consumer,
    AGENT_RUN_STATE_DIR: join(consumer, 'launcher-state'),
    AGENT_RUN_CODEX_PATH: stub,
  };
  environment.XDG_CONFIG_HOME = join(consumer, 'launcher-config');
  delete environment.AGENT_RUN_ROUTING;
  const bin = join(installed, 'bin/agent-run');
  assert.equal(
    run(process.execPath, [bin, '--version'], consumer, environment).trim(),
    `agent-run v${manifest.version}`,
  );
  assert.match(
    run(process.execPath, [bin, '--help'], consumer, environment),
    /agent-run/,
  );
  const prompt =
    'Reply only LAUNCHER_OK. Never use pkill, killall or pattern-based killing. Kill only PIDs/process groups you started and recorded.';
  const dry = JSON.parse(
    run(
      process.execPath,
      [bin, 'fix', '--repo', fixture, '--prompt', prompt, '--dry-run'],
      consumer,
      environment,
    ),
  );
  assert.equal(dry.candidates[0].alias, 'sol');
  writeFileSync(
    join(consumer, 'launcher-runtime.mjs'),
    `import assert from 'node:assert/strict';import{registerHooks}from'node:module';let phase='root';registerHooks({resolve(s,c,next){const r=next(s,c);if(phase==='root')assert(!r.url.includes('/launcher/'));else assert(!/\\/dist\\/(?:core|adapters)\\/|smol-toml|@openai|@anthropic|@opentelemetry/.test(r.url));return r;}});await import('${manifest.name}');phase='launcher';const api=await import('${manifest.name}/launcher');const result=await api.runTask({task:'fix',repo:${JSON.stringify(fixture)},prompt:{kind:'inline',text:${JSON.stringify(prompt)}},model:'sol'});assert.equal(result.exitCode,0);assert.equal(result.marker,'DONE');`,
  );
  run(process.execPath, ['launcher-runtime.mjs'], consumer, environment);
  writeFileSync(
    join(consumer, 'launcher-types.ts'),
    `import{runTask,planTask,loadRouting,LauncherConfigError}from'${manifest.name}/launcher';import type{RunTaskInput,RunResult,Routing,LaunchPlan,LauncherOptions}from'${manifest.name}/launcher';const input:RunTaskInput={task:'fix',repo:'/fixture',prompt:{kind:'inline',text:'fixture'},cli:'codex'};const options:LauncherOptions={signal:new AbortController().signal,onEvent:event=>{void event.kind;}};const result:RunResult=await runTask(input,options);const plan:LaunchPlan=await planTask(input);const routing:Routing=await loadRouting({repo:'/fixture'});void[result,plan,routing,LauncherConfigError];`,
  );
  const config = {
    compilerOptions: {
      target: 'ES2022',
      module: 'NodeNext',
      moduleResolution: 'NodeNext',
      strict: true,
      exactOptionalPropertyTypes: true,
      noUncheckedIndexedAccess: true,
      skipLibCheck: false,
      noEmit: true,
      types: ['node'],
    },
    files: ['launcher-types.ts'],
  };
  writeFileSync(join(consumer, 'launcher-types.json'), JSON.stringify(config));
  run(process.execPath, [compiler, '-p', 'launcher-types.json'], consumer);
  const negative = join(consumer, 'launcher-invalid.ts');
  writeFileSync(
    negative,
    `import type{RunTaskInput}from'${manifest.name}/launcher';const invalid:RunTaskInput={task:'fix',repo:'/fixture',prompt:{kind:'inline',text:'fixture'},cli:'opencode'};void invalid;`,
  );
  writeFileSync(
    join(consumer, 'launcher-invalid.json'),
    JSON.stringify({ ...config, files: ['launcher-invalid.ts'] }),
  );
  const rejected = spawnSync(
    process.execPath,
    [compiler, '-p', 'launcher-invalid.json'],
    { cwd: consumer, encoding: 'utf8' },
  );
  assert.notEqual(rejected.status, 0);
  assert.match(rejected.stdout, /not assignable/);
  console.log(
    'PASS installed launcher: isolated API/types/bin and sibling supervisor',
  );
}
