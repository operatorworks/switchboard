import {
  chmodSync,
  closeSync,
  fstatSync,
  ftruncateSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  realpathSync,
  readSync,
  renameSync,
  rmSync,
  writeFileSync,
  writeSync,
  constants,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import type { DatabaseSync } from 'node:sqlite';
import { isoTime } from './limits.js';
import { liveGroup } from './activity.js';
import type { LauncherCli } from './types.js';
export const iso = (date: Date = new Date()): string =>
  date.toISOString().replace(/\.\d{3}Z$/, 'Z');
export function noSymlink(path: string): void {
  try {
    if (lstatSync(path).isSymbolicLink())
      throw new Error('unsafe managed symlink');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
}
export function privateDir(path: string): void {
  noSymlink(path);
  mkdirSync(path, { recursive: true, mode: 0o700 });
}
export function atomicWrite(path: string, text: string): void {
  privateDir(dirname(path));
  noSymlink(path);
  const tmp = join(
    dirname(path),
    `.agent-run-${process.pid}-${randomBytes(8).toString('hex')}.tmp`,
  );
  try {
    writeFileSync(tmp, text, { flag: 'wx', mode: 0o600 });
    renameSync(tmp, path);
  } finally {
    rmSync(tmp, { force: true });
  }
}
export function readJson(path: string): unknown {
  try {
    noSymlink(dirname(path));
    const fd = openSync(
      path,
      constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
    );
    try {
      if (!fstatSync(fd).isFile())
        throw new Error('invalid managed state file');
      return JSON.parse(readFileSync(fd, 'utf8'));
    } finally {
      closeSync(fd);
    }
  } catch (error) {
    if (
      error instanceof SyntaxError ||
      ['ENOENT'].includes((error as NodeJS.ErrnoException).code || '')
    )
      return undefined;
    throw error;
  }
}
export async function transaction<T>(
  dir: string,
  name: string,
  fn: (db: DatabaseSync) => T,
  signal?: AbortSignal,
  immediate = false,
): Promise<T> {
  privateDir(dir);
  const path = join(dir, name);
  for (const suffix of ['', '-journal', '-wal', '-shm'])
    noSymlink(path + suffix);
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(path, { timeout: 0 });
  chmodSync(path, 0o600);
  const started = performance.now();
  try {
    while (true) {
      signal?.throwIfAborted();
      try {
        db.exec('BEGIN EXCLUSIVE');
        break;
      } catch (error) {
        if (
          immediate ||
          !/busy|locked/i.test(String(error)) ||
          performance.now() - started > 10000
        )
          throw new Error('coordination unavailable');
        await sleep(
          25 + Math.random() * 25,
          undefined,
          signal ? { signal } : {},
        );
      }
    }
    try {
      signal?.throwIfAborted();
      const result = fn(db);
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  } finally {
    db.close();
  }
}
const coordinate = <T>(
  state: string,
  fn: () => T,
  signal?: AbortSignal,
): Promise<T> =>
  transaction(state, '.agent-run-coordination.sqlite', fn, signal);

async function coordinateEvidence<T>(
  state: string,
  write: () => T,
  work?: AbortSignal,
): Promise<T> {
  try {
    return await coordinate(state, write, work);
  } catch (error) {
    if (
      !work?.aborted ||
      (error !== work.reason &&
        !(error instanceof Error && error.name === 'AbortError'))
    ) throw error;
    // Cancellation interrupts lock acquisition before the synchronous mutation.
    // Give completed evidence one short, independent contention window.
    return coordinate(state, write, AbortSignal.timeout(1000));
  }
}
export async function nextCounter(
  state: string,
  task: string,
  advance: boolean | ((counter: number) => boolean) = true,
  signal?: AbortSignal,
): Promise<number> {
  const get = (): { data: Record<string, unknown>; count: number } => {
    const raw = readJson(join(state, 'rotation.json'));
    const data =
      raw && typeof raw === 'object' && !Array.isArray(raw)
        ? (raw as Record<string, unknown>)
        : {};
    const v = data[task];
    return {
      data,
      count: typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 ? v : 0,
    };
  };
  if (!advance) return get().count;
  return coordinate(
    state,
    () => {
      const { data, count } = get();
      if (typeof advance === 'function' && !advance(count)) return count;
      if (count >= Number.MAX_SAFE_INTEGER)
        throw new Error('rotation exhausted');
      data[task] = count + 1;
      atomicWrite(join(state, 'rotation.json'), JSON.stringify(data) + '\n');
      return count;
    },
    signal,
  );
}
export function readCooldown(
  state: string,
  cli: LauncherCli,
  now = Date.now(),
): Date | null {
  const raw = readJson(join(state, 'cooldown', `${cli}.json`));
  const reset =
    raw &&
    typeof raw === 'object' &&
    'reset_at' in raw &&
    typeof raw.reset_at === 'string'
      ? isoTime(raw.reset_at)
      : null;
  return reset && +reset > now ? reset : null;
}
export async function setCooldown(
  state: string,
  cli: LauncherCli,
  until: Date,
  info: { model?: string; run_id?: string; set_at?: string },
  signal?: AbortSignal,
): Promise<Date> {
  return coordinateEvidence(
    state,
    () => {
      const current = readCooldown(state, cli);
      if (current && current > until) return current;
      privateDir(join(state, 'cooldown'));
      atomicWrite(
        join(state, 'cooldown', `${cli}.json`),
        JSON.stringify({ reset_at: iso(until), ...info }) + '\n',
      );
      return until;
    },
    signal,
  );
}
export async function appendJsonl(
  path: string,
  record: object,
  signal?: AbortSignal,
): Promise<void> {
  await coordinateEvidence(
    dirname(path),
    () => {
      noSymlink(path);
      const fd = openSync(
        path,
        constants.O_CREAT | constants.O_RDWR | constants.O_NOFOLLOW,
        0o600,
      );
      const length = fstatSync(fd).size;
      try {
        if (length) {
          const byte = Buffer.alloc(1);
          readSync(fd, byte, 0, 1, length - 1);
          if (byte[0] !== 10)
            throw new Error('incomplete JSONL tail; owner repair required');
        }
        const bytes = Buffer.from(JSON.stringify(record) + '\n');
        if (bytes.length > 2 ** 21) throw new Error('record too large');
        try {
          let written = 0;
          while (written < bytes.length)
            written += writeSync(
              fd,
              bytes,
              written,
              bytes.length - written,
              length + written,
            );
        } catch {
          ftruncateSync(fd, length);
          throw new Error('record write failed');
        }
      } finally {
        closeSync(fd);
      }
    },
    signal,
  );
}
export function processIdentity(pid: number): string | null | undefined {
  try {
    const s = readFileSync(`/proc/${pid}/stat`, 'utf8');
    const fields = s.slice(s.lastIndexOf(')') + 2).trim().split(/\s+/);
    return fields[0] === 'Z' || fields[0] === 'X' ? null : fields[19];
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'ENOENT'
      ? null
      : undefined;
  }
}
export interface GroupRecord {
  pid: number;
  identity: string;
}
function groupTerminated(group: GroupRecord): boolean {
  const identity = processIdentity(group.pid);
  return identity === null
    ? liveGroup(group.pid) === false
    : typeof identity === 'string' && identity !== group.identity;
}
interface LeaseRecord {
  token: string;
  pid: number;
  identity: string;
  kind: 'active' | 'reserved';
  expires: number;
  groups: GroupRecord[];
}
// A live host can retry its own failed release once all recorded groups are dead.
const pendingReleases = new Map<string, string>();
export class OutputBusyError extends Error {}
export async function acquireLease(
  out: string,
  reservation?: string,
  signal?: AbortSignal,
  immediate = false,
): Promise<{
  token: string;
  updateGroups: (groups: GroupRecord[], signal?: AbortSignal) => Promise<void>;
  reserve: () => Promise<string>;
  release: (immediate?: boolean) => Promise<void>;
}> {
  privateDir(out);
  const leaseDir = realpathSync(out);
  const token = reservation || randomBytes(24).toString('hex');
  const transact = <T>(
    fn: (db: DatabaseSync) => T,
    abort?: AbortSignal,
    once = immediate,
  ): Promise<T> =>
    transaction(leaseDir, '.agent-run-lease.sqlite', fn, abort, once);
  await transact((db) => {
    db.exec(
      'CREATE TABLE IF NOT EXISTS lease (id INTEGER PRIMARY KEY CHECK(id=1), value TEXT NOT NULL)',
    );
    const row = db.prepare('SELECT value FROM lease WHERE id=1').get();
    if (row) {
      const old = JSON.parse(String(row.value)) as LeaseRecord;
      const matching =
        reservation &&
        old.token === reservation &&
        old.kind === 'reserved' &&
        old.expires > Date.now();
      const ownerIdentity = processIdentity(old.pid);
      const dead =
        ownerIdentity === null ||
        (typeof ownerIdentity === 'string' && ownerIdentity !== old.identity);
      const groupsDead = old.groups.every(groupTerminated);
      const retryRelease =
        old.kind === 'active' &&
        old.pid === process.pid &&
        old.identity === ownerIdentity &&
        groupsDead &&
        pendingReleases.get(leaseDir) === old.token;
      if (
        !matching &&
        !retryRelease &&
        (old.kind === 'reserved'
          ? old.expires > Date.now()
          : !dead || !groupsDead)
      )
        throw new OutputBusyError('output is owned');
      if (reservation && !matching)
        throw new OutputBusyError('invalid output reservation');
    } else if (reservation)
      throw new OutputBusyError('missing output reservation');
    const identity = processIdentity(process.pid);
    if (!identity) throw new Error('owner identity unavailable');
    const value: LeaseRecord = {
      token,
      pid: process.pid,
      identity,
      kind: 'active',
      expires: 0,
      groups: [],
    };
    db.prepare('INSERT OR REPLACE INTO lease(id,value) VALUES(1,?)').run(
      JSON.stringify(value),
    );
  }, signal);
  pendingReleases.delete(leaseDir);
  const update = async (
    fn: (record: LeaseRecord) => LeaseRecord | null,
    signal?: AbortSignal,
    once?: boolean,
  ): Promise<void> => {
    await transact((db) => {
      const row = db.prepare('SELECT value FROM lease WHERE id=1').get();
      if (!row) throw new OutputBusyError('output ownership changed');
      const record = JSON.parse(String(row.value)) as LeaseRecord;
      if (record.token !== token)
        throw new OutputBusyError('output ownership changed');
      const next = fn(record);
      if (next)
        db.prepare('UPDATE lease SET value=? WHERE id=1').run(
          JSON.stringify(next),
        );
      else db.prepare('DELETE FROM lease WHERE id=1').run();
    }, signal, once);
  };
  return {
    token,
    updateGroups: (groups, signal) => update((r) => ({ ...r, groups }), signal),
    reserve: async () => {
      await update((r) => ({
        ...r,
        kind: 'reserved',
        expires: Date.now() + 60000,
      }));
      return token;
    },
    release: async (once = immediate) => {
      try {
        await update(
          (record) => record.groups.every(groupTerminated) ? null : record,
          undefined,
          once,
        );
      } catch (error) {
        if (!(error instanceof OutputBusyError))
          pendingReleases.set(leaseDir, token);
        throw error;
      }
    },
  };
}
