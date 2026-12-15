import { bundleLauncher } from '../../../scripts/build-launcher.mjs';
import { build } from 'esbuild';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
export async function fixtureBuild(t, modules = []) {
  const dir = mkdtempSync(join(tmpdir(), 'launcher-bundle-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const meta = await bundleLauncher(dir);
  let helpers = {};
  if (modules.length) {
    await build({
      stdin: {
        contents: modules
          .map((m) => `export * from './src/launcher/${m}.ts';`)
          .join('\n'),
        resolveDir: process.cwd(),
      },
      outfile: join(dir, 'private.mjs'),
      bundle: true,
      platform: 'node',
      format: 'esm',
      target: 'node24',
      loader: { '.toml': 'text', '.sh': 'text' },
      define: { LAUNCHER_VERSION: '"test"', LAUNCHER_INPUTS: '"test"' },
    });
    helpers = await import(pathToFileURL(join(dir, 'private.mjs')));
  }
  return {
    dir,
    cli: join(dir, 'cli.js'),
    api: await import(pathToFileURL(join(dir, 'index.js'))),
    helpers,
    meta,
    stub: readFileSync(new URL('./stub.sh', import.meta.url), 'utf8'),
  };
}
