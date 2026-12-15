import { build } from 'esbuild';
import {
  readFileSync,
  mkdirSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { resolve } from 'node:path';
import { launcherInputs } from './launcher-inputs.mjs';
export async function bundleLauncher(
  outdir,
  { standalone = false, entries = ['index', 'cli'] } = {},
) {
  mkdirSync(outdir, { recursive: true });
  const version = JSON.parse(readFileSync('package.json', 'utf8')).version;
  const license = readFileSync(
    'src/launcher/assets/smol-toml-LICENSE.txt',
    'utf8',
  );
  const result = await build({
    entryPoints: entries.map((name) => `src/launcher/${name}.ts`),
    outdir,
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node24.22.3',
    loader: { '.toml': 'text', '.sh': 'text' },
    metafile: true,
    legalComments: 'inline',
    define: {
      LAUNCHER_VERSION: JSON.stringify(version),
      LAUNCHER_INPUTS: JSON.stringify(launcherInputs()),
    },
    banner: { js: `/*\n${license}\n*/` },
    ...(standalone ? { outExtension: { '.js': '.mjs' } } : {}),
  });
  for (const output of Object.values(result.metafile.outputs))
    for (const dep of output.imports)
      if (dep.external && !dep.path.startsWith('node:'))
        throw new Error('Launcher external dependency');
  for (const input of Object.keys(result.metafile.inputs))
    if (
      !(
        input.startsWith('src/launcher/') ||
        input.startsWith('node_modules/smol-toml/')
      )
    )
      throw new Error('Launcher boundary violated');
  return result.metafile;
}
if (
  process.argv[1] &&
  resolve(process.argv[1]) === resolve('scripts/build-launcher.mjs')
) {
  await bundleLauncher('dist/launcher');
  for (const file of readdirSync('dist/launcher'))
    if (!['index.js', 'cli.js', 'index.d.ts', 'types.d.ts'].includes(file))
      rmSync(`dist/launcher/${file}`, { recursive: true });
  if (process.argv.includes('--standalone')) {
    await bundleLauncher('release', { standalone: true, entries: ['cli'] });
    rmSync('release/agent-run.mjs', { force: true });
    writeFileSync('release/agent-run.mjs', readFileSync('release/cli.mjs'), {
      mode: 0o755,
    });
    rmSync('release/cli.mjs');
  }
}
