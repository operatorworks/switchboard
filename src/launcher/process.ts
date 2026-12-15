import { spawn } from 'node:child_process';
import {
  closeSync,
  constants,
  mkdtempSync,
  openSync,
  readFileSync,
  realpathSync,
  statSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir, constants as osConstants } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { groupCpuTicks, liveGroup } from './activity.js';
import { noSymlink, processIdentity } from './state.js';
import type { GroupRecord } from './state.js';
export interface NativeStatus {
  code: number | null;
  signal: NodeJS.Signals | null;
  missing?: boolean;
}
export interface ProcessResult {
  status: NativeStatus | null;
  kind: 'exit' | 'timeout' | 'stall' | 'cancelled';
  confirmed: boolean;
  duration: number;
  controllerSignal?: 'SIGKILL';
}
export interface ProcessInput {
  argv: readonly string[];
  cwd: string;
  env: NodeJS.ProcessEnv;
  stdin?: string;
  stdout: string;
  stderr: string;
  timeout: number;
  stall?: number;
  poll?: number;
  signal?: AbortSignal;
  onAnchor?: (group: GroupRecord) => Promise<void>;
  onDrained?: (group: GroupRecord) => Promise<void>;
  onProgress?: () => Promise<boolean>;
  heartbeat?: () => void;
  heartbeatSeconds?: number;
}
export const selfEntry = (): { nodePath: string; cliPath: string } => ({
  nodePath: process.execPath,
  cliPath: realpathSync(
    join(
      dirname(fileURLToPath(import.meta.url)),
      fileURLToPath(import.meta.url).endsWith('index.js') ||
        fileURLToPath(import.meta.url).endsWith('private.mjs')
        ? 'cli.js'
        : fileURLToPath(import.meta.url)
            .split('/')
            .at(-1)!,
    ),
  ),
});
export const nativeCode = (status: NativeStatus): number | null =>
  status.code ??
  (status.signal ? 128 + osConstants.signals[status.signal] : null);
export async function ownedProcess(
  input: ProcessInput,
): Promise<ProcessResult> {
  input.signal?.throwIfAborted();
  const finished = new AbortController();
  const wake = input.signal
    ? AbortSignal.any([input.signal, finished.signal])
    : finished.signal;
  const start = performance.now();
  const scratch = mkdtempSync(join(tmpdir(), 'agent-run-control-'));
  const spec = join(scratch, 'spec');
  writeFileSync(spec, JSON.stringify({ argv: input.argv, cwd: input.cwd }), {
    mode: 0o600,
  });
  const descriptors: number[] = [];
  let child: ReturnType<typeof spawn> | undefined;
  let status: NativeStatus | null = null;
  let ready = false;
  let identity: string | undefined;
  let exited = false;
  let drained = false;
  let escalating = false;
  let missing = false;
  let kind: ProcessResult['kind'] = 'exit';
  let confirmed = false;
  try {
    for (const path of [input.stdout, input.stderr]) noSymlink(path);
    const fdIn = openSync(
      input.stdin || '/dev/null',
      constants.O_RDONLY | constants.O_NOFOLLOW,
    );
    descriptors.push(fdIn);
    const fdOut = openSync(
      input.stdout,
      constants.O_CREAT |
        constants.O_TRUNC |
        constants.O_WRONLY |
        constants.O_NOFOLLOW,
      0o600,
    );
    descriptors.push(fdOut);
    const fdErr = openSync(
      input.stderr,
      constants.O_CREAT |
        constants.O_TRUNC |
        constants.O_WRONLY |
        constants.O_NOFOLLOW,
      0o600,
    );
    descriptors.push(fdErr);
    const fdSpec = openSync(spec, 'r');
    descriptors.push(fdSpec);
    rmSync(spec);
    const entry = selfEntry();
    const preloads: string[] = [];
    for (let i = 0; i < process.execArgv.length; i++)
      if (
        process.execArgv[i] === '--import' &&
        process.execArgv[i + 1]?.endsWith('native-sdk-tripwire.mjs')
      )
        preloads.push('--import', resolve(process.execArgv[++i]!));
    child = spawn(
      entry.nodePath,
      [...preloads, entry.cliPath, '--internal-supervise', '--control-fd=4'],
      {
        cwd: input.cwd,
        env: input.env,
        detached: true,
        shell: false,
        stdio: [fdIn, fdOut, fdErr, 'ipc', fdSpec],
      },
    );
    child.on('error', () => {
      finished.abort();
      exited = true;
      missing = true;
    });
    child.on('exit', () => {
      finished.abort();
      exited = true;
    });
    child.on('message', (msg) => {
      if (!msg || typeof msg !== 'object' || !('type' in msg)) return;
      const m = msg as Record<string, unknown>;
      if (
        m.type === 'ready' &&
        m.pid === child?.pid &&
        typeof m.identity === 'string'
      ) {
        identity = m.identity;
        ready = true;
      }
      if (m.type === 'native') {
        if (kind === 'exit' && input.signal?.aborted) kind = 'cancelled';
        finished.abort();
        status = {
          code: typeof m.code === 'number' ? m.code : null,
          signal:
            typeof m.signal === 'string' ? (m.signal as NodeJS.Signals) : null,
          ...(m.missing ? { missing: true } : {}),
        };
      }
      if (m.type === 'drained') drained = true;
      if (m.type === 'escalating') escalating = true;
    });
    const send = (type: string): void => {
      if (child?.connected) child.send({ type }, () => {});
    };
    while (!ready && !exited && performance.now() - start < 10000) {
      if (input.signal?.aborted) {
        kind = 'cancelled';
        break;
      }
      await sleep(25);
    }
    if (
      ready &&
      child.pid &&
      identity &&
      processIdentity(child.pid) === identity
    ) {
      await input.onAnchor?.({ pid: child.pid, identity });
      send(input.signal?.aborted ? 'drain' : 'start');
    } else {
      if (child.connected) send('drain');
      kind = input.signal?.aborted ? 'cancelled' : 'exit';
    }
    let lastActivity = performance.now();
    let cpu = child.pid ? groupCpuTicks(child.pid) : null;
    let size = -1;
    let lastBeat = 0;
    while (ready && !status && !exited) {
      const now = performance.now();
      if (input.signal?.aborted) {
        kind = 'cancelled';
        break;
      }
      if (now - start >= input.timeout * 1000) {
        kind = 'timeout';
        break;
      }
      let currentSize = 0;
      for (const path of [input.stdout, input.stderr]) {
        try {
          currentSize += statSync(path).size;
        } catch {
          /* Output is private and may be empty. */
        }
      }
      if (currentSize !== size) {
        size = currentSize;
        lastActivity = now;
      }
      const nextCpu = child.pid ? groupCpuTicks(child.pid) : null;
      if (cpu !== null && nextCpu !== null && cpu !== nextCpu)
        lastActivity = now;
      cpu = nextCpu;
      if (input.onProgress) {
        const progress = await Promise.race([
          input.onProgress(),
          sleep(
            Math.min(100, Math.max(1, input.timeout * 1000 - (now - start))),
          ).then(() => false),
        ]);
        if (progress) lastActivity = performance.now();
      }
      if (
        input.stall &&
        performance.now() - lastActivity > input.stall * 1000
      ) {
        kind = 'stall';
        break;
      }
      if (now - lastBeat > (input.heartbeatSeconds ?? 30) * 1000) {
        input.heartbeat?.();
        lastBeat = now;
      }
      await sleep(
        Math.max(
          10,
          Math.min(
            2147483647,
            input.stall
              ? Math.max(
                  1,
                  input.stall * 1000 - (performance.now() - lastActivity),
                )
              : Infinity,
            (input.poll ?? 2) * 1000,
            input.timeout * 1000 - (performance.now() - start),
          ),
        ),
        undefined,
        { signal: wake },
      ).catch((error) => {
        if (!wake.aborted) throw error;
      });
    }
    if (!status && input.signal?.aborted) kind = 'cancelled';
    if (child.pid) {
      if (child.connected && ready && processIdentity(child.pid) === identity) {
        send('drain');
        const until = performance.now() + 8500;
        while (!exited && performance.now() < until) await sleep(25);
      }
      const until = performance.now() + 2000;
      while (liveGroup(child.pid) === true && performance.now() < until)
        await sleep(50);
      confirmed =
        liveGroup(child.pid) === false && (drained || escalating || missing);
    } else confirmed = true;
    if (missing && !status) status = { code: 127, signal: null, missing: true };
    return {
      status,
      kind,
      confirmed,
      duration: (performance.now() - start) / 1000,
      ...(escalating ? { controllerSignal: 'SIGKILL' as const } : {}),
    };
  } finally {
    if (child?.connected) {
      child.send({ type: 'drain' }, () => {});
      const until = performance.now() + 10500;
      while (!exited && performance.now() < until) await sleep(25);
      if (child.connected) child.disconnect();
    }
    for (const fd of descriptors) closeSync(fd);
    rmSync(scratch, { recursive: true, force: true });
    if (
      child?.pid &&
      identity &&
      (drained || escalating || missing) &&
      liveGroup(child.pid) === false
    )
      await input.onDrained?.({ pid: child.pid, identity });
  }
}
export interface ProcessOwnership {
  record: (group: GroupRecord) => Promise<void>;
  settle: (group: GroupRecord) => Promise<void>;
}
export async function probe(
  argv: readonly string[],
  cwd: string,
  env: NodeJS.ProcessEnv,
  timeout = 20,
  signal?: AbortSignal,
  ownership?: ProcessOwnership,
  stdoutLimit = 1048576,
): Promise<{ code: number | null; stdout: string; stderr: string }> {
  const scratch = mkdtempSync(join(tmpdir(), 'agent-run-probe-'));
  const stdout = join(scratch, 'out');
  const stderr = join(scratch, 'err');

  try {
    const result = await ownedProcess({
      argv,
      cwd,
      env,
      timeout,
      stdout,
      stderr,
      poll: 0.05,
      ...(signal ? { signal } : {}),
      ...(ownership ? { onDrained: ownership.settle } : {}),
      onAnchor: async (value) => {
        await ownership?.record(value);
      },
    });
    if (!result.confirmed || result.kind !== 'exit' || !result.status)
      throw new Error('probe did not complete');
    return {
      code: nativeCode(result.status),
      stdout: readFileSync(stdout, 'utf8').slice(0, stdoutLimit),
      stderr: readFileSync(stderr, 'utf8').slice(-1048576),
    };
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}
