import type { LoadRoutingOptions, Routing } from './types.js';
export class LauncherConfigError extends Error { readonly code = 'invalid-config'; }
export async function loadRouting(_options: LoadRoutingOptions): Promise<Routing> { throw new LauncherConfigError('Routing implementation pending'); }
