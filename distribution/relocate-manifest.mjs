import { readFileSync, writeFileSync } from 'node:fs';
import { releaseOrigin } from './manifest.mjs';

// Preserve the packaged schema and checksum for the installer's dry-run checks.
const path = process.argv[2];
const localOrigin = process.env.BASE_URL;
if (!localOrigin?.startsWith('file:///')) throw new Error('expected local origin');
const suffix = `/download/${process.env.INSTALL_VERSION}/agent-run.mjs`;
const remote = JSON.stringify(releaseOrigin + suffix);
const bytes = readFileSync(path, 'utf8');
if (!bytes.includes(remote)) throw new Error('unexpected packaged asset URL');
writeFileSync(path, bytes.replace(remote, () => JSON.stringify(localOrigin + suffix)));
