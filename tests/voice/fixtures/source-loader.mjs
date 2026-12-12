import { existsSync, readFileSync } from 'node:fs';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
const root = new URL('../../../', import.meta.url);
const src = new URL('src/', root);
const sourceCheckout = existsSync(new URL('voice/index.ts', src));
// npm test also runs a package verifier that cleans dist. Source scenarios use real TS;
// the copied installed scenarios have no src tree and use the packed JS unchanged.
if (sourceCheckout) registerHooks({
  resolve(specifier, context, next) {
    if (specifier === '#switchboard') return { url: new URL('index.ts', src).href, shortCircuit: true };
    if (specifier.startsWith('.')) {
      let url = new URL(specifier, context.parentURL);
      const dist = new URL('dist/', root).href;
      if (url.href.startsWith(dist)) {
        const relative = url.href.slice(dist.length);
        url = relative.startsWith('host/pi/') ? new URL(relative.replace('host/pi/', 'adapters/pi-host/src/'), root) : new URL(relative, src);
      }
      if ((url.href.startsWith(src.href) || url.href.startsWith(new URL('adapters/pi-host/src/', root).href)) && url.href.endsWith('.js')) {
        return { url: url.href.replace(/\.js$/, '.ts'), shortCircuit: true };
      }
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url.startsWith(root.href) && url.endsWith('.ts')) return { format: 'module', source: stripTypeScriptTypes(readFileSync(new URL(url), 'utf8'), { mode: 'transform', sourceUrl: url }), shortCircuit: true };
    return next(url, context);
  },
});
export function readControlledWorklet(fallback) {
  return sourceCheckout ? stripTypeScriptTypes(readFileSync(new URL('voice/browser/worklet.ts', src), 'utf8'), { mode: 'transform' }) : readFileSync(fallback, 'utf8');
}
