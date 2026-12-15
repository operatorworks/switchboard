import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { groupMembers } from './activity.js';
import { processIdentity } from './state.js';
interface SupervisorConfig {
  readonly argv: readonly string[];
  readonly cwd: string;
}
export async function supervise(): Promise<void> {
  if (
    !process.send ||
    !process.connected ||
    process.argv[3] !== '--control-fd=4'
  ) {
    process.exitCode = 2;
    return;
  }
  process.umask(0o077);
  let cfg: SupervisorConfig;
  try {
    cfg = JSON.parse(readFileSync(4, 'utf8')) as SupervisorConfig;
    if (
      !Array.isArray(cfg.argv) ||
      !cfg.argv.every((a) => typeof a === 'string') ||
      !cfg.argv.length ||
      typeof cfg.cwd !== 'string'
    )
      throw new Error();
  } catch {
    process.exitCode = 2;
    return;
  }
  const send = (msg: object): void => {
    if (process.connected) process.send?.(msg, () => {});
  };
  let draining: Promise<void> | undefined;
  let started = false;
  let nativeDone = false;
  let released = false;
  for (const signal of ['SIGTERM', 'SIGHUP', 'SIGINT'] as const)
    process.on(signal, () => {
      if (!draining) void drain();
    });
  function drain(): Promise<void> {
    if (draining) return draining;
    draining = (async () => {
      const members = () =>
        groupMembers(process.pid)?.filter(
          (m) => m.pid !== process.pid && m.state !== 'Z' && m.state !== 'X',
        );
      if ((!started || nativeDone) && members()?.length === 0) {
        send({ type: 'drained' });
        released = true;
        process.disconnect?.();
        return;
      }
      process.kill(0, 'SIGTERM');
      const until = performance.now() + (nativeDone ? 2000 : 5000);
      while (performance.now() < until) {
        if ((!started || nativeDone) && members()?.length === 0) {
          send({ type: 'drained' });
          released = true;
          process.disconnect?.();
          return;
        }
        await sleep(50);
      }
      send({ type: 'escalating' });
      // Only this authenticated anchor signals its own recorded process group.
      process.kill(0, 'SIGKILL');
    })();
    return draining;
  }
  process.on('disconnect', () => {
    if (!released) void drain();
  });
  process.on('message', (msg) => {
    if (!msg || typeof msg !== 'object' || !('type' in msg)) return;
    if (msg.type === 'drain') {
      void drain();
      return;
    }
    if (msg.type === 'release') {
      if (nativeDone) {
        released = true;
        process.disconnect?.();
      }
      return;
    }
    if (msg.type !== 'start' || started || draining) return;
    started = true;
    try {
      const env = { ...process.env };
      delete env.NODE_CHANNEL_FD;
      delete env.NODE_UNIQUE_ID;
      const child = spawn(cfg.argv[0]!, cfg.argv.slice(1), {
        cwd: cfg.cwd,
        env,
        detached: false,
        shell: false,
        stdio: [0, 1, 2],
      });
      child.once('spawn', () => send({ type: 'spawn', pid: child.pid }));
      child.once('error', () => {
        nativeDone = true;
        send({ type: 'native', code: 127, signal: null, missing: true });
      });
      child.once('exit', (code, signal) => {
        nativeDone = true;
        send({ type: 'native', code, signal });
      });
    } catch {
      nativeDone = true;
      send({ type: 'native', code: 127, signal: null, missing: true });
    }
  });
  send({
    type: 'ready',
    pid: process.pid,
    identity: processIdentity(process.pid),
  });
}
