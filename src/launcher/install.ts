import { chmodSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { noSymlink, privateDir } from './state.js';
import routing from './assets/routing.toml';
import agy from './assets/agy.sh';
import sol from './assets/sol.config.toml';
import astra from './assets/astra.config.toml';
import helper from './assets/local-install.sh';
export function materializeAssets(directory: string): void {
  privateDir(directory);
  for (const [name, text] of Object.entries({
    'routing.toml': routing,
    'agy.sh': agy,
    'sol.config.toml': sol,
    'astra.config.toml': astra,
    'local-install.sh': helper,
  })) {
    const path = join(directory, name);
    noSymlink(path);
    writeFileSync(path, text, {
      flag: 'wx',
      mode: name.endsWith('.sh') ? 0o755 : 0o600,
    });
    if (name.endsWith('.sh')) chmodSync(path, 0o755);
  }
}
