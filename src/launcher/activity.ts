import { readdirSync, readFileSync, statSync } from 'node:fs';
import { isManagedArtifact } from './artifact-names.js';
import { createHash } from 'node:crypto';
import { join, relative, isAbsolute } from 'node:path';
export interface Member {
  pid: number;
  state: string;
  ticks: bigint;
  identity: string;
}
export function groupMembers(pgid: number): Member[] | null {
  let entries: string[];
  try {
    entries = readdirSync('/proc');
  } catch {
    return null;
  }
  const members: Member[] = [];
  for (const entry of entries) {
    if (!/^\d+$/.test(entry)) continue;
    try {
      const raw = readFileSync(`/proc/${entry}/stat`, 'utf8');
      const f = raw
        .slice(raw.lastIndexOf(')') + 2)
        .trim()
        .split(/\s+/);
      if (+f[2]! !== pgid) continue;
      members.push({
        pid: +entry,
        state: f[0]!,
        ticks: [11, 12, 13, 14].reduce((n, i) => n + BigInt(f[i]!), 0n),
        identity: f[19]!,
      });
    } catch {
      /* Exited while sampling. */
    }
  }
  return members;
}
export const liveGroup = (pgid: number): boolean | null => {
  const members = groupMembers(pgid);
  return members === null
    ? null
    : members.some((m) => m.state !== 'Z' && m.state !== 'X');
};
export function groupCpuTicks(pgid: number): bigint | null {
  const members = groupMembers(pgid);
  return members === null
    ? null
    : members.filter((m) => m.pid !== pgid).reduce((n, m) => n + m.ticks, 0n);
}
const inside = (root: string, path: string): boolean => {
  const r = relative(root, path);
  return !isAbsolute(r) && r !== '..' && !r.startsWith('../');
};
export function digestFromStatus(
  root: string,
  head: string,
  status: string,
  skip?: string,
): string {
  const hash = createHash('sha1').update(head);
  const entries = status.split('\0');
  if (skip && skip !== root && inside(skip, root)) skip = undefined;
  for (
    let i = 0, count = 0;
    i < entries.length && count <= 5000;
    i++, count++
  ) {
    const e = entries[i]!;
    if (e.length < 4) continue;
    const name = e.slice(3);
    const full = join(root, name);
    if (e.slice(0, 2).includes('R') || e.slice(0, 2).includes('C')) i++;
    if (skip === root && isManagedArtifact(name.split('/')[0]!)) continue;
    if (skip && skip !== root && inside(skip, full)) continue;
    try {
      const s = statSync(full, { bigint: true });
      hash.update(`${e.slice(0, 2)}${name}:${s.size}:${s.mtimeNs};`);
    } catch {
      hash.update(`${name}:gone;`);
    }
  }
  return hash.digest('hex');
}
