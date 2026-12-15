import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
export const semver = (value) =>
  typeof value === 'string' &&
  /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)$/.test(value);
export const releaseOrigin = 'https://github.com/operatorworks/switchboard/releases';
export function manifest({
  version,
  artifact,
  baseUrl = releaseOrigin,
}) {
  if (
    !semver(version) ||
    typeof baseUrl !== 'string' ||
    !/^(?:https|file):\/\//.test(baseUrl) ||
    /["\s\\]/.test(baseUrl) ||
    Array.from(baseUrl).some(
      (c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127,
    )
  )
    throw new Error('invalid manifest input');
  const tag = `v${version}`;
  const base = baseUrl.replace(/\/+$/, '');
  return (
    JSON.stringify(
      {
        schema: 1,
        version,
        tag,
        assets: { node: `${base}/download/${tag}/agent-run.mjs` },
        sha256: {
          node: createHash('sha256')
            .update(readFileSync(artifact))
            .digest('hex'),
        },
      },
      null,
      2,
    ) + '\n'
  );
}
if (
  process.argv[1] &&
  resolve(process.argv[1]) === resolve('distribution/manifest.mjs')
) {
  const version = JSON.parse(readFileSync('package.json', 'utf8')).version;
  writeFileSync(
    process.argv[3] || 'release/agent-run-manifest.json',
    manifest({
      version,
      artifact: process.argv[2] || 'release/agent-run.mjs',
      ...(process.env.BASE_URL ? { baseUrl: process.env.BASE_URL } : {}),
    }),
  );
}
