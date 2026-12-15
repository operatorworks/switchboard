import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { launcherInputs } from '../scripts/launcher-inputs.mjs';
import { semver } from './manifest.mjs';
const git = (root, ...args) =>
  execFileSync('git', args, {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
const compare = (a, b) => {
  const x = a.replace(/^v/, '').split('.').map(BigInt),
    y = b.replace(/^v/, '').split('.').map(BigInt);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i] ? 1 : -1;
  return 0;
};
export function validateProof(root, { version, artifact } = {}) {
  const source = readFileSync(
    resolve(root, 'docs/review/agent-run-launcher-live.md'),
    'utf8',
  );
  const blocks = [...source.matchAll(/```json\s*\n([\s\S]*?)\n```/g)];
  if (blocks.length !== 1) throw new Error('one proof record required');
  const proof = JSON.parse(blocks[0][1]);
  if (
    proof.schema !== 1 ||
    proof.version !== version ||
    proof.inputs_sha256 !== launcherInputs(root) ||
    !/^[0-9a-f]{40}$/.test(proof.candidate_sha) ||
    !/^[0-9a-f]{64}$/.test(proof.artifact_sha256)
  )
    throw new Error('stale or malformed proof');
  for (const key of ['claude', 'codex', 'agy', 'stub-failover'])
    if (proof.checks?.[key] !== 'PASS') throw new Error('live proof pending');
  for (const key of ['node', 'npm', 'claude', 'codex', 'agy'])
    if (
      typeof proof.tools?.[key] !== 'string' ||
      !proof.tools[key] ||
      /[\r\n]/.test(proof.tools[key])
    )
      throw new Error('tool version missing');
  if (
    artifact &&
    createHash('sha256').update(readFileSync(artifact)).digest('hex') !==
      proof.artifact_sha256
  )
    throw new Error('artifact proof mismatch');
  if (artifact) {
    const identity = JSON.parse(
      execFileSync(
        process.execPath,
        [resolve(artifact), '--internal-build-identity'],
        { encoding: 'utf8', timeout: 10000 },
      ),
    );
    if (
      identity.version !== version ||
      identity.inputs_sha256 !== proof.inputs_sha256
    )
      throw new Error('embedded build identity mismatch');
  }
  return proof;
}
export function checkStableOrder(published, tag) {
  if (!Array.isArray(published)) throw new Error('release list required');
  for (const release of published) {
    if (
      !release.isDraft &&
      !release.isPrerelease &&
      release.tagName !== tag &&
      release.tagName?.startsWith('v') &&
      semver(release.tagName?.slice(1)) &&
      compare(release.tagName, tag) >= 0
    )
      throw new Error('stable release is not newer');
  }
}
export function validateRelease({
  root = process.cwd(),
  tag,
  published = [],
  main = 'origin/main',
  requireProof = true,
  artifact,
} = {}) {
  const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'));
  const lock = JSON.parse(
    readFileSync(resolve(root, 'package-lock.json'), 'utf8'),
  );
  if (
    !tag?.startsWith('v') ||
    !semver(tag.slice(1)) ||
    tag !== `v${pkg.version}` ||
    lock.version !== pkg.version ||
    lock.packages[''].version !== pkg.version ||
    pkg.private !== true
  )
    throw new Error('release version mismatch');
  if (git(root, 'cat-file', '-t', `refs/tags/${tag}`) !== 'tag')
    throw new Error('annotated tag required');
  const sha = git(root, 'rev-parse', `${tag}^{commit}`);
  if (sha !== git(root, 'rev-parse', 'HEAD'))
    throw new Error('candidate mismatch');
  git(root, 'merge-base', '--is-ancestor', sha, main);
  for (const release of published) {
    if (release.tagName === tag && !release.isDraft)
      throw new Error('release already exists');
  }
  checkStableOrder(published, tag);
  if (requireProof) validateProof(root, { version: pkg.version, artifact });
  return { version: pkg.version, tag, sha };
}
if (
  process.argv[1] &&
  resolve(process.argv[1]) === resolve('distribution/release-check.mjs')
) {
  const published = JSON.parse(process.env.RELEASES_JSON);
  console.log(
    JSON.stringify(
      validateRelease({
        tag: process.env.RELEASE_TAG,
        published,
        artifact: process.env.RELEASE_ARTIFACT,
      }),
    ),
  );
}
