import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readlinkSync,
  readdirSync,
  renameSync,
  rmSync,
  symlinkSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { manifest } from '../../distribution/manifest.mjs';
import {
  validateRelease,
  validateProof,
  checkStableOrder,
} from '../../distribution/release-check.mjs';
import { launcherInputs } from '../../scripts/launcher-inputs.mjs';
import { fixtureBuild } from './support/build.mjs';
import { Sandbox, text } from './support/sandbox.mjs';
let b;
before(async () => {
  b = await fixtureBuild({ after() {} });
});
after(() => rmSync(b.dir, { recursive: true, force: true }));
const version = JSON.parse(text('package.json')).version;
function fixture(t) {
  const s = new Sandbox(t, b);
  const origin = join(s.dir, 'origin');
  const dir = join(origin, 'download', `v${version}`);
  mkdirSync(dir, { recursive: true });
  const artifact = join(dir, 'agent-run.mjs');
  copyFileSync(b.cli, artifact);
  const baseUrl = `file://${origin}`;
  const bytes = manifest({ version, artifact, baseUrl });
  writeFileSync(join(dir, 'agent-run-manifest.json'), bytes);
  s.env = {
    ...s.env,
    BASE_URL: baseUrl,
    INSTALL_VERSION: `v${version}`,
    INSTALL_DIR: join(s.home, 'bin'),
    AGENT_RUN_INSTALL_DATA_DIR: join(s.home, 'releases'),
    AGENT_RUN_NODE: process.execPath,
  };
  const install = (args = [], env = {}) =>
    spawnSync('sh', ['distribution/install.sh', ...args], {
      env: { ...s.env, ...env },
      encoding: 'utf8',
      timeout: 30000,
    });
  return {
    s,
    origin,
    dir,
    artifact,
    bytes,
    install,
    bin: join(s.home, 'bin/agent-run'),
  };
}
test('TS.bundle_smoke', async (t) => {
  const s = new Sandbox(t, b);
  const artifact = join(s.dir, 'agent-run.mjs');
  copyFileSync(b.cli, artifact);
  const original = s.build;
  s.build = { ...b, cli: artifact };
  const r = spawnSync(process.execPath, [artifact, '--version'], {
    cwd: s.home,
    env: s.env,
    encoding: 'utf8',
  });
  assert.equal(r.stdout, `agent-run v${version}\n`);
  assert.equal(
    spawnSync(process.execPath, [artifact, '--help'], {
      cwd: s.home,
      env: s.env,
    }).status,
    0,
  );
  assert.equal((await s.plan('implement')).candidates[0].alias, 'sol');
  s.mode('codex', 'limit', 'usage limit reached; try again in 2 hours');
  assert.equal((await s.run('implement')).status, 0);
  assert.deepEqual(
    s.jsonl('runs.jsonl').map((r) => r.result),
    ['limit', 'ok'],
  );
  s.build = original;
  assert.match(text(artifact), /BSD|Redistribution and use/);
});
test('TS.manifest_format_and_version', (t) => {
  const f = fixture(t);
  const hash = createHash('sha256').update(text(f.artifact)).digest('hex');
  assert.equal(
    f.bytes,
    JSON.stringify(
      {
        schema: 1,
        version,
        tag: `v${version}`,
        assets: {
          node: `file://${f.origin}/download/v${version}/agent-run.mjs`,
        },
        sha256: { node: hash },
      },
      null,
      2,
    ) + '\n',
  );
  for (const v of ['01.2.3', '1.2', '1.2.3\n', '1.2.3-beta'])
    assert.throws(() => manifest({ version: v, artifact: f.artifact }));
  assert.throws(() =>
    manifest({
      version,
      artifact: f.artifact,
      baseUrl: 'file:///origin' + String.fromCharCode(127),
    }),
  );
  assert.doesNotThrow(() =>
    checkStableOrder(
      [{ tagName: 'r99.0.0' }, { tagName: 'v1.0.bad' }],
      'v0.1.0',
    ),
  );
  assert.throws(() => checkStableOrder([{ tagName: 'v10.0.0' }], 'v2.0.0'));
  const s = f.s;
  const workflow = text('.github/workflows/release.yml');
  const script = (start, end) =>
    workflow.slice(workflow.indexOf(start), workflow.indexOf(end)).trim();
  const publish = workflow.split('\n').find((line) => line.includes('gh release create'));
  s.installStub('gh', '#!/bin/sh\ncase " $* " in *" --verify-tag "*) exit 17;; *) exit 0;; esac\n');
  assert.equal(spawnSync('sh', ['-ec', publish], { env: s.env }).status, 17);
  s.installStub('gh', '#!/bin/sh\nexit 17\n');
  const history = script('RELEASES_JSON=', '  ci:');
  const admission = spawnSync('bash', ['-ec', history], {
    cwd: s.dir,
    env: s.env,
    encoding: 'utf8',
  });
  assert.equal(admission.status, 17);
  const summary = join(s.dir, 'summary');
  s.installStub(
    'gh',
    `#!/bin/sh
case "$*" in *latestRelease*) echo v0.0.9;; *) exit 17;; esac
`,
  );
  const recovery = script(
    'gh api graphql',
    'gh release edit "$TAG" --prerelease=false',
  );
  assert.equal(
    spawnSync('bash', ['-ec', recovery], {
      cwd: s.dir,
      env: { ...s.env, GITHUB_STEP_SUMMARY: summary },
    }).status,
    0,
  );
  assert.match(text(summary), /v0\.0\.9/);
  s.installStub('gh', '#!/bin/sh\nexit 17\n');
  assert.equal(
    spawnSync('bash', ['-ec', recovery], {
      cwd: s.dir,
      env: { ...s.env, GITHUB_STEP_SUMMARY: summary },
    }).status,
    17,
  );
  assert.match(
    workflow,
    /build:\n\s+if: always\(\) && !cancelled\(\) && needs\.ci\.result == 'success'/,
  );
  assert.match(
    workflow,
    /package:\n\s+if: always\(\) && !cancelled\(\) && needs\.build\.result == 'success'/,
  );

  writeFileSync(
    join(s.repo, 'package.json'),
    JSON.stringify({ version, private: true }),
  );
  writeFileSync(
    join(s.repo, 'package-lock.json'),
    JSON.stringify({ version, packages: { '': { version } } }),
  );
  s.git(['-C', s.repo, 'add', '.']);
  s.git([
    '-C',
    s.repo,
    '-c',
    'user.name=Fixture',
    '-c',
    'user.email=fixture@example.invalid',
    'commit',
    '-qm',
    'release fixture',
  ]);
  s.git(['-C', s.repo, 'update-ref', 'refs/remotes/origin/main', 'HEAD']);
  s.git(['-C', s.repo, 'tag', `v${version}`]);
  assert.throws(() =>
    validateRelease({ root: s.repo, tag: `v${version}`, requireProof: false }),
  );
  s.git(['-C', s.repo, 'tag', '-d', `v${version}`]);
  s.git([
    '-C',
    s.repo,
    '-c',
    'user.name=Fixture',
    '-c',
    'user.email=fixture@example.invalid',
    'tag',
    '-a',
    `v${version}`,
    '-m',
    'fixture',
  ]);
  assert.equal(
    validateRelease({ root: s.repo, tag: `v${version}`, requireProof: false })
      .version,
    version,
  );
  assert.throws(() =>
    validateRelease({
      root: s.repo,
      tag: `v${version}`,
      requireProof: false,
      published: [
        { tagName: `v${version}`, isDraft: false, isPrerelease: false },
      ],
    }),
  );
  assert.throws(() => validateRelease({ root: s.repo, tag: `v${version}` }));
  mkdirSync(join(s.repo, 'docs/review'), { recursive: true });
  const proof = {
    schema: 1,
    version,
    inputs_sha256: launcherInputs(s.repo),
    candidate_sha: s.git(['-C', s.repo, 'rev-parse', 'HEAD']).trim(),
    artifact_sha256: hash,
    tools: {
      node: '24.22.3',
      npm: '11.19.1',
      claude: 'fixture',
      codex: 'fixture',
      agy: 'fixture',
    },
    checks: {
      claude: 'PASS',
      codex: 'PASS',
      agy: 'PASS',
      'stub-failover': 'PASS',
    },
  };
  const page = () =>
    writeFileSync(
      join(s.repo, 'docs/review/agent-run-launcher-live.md'),
      '```json\n' + JSON.stringify(proof) + '\n```',
    );
  page();
  assert.throws(
    () => validateProof(s.repo, { version, artifact: f.artifact }),
    /embedded build identity/,
  );
  const proofArtifact = join(s.dir, 'proof.mjs');
  writeFileSync(
    proofArtifact,
    'console.log(JSON.stringify(' +
      JSON.stringify({ version, inputs_sha256: proof.inputs_sha256 }) +
      '))',
  );
  proof.artifact_sha256 = createHash('sha256')
    .update(text(proofArtifact))
    .digest('hex');
  page();
  assert(validateProof(s.repo, { version, artifact: proofArtifact }));
  proof.checks.agy = 'PENDING';
  page();
  assert.throws(() => validateProof(s.repo, { version }));
  proof.checks.agy = 'PASS';
  proof.inputs_sha256 = '0'.repeat(64);
  page();
  assert.throws(() => validateProof(s.repo, { version }));
});
test('TS.installer_checksum_origin_and_pin', (t) => {
  const f = fixture(t);
  let r = f.install();
  assert.equal(r.status, 0, r.stderr);
  const target = readlinkSync(f.bin);
  const prior = text(target);
  writeFileSync(f.artifact, text(f.artifact) + '\n// corruption\n');
  r = f.install();
  assert.notEqual(r.status, 0);
  assert.equal(readlinkSync(f.bin), target);
  assert.equal(text(target), prior);
  copyFileSync(b.cli, f.artifact);
  for (const corrupt of [
    f.bytes.replace(
      `file://${f.origin}/download/`,
      `file://${f.origin}/replacement/`,
    ),
    f.bytes.replace(`"v${version}"`, '"v9.9.9"'),
    f.bytes.replace('"schema": 1,', '"schema": 1,\n  "schema": 1,'),
  ]) {
    writeFileSync(join(f.dir, 'agent-run-manifest.json'), corrupt);
    assert.notEqual(f.install().status, 0);
    assert.equal(readlinkSync(f.bin), target);
  }
});
test('TS.local_smoke_checks_the_packaged_digest', (t) => {
  const f = fixture(t);
  const path = join(f.dir, 'agent-run-manifest.json');
  const packaged = manifest({ version, artifact: f.artifact });
  const relocate = () => spawnSync(process.execPath, ['distribution/relocate-manifest.mjs', path], {
    env: f.s.env, encoding: 'utf8',
  });
  for (const corrupt of [true, false]) {
    const digest = JSON.parse(packaged).sha256.node;
    writeFileSync(path, corrupt ? packaged.replace(digest, '0'.repeat(64)) : packaged);
    const relocated = relocate();
    assert.equal(relocated.status, 0, relocated.stderr);
    const installed = f.install();
    if (corrupt) {
      assert.notEqual(installed.status, 0);
      assert.match(installed.stderr, /checksum/);
    } else assert.equal(installed.status, 0, installed.stderr);
  }
});

test('TS.installer_runtime_and_rollback', async (t) => {
  const f = fixture(t);
  const installs = await Promise.all(
    [1, 2].map(
      () =>
        new Promise((resolve, reject) => {
          const child = spawn('sh', ['distribution/install.sh'], {
            env: f.s.env,
            stdio: 'ignore',
          });
          child.once('error', reject);
          child.once('exit', resolve);
        }),
    ),
  );
  assert.deepEqual(installs, [0, 0]);
  const versionDir = join(f.s.env.AGENT_RUN_INSTALL_DATA_DIR, `v${version}`);
  assert(!readdirSync(versionDir).some((n) => n.startsWith('.stage.')));
  const otherNode = join(f.s.bin, 'verified } node');
  symlinkSync(process.execPath, otherNode);
  let r = f.install([], { AGENT_RUN_NODE: otherNode });
  assert.equal(r.status, 0, r.stderr);
  const rebound = spawnSync(f.bin, ['--version'], {
    env: { PATH: '/usr/bin:/bin', HOME: f.s.home },
    encoding: 'utf8',
  });
  assert.equal(rebound.status, 0, rebound.stderr);
  assert.equal(rebound.stdout, `agent-run v${version}\n`);
  const alternate = version.replace(/\d+$/, (patch) => String(BigInt(patch) + 1n));
  const altDir = join(f.origin, 'download', 'v' + alternate);
  mkdirSync(altDir);
  const altArtifact = join(altDir, 'agent-run.mjs');
  writeFileSync(
    altArtifact,
    `
    import {execFileSync} from 'node:child_process';
    if(process.argv[2]==='--version') console.log('agent-run v${alternate}');
    else execFileSync(process.execPath,[${JSON.stringify(b.cli)},...process.argv.slice(2)],{stdio:'inherit'});
  `,
  );
  writeFileSync(
    join(altDir, 'agent-run-manifest.json'),
    manifest({
      version: alternate,
      artifact: altArtifact,
      baseUrl: f.s.env.BASE_URL,
    }),
  );
  const paused = join(f.s.stub, 'paused');
  const resume = join(f.s.stub, 'resume');
  f.s.installStub(
    'sh',
    `#!/bin/sh
case "$1" in */v${version}/assets/local-install.sh)
  /bin/sh "$@" || exit 1
  touch "${paused}"
  for i in $(seq 1 100); do [ ! -f "${resume}" ] || exit 0; sleep 0.1; done
  exit 1;;
esac
exec /bin/sh "$@"
`,
  );
  const installPin = (tag) =>
    new Promise((resolve, reject) => {
      const child = spawn('/bin/sh', ['distribution/install.sh'], {
        env: { ...f.s.env, INSTALL_VERSION: tag },
        stdio: 'ignore',
      });
      child.once('error', reject);
      child.once('exit', resolve);
    });
  const first = installPin('v' + version);
  assert(await f.s.waitFor(() => existsSync(paused)));
  const second = installPin('v' + alternate);
  try {
    assert(
      await f.s.waitFor(
        () =>
          readdirSync(f.s.env.AGENT_RUN_INSTALL_DATA_DIR).some(
            (n) =>
              n.startsWith('.stage.') &&
              existsSync(
                join(f.s.env.AGENT_RUN_INSTALL_DATA_DIR, n, '.agent-run-owned'),
              ),
          ) ||
          existsSync(join(f.s.env.AGENT_RUN_INSTALL_DATA_DIR, 'v' + alternate)),
      ),
    );
  } finally {
    writeFileSync(resume, '');
  }
  assert.deepEqual(await Promise.all([first, second]), [0, 0]);
  const active = readlinkSync(f.bin).slice(0, -'/agent-run'.length);
  assert.equal(
    readlinkSync(join(f.s.home, '.config/spark-agents/routing.toml')),
    join(active, 'assets/routing.toml'),
  );
  rmSync(join(f.s.bin, 'sh'));
  assert.equal(f.install().status, 0);
  const assets = join(versionDir, 'assets');
  const profile = join(assets, 'astra.config.toml');
  const original = text(profile);
  writeFileSync(profile, 'modified');
  assert.match(f.install().stderr, /immutable version mismatch/);
  writeFileSync(profile, original);
  renameSync(assets, assets + '.original');
  symlinkSync(assets + '.original', assets);
  assert.notEqual(f.install().status, 0);
  rmSync(assets);
  renameSync(assets + '.original', assets);
  assert.equal(f.install().status, 0);
  assert.equal(
    spawnSync(f.bin, ['--help'], {
      env: { PATH: '/usr/bin:/bin', HOME: f.s.home },
    }).status,
    0,
  );
  const target = readlinkSync(f.bin);
  const bad = join(f.s.home, 'not-directory');
  writeFileSync(bad, 'preserve');
  r = f.install([], {
    CODEX_HOME: bad,
    XDG_CONFIG_HOME: join(f.s.home, 'new-config'),
  });
  assert.notEqual(r.status, 0);
  assert.equal(readlinkSync(f.bin), target);
  assert(existsSync(join(f.s.home, 'new-config/spark-agents/routing.toml')));
  assert(
    existsSync(
      join(f.s.home, 'releases', `v${version}`, 'assets/routing.toml'),
    ),
  );
  const fake = join(f.s.bin, 'old-node');
  writeFileSync(
    fake,
    '#!/bin/sh\n# Never use pkill, killall or pattern-based killing. Kill only PIDs/process groups you started and recorded.\nexit 1\n',
    { mode: 0o755 },
  );
  assert.notEqual(f.install([], { AGENT_RUN_NODE: fake }).status, 0);
  rmSync(f.bin);
  writeFileSync(f.bin, 'foreign');
  const foreignConfig = join(f.s.dir, 'foreign-config');
  assert.notEqual(f.install([], { XDG_CONFIG_HOME: foreignConfig }).status, 0);
  assert(!existsSync(foreignConfig));
  assert.equal(text(f.bin), 'foreign');
  rmSync(f.bin);
  const folder = join(f.s.home, 'releases', 'caller');
  mkdirSync(folder);
  const notes = join(folder, 'agent-run');
  writeFileSync(notes, 'caller notes');
  symlinkSync(folder, f.bin);
  assert.notEqual(f.install().status, 0);
  assert.equal(text(notes), 'caller notes');
  rmSync(f.bin);
  const source = join(f.s.dir, 'source-checkout');
  mkdirSync(join(source, 'bin'), { recursive: true });
  writeFileSync(join(source, 'bin/agent-run'), 'source wrapper');
  symlinkSync(join(source, 'bin/agent-run'), f.bin);
  assert.notEqual(f.install().status, 0);
  const routing = join(f.s.home, '.config/spark-agents/routing.toml');
  rmSync(routing);
  const checkoutAssets = join(source, 'src/launcher/assets');
  mkdirSync(checkoutAssets, { recursive: true });
  writeFileSync(join(checkoutAssets, 'routing.toml'), 'source settings');
  symlinkSync(join(checkoutAssets, 'routing.toml'), routing);
  assert.notEqual(f.install(['--replace-source-link', source]).status, 0);
  assert.equal(readlinkSync(f.bin), join(source, 'bin/agent-run'));
  assert.equal(readlinkSync(routing), join(checkoutAssets, 'routing.toml'));
  rmSync(routing);
  const foreignRouting = join(folder, 'routing.toml');
  writeFileSync(foreignRouting, 'caller settings');
  symlinkSync(foreignRouting, routing);
  assert.equal(f.install(['--replace-source-link', source]).status, 0);
  assert.equal(readlinkSync(routing), foreignRouting);
  assert.equal(readlinkSync(f.bin), target);
});
test('TS.release_install_dry_run', (t) => {
  const f = fixture(t);
  const r = f.install(['--dry-run'], {
    AGENT_RUN_NODE: join(f.s.dir, 'missing'),
  });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /dry-run/);
  for (const path of [
    f.bin,
    f.s.env.AGENT_RUN_INSTALL_DATA_DIR,
    '.local/shims/agy',
    '.codex/astra.config.toml',
    '.config/spark-agents/routing.toml',
  ])
    assert(r.stdout.includes(path));
  assert.equal(f.install(['--from-checkout', '']).status, 2);
  assert.equal(f.install(['--replace-source-link', '--dry-run']).status, 2);
  assert.match(
    f.install(['--dry-run'], { INSTALL_VERSION: 'v0.1.0\nextraneous' }).stderr,
    /invalid pinned version/,
  );
  assert.equal(f.install(['--dry-run'], { HOME: '' }).status, 0);
  assert(!existsSync(f.bin));
  assert(!existsSync(join(f.s.home, 'releases')));
  assert(!existsSync(join(f.s.home, '.config')));
});

test('TS.installer_refuses_a_linked_root_and_a_linked_ownership_marker', (t) => {
  const f = fixture(t);
  const root = f.s.env.AGENT_RUN_INSTALL_DATA_DIR;
  const other = join(f.s.dir, 'other');
  mkdirSync(other);
  symlinkSync(other, root);
  const mode = statSync(other).mode;
  assert.notEqual(f.install().status, 0);
  assert.equal(statSync(other).mode, mode);
  rmSync(root);
  const prior = join(root, 'v0.0.1');
  mkdirSync(prior, { recursive: true });
  mkdirSync(f.s.env.INSTALL_DIR);
  const wrapper = join(prior, 'agent-run');
  writeFileSync(wrapper, 'caller-owned');
  symlinkSync(wrapper, join(prior, '.agent-run-owned'));
  symlinkSync(wrapper, f.bin);
  assert.notEqual(f.install().status, 0);
  assert.equal(readlinkSync(f.bin), wrapper);
});

test('TS.installer_preserves_helper_from_non_version_directory', (t) => {
  const f = fixture(t);
  const prior = join(f.s.env.AGENT_RUN_INSTALL_DATA_DIR, 'other\nv1.0.0', 'assets');
  mkdirSync(prior, { recursive: true });
  writeFileSync(join(prior, '../.agent-run-owned'), '');
  const target = join(prior, 'routing.toml');
  writeFileSync(target, 'prior routing');
  const config = join(f.s.home, '.config/spark-agents');
  mkdirSync(config, { recursive: true });
  const link = join(config, 'routing.toml');
  symlinkSync(target, link);
  const installed = f.install();
  assert.equal(installed.status, 0, installed.stderr);
  assert.equal(readlinkSync(link), target);
});

test('TS.interrupted_installer_releases_only_its_acquired_lock', async (t) => {
  const f = fixture(t);
  const ready = join(f.s.stub, 'acquired');
  const resume = join(f.s.stub, 'resume');
  f.s.installStub('mkdir', `#!/bin/sh
/bin/mkdir "$@" || exit 1
case "$1" in */.activation-lock)
  touch "${ready}"
  for i in $(seq 1 100); do [ ! -f "${resume}" ] || exit 0; sleep 0.05; done;;
esac
`);
  const child = spawn('/bin/sh', ['distribution/install.sh'], { env: f.s.env, stdio: 'ignore' });
  const result = new Promise((resolve, reject) => child.once('error', reject).once('exit', resolve));
  try {
    assert(await f.s.waitFor(() => existsSync(ready)));
    child.kill('SIGTERM');
  } finally {
    writeFileSync(resume, '');
    await result;
  }
  assert.equal(child.exitCode, 1);
  assert(!existsSync(join(f.s.env.AGENT_RUN_INSTALL_DATA_DIR, '.activation-lock')));
  assert(!existsSync(f.bin));
});

test('TS.stub_proof_hashes_the_artifact_that_executed', (t) => {
  const s = new Sandbox(t, b);
  const source = join(s.dir, 'candidate.mjs');
  copyFileSync(b.cli, source);
  const hash = createHash('sha256').update(text(source)).digest('hex');
  s.installStub('git', `#!/bin/sh
if [ "$1" = init ]; then printf 'process.exit(42)' > "${source}"; fi
exec /usr/bin/git "$@"
`);
  const result = spawnSync(process.execPath, [
    'scripts/launcher-live.mjs', '--stub-failover', '--artifact', source,
  ], { env: { ...s.env, AGENT_RUN_LIVE: '1' }, encoding: 'utf8', timeout: 20000 });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(text(source), 'process.exit(42)');
  assert.match(result.stdout, new RegExp('artifact_sha256=' + hash));
});

test('TS.installs_with_distinct_release_roots_share_bin_ownership', async (t) => {
  const f = fixture(t);
  const ready = join(f.s.stub, 'first-ready');
  const resume = join(f.s.stub, 'resume-first');
  const contended = join(f.s.stub, 'contended');
  f.s.installStub('mkdir', `#!/bin/sh
if ! /bin/mkdir "$@"; then
  case "$1" in */.agent-run-bin-lock) touch "${contended}";; esac
  exit 1
fi
`);
  f.s.installStub('sh', `#!/bin/sh
if [ "$FIRST" = yes ]; then
  touch "${ready}"
  for i in $(seq 1 100); do [ ! -f "${resume}" ] || break; sleep 0.1; done
fi
exec /bin/sh "$@"
`);
  const install = (env) => new Promise((resolve, reject) => {
    const child = spawn('/bin/sh', ['distribution/install.sh'], {
      env: { ...f.s.env, ...env }, stdio: 'ignore',
    });
    child.once('error', reject).once('exit', resolve);
  });
  const first = install({ FIRST: 'yes' });
  let second;
  try {
    assert(await f.s.waitFor(() => existsSync(ready)));
    second = install({ AGENT_RUN_INSTALL_DATA_DIR: join(f.s.dir, 'second-root') });
    await Promise.race([second, f.s.waitFor(() => existsSync(contended), 5)]);
  } finally {
    writeFileSync(resume, '');
  }
  assert.deepEqual(await Promise.all([first, second]), [0, 1]);
  assert.equal(readlinkSync(f.bin), join(f.s.env.AGENT_RUN_INSTALL_DATA_DIR, 'v' + version, 'agent-run'));
});
