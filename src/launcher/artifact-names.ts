export const attemptArchive =
  /^run\.[1-9]\d*\.[A-Za-z0-9][A-Za-z0-9._+-]*\.(?:log|err|last\.md)$/;
export const managed = [
  'prompt.md',
  'prompt.in',
  'run.log',
  'run.err',
  'STATUS.md',
  '.end',
  'last.md',
  'shims',
  '.agent-run-lease.sqlite',
  '.agent-run-lease.sqlite-journal',
  '.agent-run-lease.sqlite-wal',
  '.agent-run-lease.sqlite-shm',
];
export function isManagedArtifact(name: string): boolean {
  return managed.includes(name) || attemptArchive.test(name);
}
