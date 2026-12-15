import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
export function launcherInputs(
  root = fileURLToPath(new URL('../', import.meta.url)),
) {
  const files = [];
  function add(path) {
    if (!existsSync(resolve(root, path))) return;
    if (statSync(resolve(root, path)).isDirectory())
      for (const child of readdirSync(resolve(root, path)).sort())
        add(`${path}/${child}`);
    else files.push(path);
  }
  for (const path of [
    'src/launcher',
    'bin/agent-run',
    'scripts/build-launcher.mjs',
    'scripts/launcher-live.mjs',
    'scripts/launcher-inputs.mjs',
    'distribution',
    'tests/launcher',
    'package.json',
    'package-lock.json',
    '.github/workflows/ci.yml',
    '.github/workflows/release.yml',
  ])
    add(path);
  const hash = createHash('sha256');
  for (const path of files.sort())
    hash
      .update(path)
      .update('\0')
      .update(readFileSync(resolve(root, path)))
      .update('\0');
  return hash.digest('hex');
}
if (
  process.argv[1] &&
  relative(resolve(process.argv[1]), fileURLToPath(import.meta.url)) === ''
)
  console.log(launcherInputs());
