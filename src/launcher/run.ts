import {
  existsSync,
  openSync,
  closeSync,
  readFileSync,
  readSync,
  rmSync,
  statSync,
  chmodSync,
  writeSync,
  constants,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import type {
  RunTaskInput,
  LauncherOptions,
  LaunchPlan,
  RunResult,
  LauncherCli,
  LauncherEvent,
} from './types.js';
import { LauncherConfigError, resolveExecutable } from './config.js';
import { prepare, candidates } from './routing.js';
import type { Prepared } from './routing.js';
import { buildArgv } from './commands.js';
import {
  acquireLease,
  appendJsonl,
  iso,
  nextCounter,
  readCooldown,
  setCooldown,
  atomicWrite,
  OutputBusyError,
} from './state.js';
import type { Environment } from './environment.js';
import { childEnv, discoveryEnv, redact, snapshot } from './environment.js';
import {
  archive,
  artifacts,
  checkOutput,
  clearOutput,
  finish,
  writePrompt,
  writeStatus,
} from './artifacts.js';
import type { Terminal } from './artifacts.js';
import { DEFAULT_SHIMS, makeShims } from './shims.js';
import type { ProcessOwnership } from './process.js';
import type { GroupRecord } from './state.js';
import { nativeCode, ownedProcess, probe } from './process.js';
import { digestFromStatus } from './activity.js';
import { duration } from './config.js';
import { parseAgyUsage, parseReset } from './limits.js';
export async function planTask(
  input: RunTaskInput,
  options: LauncherOptions = {},
): Promise<LaunchPlan> {
  const p = await prepare(input, options);
  const { order, failover } = candidates(
    p.cfg,
    input,
    p.usesRotation ? await nextCounter(p.state, input.task, false) : 0,
  );
  return {
    task: p.input.task,
    repo: redact(p.repo, p.env),
    timeout_s: Math.trunc(p.timeout),
    stall_s: Math.trunc(p.stall),
    failover,
    candidates: order.map((alias) => {
      const spec = p.cfg.alias[alias]!;
      const { argv } = buildArgv(
        alias,
        spec,
        p.task,
        p.cwd,
        p.out,
        p.cfg.defaults,
      );
      const override =
        p.env[`AGENT_RUN_${spec.cli.toUpperCase()}_PATH`] ||
        p.cfg.executables?.[spec.cli];
      if (override) argv[0] = override;
      const cooldown = readCooldown(p.state, spec.cli);
      return {
        alias,
        ...spec,
        argv: argv.map((v) => redact(v, p.env)),
        cooldown_until: cooldown ? iso(cooldown) : null,
      };
    }),
  };
}
function observer(
  options: LauncherOptions,
  runId: string,
): (kind: LauncherEvent['kind'], cli?: LauncherCli, attempt?: number) => void {
  let busy = false;
  return (kind, cli, attempt) => {
    if (busy || !options.onEvent) return;
    try {
      const pending = options.onEvent({
        kind,
        runId,
        ...(cli ? { cli } : {}),
        ...(attempt ? { attempt } : {}),
      });
      if (pending) {
        busy = true;
        void Promise.resolve(pending)
          .catch(() => {})
          .finally(() => {
            busy = false;
          });
      }
    } catch {
      /* Observers do not own the run. */
    }
  };
}
function tail(path: string, size: number): string {
  try {
    const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW);
    try {
      const length = statSync(path).size;
      const bytes = Buffer.alloc(Math.min(size, length));
      const read = readSync(
        fd,
        bytes,
        0,
        bytes.length,
        Math.max(0, length - size),
      );
      return bytes.subarray(0, read).toString('utf8');
    } finally {
      closeSync(fd);
    }
  } catch {
    return '';
  }
}
export async function gitDigest(
  cwd: string,
  skip: string | undefined,
  git: string,
  env: NodeJS.ProcessEnv,
  signal?: AbortSignal,
  ownership?: ProcessOwnership,
): Promise<string | null> {
  try {
    const root = await probe(
      [git, '-C', cwd, 'rev-parse', '--show-toplevel'],
      cwd,
      env,
      20,
      signal,
      ownership,
    );
    if (root.code !== 0) return null;
    const status = await probe(
      [git, '-C', cwd, 'status', '--porcelain=v1', '-z', '-uall'],
      cwd,
      env,
      20,
      signal,
      ownership,
    );
    if (status.code !== 0) return null;
    const head = await probe(
      [git, '-C', cwd, 'rev-parse', 'HEAD'],
      cwd,
      env,
      20,
      signal,
      ownership,
    );
    return digestFromStatus(
      root.stdout.trim(),
      head.stdout,
      status.stdout,
      skip,
    );
  } catch {
    return null;
  }
}
export async function preflightFailure(
  input: Partial<RunTaskInput>,
  code: number = 2,
  reason: Terminal['reason'] = 'config',
  environment?: Environment,
): Promise<RunResult> {
  let lease: Awaited<ReturnType<typeof acquireLease>> | undefined;
  const out = input.out ? resolve(input.out) : undefined;
  let written = false;
  try {
    if (out) {
      checkOutput(out);
      lease = await acquireLease(out);
      atomicWrite(
        join(out, '.end'),
        `EXIT=${code} CLI=- MODEL=-\nSTOP\nreason=${reason}\n`,
      );
      written = true;
    }
  } catch {
    /* Never write into a live owner's output. */
  } finally {
    try {
      await lease?.release();
    } catch {
      written = false;
    }
  }
  return {
    exitCode: code,
    marker: 'STOP',
    reason,
    evidenceWritten: written,
    ...(out ? { out: redact(out, environment ?? snapshot()) } : {}),
    artifacts: artifacts(out, environment),
  };
}
export async function runPrepared(
  p: Prepared,
  options: LauncherOptions = {},
  reservation?: string,
): Promise<RunResult> {
  let lease: Awaited<ReturnType<typeof acquireLease>> | undefined;
  let retain = false;
  let last: { cli: LauncherCli; model: string } | undefined;
  const emit = observer(options, p.runId);
  const signal = options.signal;
  const groups = new Map<number, GroupRecord>();
  let updates = Promise.resolve();
  const sync = (): Promise<void> => {
    updates = updates.then(() => lease!.updateGroups([...groups.values()]));
    return updates;
  };
  const ownership: ProcessOwnership = {
    record: async (group) => {
      groups.set(group.pid, group);
      await sync();
    },
    settle: async (group) => {
      groups.delete(group.pid);
      await sync();
    },
  };
  const terminal = (t: Terminal): RunResult => {
    if (groups.size) {
      retain = true;
      t = {
        ...t,
        code: t.code === 143 || t.code === 124 ? t.code : 1,
        marker: 'STOP',
        reason: 'cleanup-unconfirmed',
        text: (t.text || 'cleanup-unconfirmed') + ' cleanup=unconfirmed',
      };
    }
    emit('finished', t.cli);
    return finish(p, t);
  };
  async function executeOwned(): Promise<RunResult> {
    try {
      checkOutput(p.out);
      lease = await acquireLease(p.out, reservation);
      clearOutput(p.out);
      writePrompt(p);
      makeShims(join(p.out, 'shims'), [
        ...new Set([
          ...(p.cfg.shims?.commands ?? DEFAULT_SHIMS),
          ...(p.cfg.shims?.wrap_all ?? []),
        ]),
      ]);
      signal?.throwIfAborted();
      const git = resolveExecutable('git', p.cfg, p.env)!;
      if (p.input.worktree) {
        if (existsSync(join(p.out, 'worktree')))
          throw new LauncherConfigError('worktree path occupied');
        const r = await probe(
          [
            git,
            '-C',
            p.repo,
            'worktree',
            'add',
            '--detach',
            join(p.out, 'worktree'),
          ],
          p.repo,
          discoveryEnv(p.env),
          20,
          signal,
          ownership,
        );
        if (r.code !== 0) throw new LauncherConfigError('git worktree failed');
        p.cwd = join(p.out, 'worktree');
      }
      emit('starting');
      writeStatus(p, 'starting');
      if (!p.order.length)
        return terminal({
          code: 78,
          marker: 'BLOCKED',
          reason: 'privacy',
          text: 'privacy: [privacy] allow leaves no model for this task',
        });
      const waitedFrom = performance.now();
      while (true) {
        signal?.throwIfAborted();
        const resets = p.order.map((a) =>
          readCooldown(p.state, p.cfg.alias[a]!.cli),
        );
        if (resets.some((d) => !d)) break;
        const earliest = new Date(Math.min(...resets.map((d) => +d!)));
        const wait = Math.max(0, +earliest - Date.now());
        if (
          p.input.wait === false ||
          performance.now() - waitedFrom + wait > p.maxWait * 1000
        )
          return terminal({
            code: 75,
            marker: 'BLOCKED',
            reason: 'cooldown',
            resetAt: iso(earliest),
          });
        writeStatus(p, 'waiting-for-reset', { reset_at: iso(earliest) });
        emit('waiting');
        await sleep(
          Math.max(50, Math.min(wait + 50, 30000)),
          undefined,
          signal ? { signal } : {},
        );
      }
      if (p.usesRotation) {
        const counter = await nextCounter(p.state, p.input.task, true, signal);
        p.order = candidates(p.cfg, p.input, counter).order;
      }
      const started = performance.now();
      const deadline = new AbortController();
      const timeoutTimer = setTimeout(() => deadline.abort(), p.timeout * 1000);
      const combined = signal
        ? AbortSignal.any([signal, deadline.signal])
        : deadline.signal;
      const kinds: string[] = [];
      const tried = new Set<string>();
      let attempt = 0;
      try {
        while (true) {
          if (signal?.aborted)
            return terminal({
              code: 143,
              marker: 'STOP',
              reason: 'cancelled',
              text: 'agent-run terminated',
              ...last,
            });
          const alias = p.order.find(
            (a) => !tried.has(a) && !readCooldown(p.state, p.cfg.alias[a]!.cli),
          );
          if (!alias) break;
          const remaining = p.timeout - (performance.now() - started) / 1000;
          if (remaining <= 0)
            return terminal({
              code: 124,
              marker: 'STOP',
              reason: 'timeout',
              text: 'run timeout budget used',
              ...last,
            });
          const spec = p.cfg.alias[alias]!;
          last = { cli: spec.cli, model: spec.model };
          tried.add(alias);
          attempt++;
          rmSync(join(p.out, 'last.md'), { force: true });
          const { argv, stdin } = buildArgv(
            alias,
            spec,
            p.task,
            p.cwd,
            p.out,
            p.cfg.defaults,
          );
          const executable = resolveExecutable(spec.cli, p.cfg, p.env);
          const env = childEnv(p.env, spec.cli, {
            runId: p.runId,
            task: p.input.task,
            bot: p.bot,
            timeout: p.timeout,
            testTimeout: p.cfg.defaults.test_timeout ?? 900,
            shims: join(p.out, 'shims'),
            wrap: p.cfg.shims?.wrap_all ?? [],
            timeoutPath: resolveExecutable('timeout', p.cfg, p.env),
          });
          writeStatus(p, 'running', {
            cli: spec.cli,
            model: spec.model,
            attempt,
          });
          emit('attempt-start', spec.cli, attempt);
          let kind = 'missing';
          let rc: number | null = 127;
          let seconds = 0;
          let confirmed = true;
          let terminationSignal: string | undefined;
          let nativeGroup: GroupRecord | undefined;
          let previousDigest: string | null = null;
          let pendingDigest: Promise<void> | undefined;
          let digestChanged = false;
          let lastGit = 0;
          const progress = async (): Promise<boolean> => {
            if (
              performance.now() - lastGit >
                duration(p.env.AGENT_RUN_GIT_POLL_SECONDS || 60) * 1000 &&
              !pendingDigest
            ) {
              lastGit = performance.now();
              pendingDigest = gitDigest(
                p.cwd,
                p.out,
                git,
                discoveryEnv(p.env),
                combined,
                ownership,
              )
                .then((d) => {
                  if (
                    d !== null &&
                    previousDigest !== null &&
                    d !== previousDigest
                  )
                    digestChanged = true;
                  if (d !== null) previousDigest = d;
                })
                .finally(() => {
                  pendingDigest = undefined;
                });
            }
            const changed = digestChanged;
            digestChanged = false;
            return changed;
          };
          if (executable) {
            previousDigest = await gitDigest(
              p.cwd,
              p.out,
              git,
              discoveryEnv(p.env),
              combined,
              ownership,
            );
            lastGit = performance.now();
            argv[0] = executable;
            const result = await ownedProcess({
              argv,
              cwd: p.cwd,
              env,
              ...(stdin ? { stdin: join(p.out, 'prompt.md') } : {}),
              stdout: join(p.out, 'run.log'),
              stderr: join(p.out, 'run.err'),
              timeout: remaining,
              stall: p.stall,
              poll: duration(p.env.AGENT_RUN_POLL_SECONDS || 2),
              signal: combined,
              onAnchor: async (group) => {
                nativeGroup = group;
                await ownership.record(group);
              },
              onProgress: progress,
              heartbeat: () =>
                writeStatus(p, 'running', {
                  cli: spec.cli,
                  model: spec.model,
                  attempt,
                }),
              heartbeatSeconds: duration(p.cfg.defaults.heartbeat ?? 30),
            });
            await pendingDigest;
            seconds = result.duration;
            confirmed = result.confirmed;
            rc = result.status ? nativeCode(result.status) : null;
            terminationSignal = result.controllerSignal;
            kind = signal?.aborted
              ? 'cancelled'
              : deadline.signal.aborted || result.kind === 'timeout'
                ? 'timeout'
                : result.kind === 'stall'
                  ? 'stall'
                  : result.status?.missing
                    ? 'missing'
                    : rc === 0
                      ? 'ok'
                      : 'error';
          } else {
            atomicWrite(join(p.out, 'run.log'), '');
            atomicWrite(join(p.out, 'run.err'), 'command not found\n');
          }
          if (confirmed && nativeGroup) await ownership.settle(nativeGroup);
          else if (!confirmed) retain = true;
          checkOutput(p.out);
          if (existsSync(join(p.out, 'last.md')))
            chmodSync(join(p.out, 'last.md'), 0o600);
          const logFd = openSync(
            join(p.out, 'run.log'),
            constants.O_APPEND | constants.O_WRONLY | constants.O_NOFOLLOW,
          );
          try {
            writeSync(logFd, `\nEXIT=${rc ?? '-'} (${spec.cli})\n`);
          } finally {
            closeSync(logFd);
          }
          if (
            kind === 'ok' &&
            spec.cli === 'claude' &&
            p.cfg.defaults.claude_stream !== false
          ) {
            let lastAnswer: string | undefined;
            for (const line of readFileSync(
              join(p.out, 'run.log'),
              'utf8',
            ).split('\n')) {
              try {
                const row: unknown = JSON.parse(line);
                if (
                  row &&
                  typeof row === 'object' &&
                  'type' in row &&
                  row.type === 'result' &&
                  'result' in row &&
                  typeof row.result === 'string'
                )
                  lastAnswer = row.result;
              } catch {
                /* Native output need not be JSON. */
              }
            }
            if (lastAnswer !== undefined)
              atomicWrite(
                join(p.out, 'last.md'),
                lastAnswer.replace(/\n+$/, '') + '\n',
              );
          }
          let matched = '';
          if (kind === 'error') {
            const text =
              tail(join(p.out, 'run.err'), 1 << 20) +
              '\n' +
              tail(
                join(p.out, 'run.log'),
                { claude: 16384, codex: 2048, agy: 4096 }[spec.cli],
              );
            const rx = p.cfg.limits?.[spec.cli];
            const match = rx ? new RegExp(rx, 'i').exec(text) : null;
            if (match) {
              kind = 'limit';
              matched = redact(
                text
                  .slice(
                    Math.max(0, match.index - 80),
                    match.index + match[0].length + 160,
                  )
                  .trim(),
                p.env,
              );
            }
          }
          kinds.push(kind);
          emit('attempt-end', spec.cli, attempt);
          await appendJsonl(join(p.state, 'runs.jsonl'), {
            ts: iso(),
            bot: p.bot,
            task: p.input.task,
            cli: spec.cli,
            alias,
            model: spec.model,
            repo: redact(p.repo, p.env),
            run_id: p.runId,
            attempt,
            exit_code: rc,
            duration_s: Math.round(seconds * 100) / 100,
            result: kind === 'cancelled' ? 'error' : kind,
            ...(rc === null && terminationSignal
              ? { termination_signal: terminationSignal }
              : {}),
          });
          archive(p.out, attempt, alias);
          if (!confirmed) {
            const code = signal?.aborted ? 143 : kind === 'timeout' ? 124 : 1;
            return terminal({
              code,
              marker: 'STOP',
              reason: 'cleanup-unconfirmed',
              text:
                (code === 143
                  ? 'agent-run terminated'
                  : code === 124
                    ? 'timeout'
                    : 'cleanup-unconfirmed') + ' cleanup=unconfirmed',
              ...last,
            });
          }
          if (signal?.aborted)
            return terminal({
              code: 143,
              marker: 'STOP',
              reason: 'cancelled',
              text: 'agent-run terminated',
              ...last,
            });
          if (kind === 'ok')
            return terminal({ code: 0, marker: 'DONE', ...last });
          if (kind === 'timeout')
            return terminal({
              code: 124,
              marker: 'STOP',
              reason: 'timeout',
              text: 'timeout',
              ...last,
            });
          if (kind === 'error')
            return terminal({
              code: rc && ![2, 75, 78, 124, 143].includes(rc) ? rc : 1,
              marker: 'STOP',
              reason: 'cli-error',
              text: `cli exited non-zero cli_exit=${rc ?? '-'}`,
              ...(rc !== null ? { cliExit: rc } : {}),
              ...last,
            });
          let reset: Date | undefined;
          if (kind === 'limit') {
            let when = parseReset(matched);
            if (when && +when <= Date.now()) when = null;
            if (
              !when &&
              spec.cli === 'agy' &&
              executable &&
              !combined.aborted
            ) {
              try {
                const usage = await probe(
                  [executable, 'usage'],
                  p.cwd,
                  env,
                  Math.min(
                    10,
                    p.timeout - (performance.now() - started) / 1000,
                  ),
                  combined,
                  ownership,
                );
                when = parseAgyUsage(usage.stdout);
                if (when && +when <= Date.now()) when = null;
              } catch {
                /* A missing reset uses the documented guess. */
              }
            }
            const guess = !when;
            when ??= new Date(
              Date.now() + duration(p.cfg.defaults.reset_guess ?? '1h') * 1000,
            );
            reset = await setCooldown(p.state, spec.cli, when, {
              model: spec.model,
              run_id: p.runId,
              set_at: iso(),
            });
            await appendJsonl(join(p.state, 'limits.jsonl'), {
              ts: iso(),
              bot: p.bot,
              task: p.input.task,
              cli: spec.cli,
              model: spec.model,
              repo: redact(p.repo, p.env),
              run_id: p.runId,
              exit_code: rc,
              reset_at: iso(when),
              reset_guess: guess,
              matched_text: matched.slice(0, 400),
            });
            emit('limit', spec.cli, attempt);
          }
          if (signal?.aborted)
            return terminal({
              code: 143,
              marker: 'STOP',
              reason: 'cancelled',
              text: 'agent-run terminated',
              ...last,
            });
          if (deadline.signal.aborted)
            return terminal({
              code: 124,
              marker: 'STOP',
              reason: 'timeout',
              text: 'run timeout budget used',
              ...last,
            });
          if (!p.failover)
            return terminal(
              reset
                ? {
                    code: 75,
                    marker: 'BLOCKED',
                    reason: 'cooldown',
                    resetAt: iso(reset),
                    ...last,
                  }
                : {
                    code: 1,
                    marker: 'STOP',
                    reason: kind === 'stall' ? 'stall' : 'missing',
                    text: kind,
                    ...last,
                  },
            );
        }
        const resets = p.order
          .map((a) => readCooldown(p.state, p.cfg.alias[a]!.cli))
          .filter((d) => d !== null);
        if (resets.length)
          return terminal({
            code: 75,
            marker: 'BLOCKED',
            reason: 'cooldown',
            resetAt: iso(new Date(Math.min(...resets.map(Number)))),
            ...last,
          });
        return terminal({
          code: 1,
          marker: 'STOP',
          reason: 'missing',
          text: `every candidate failed (${kinds.join(', ')})`,
          ...last,
        });
      } finally {
        clearTimeout(timeoutTimer);
      }
    } catch (error) {
      if (error instanceof OutputBusyError)
        return {
          exitCode: 1,
          marker: 'STOP',
          reason: 'io',
          runId: p.runId,
          out: p.out,
          evidenceWritten: false,
          artifacts: {},
        };
      if (!lease)
        return preflightFailure(
          p.input,
          error instanceof LauncherConfigError ? 2 : 1,
          error instanceof LauncherConfigError ? 'config' : 'io',
        );
      return terminal({
        code: signal?.aborted
          ? 143
          : error instanceof LauncherConfigError
            ? 2
            : 1,
        marker: 'STOP',
        reason: signal?.aborted
          ? 'cancelled'
          : error instanceof LauncherConfigError
            ? 'config'
            : 'io',
        text: signal?.aborted
          ? 'agent-run terminated'
          : error instanceof LauncherConfigError
            ? error.message
            : 'io',
        ...last,
      });
    }
  }
  const result = await executeOwned();
  if (lease && !retain) {
    try {
      await lease.release();
    } catch {
      return finish(p, {
        code:
          result.exitCode === 124 || result.exitCode === 143
            ? result.exitCode
            : 1,
        marker: 'STOP',
        reason: 'io',
        text: 'io',
        ...last,
      });
    }
  }
  return result;
}
export async function runTask(
  input: RunTaskInput,
  options: LauncherOptions = {},
): Promise<RunResult> {
  let p: Prepared;
  try {
    p = await prepare(input, options);
  } catch (error) {
    return preflightFailure(
      input,
      error instanceof LauncherConfigError ? 2 : 1,
      error instanceof LauncherConfigError ? 'config' : 'io',
      options.environment,
    );
  }
  return runPrepared(p, options);
}
