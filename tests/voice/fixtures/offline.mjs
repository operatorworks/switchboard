import { registerHooks } from 'node:module';
// Every controlled voice scenario denies network access, including accidental SDK/provider helpers.
globalThis.fetch = async () => { throw new Error('Voice fixtures deny network access.'); };
globalThis.WebSocket = class { constructor() { throw new Error('Voice fixtures deny WebSocket access.'); } };
registerHooks({ resolve(specifier, context, next) {
  if (/^(?:node:)?(?:net|tls|http|https|http2|dgram|dns|undici)$/.test(specifier)) throw new Error('Voice fixtures deny network modules.');
  return next(specifier, context);
} });
