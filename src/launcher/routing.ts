import { isSea } from 'node:sea';
import { readFileSync, realpathSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { randomBytes } from 'node:crypto';
import {
  ceilingsFor,
  CLIS,
  duration,
  LauncherConfigError,
  loadRouting,
  plainName,
  resolveExecutable,
} from './config.js';
import { redact, snapshot, stateDir } from './environment.js';
import type { Environment } from './environment.js';
import type { LauncherOptions, Routing, RunTaskInput } from './types.js';
export function candidates(
  cfg: Routing,
  input: RunTaskInput,
  counter: number,
): { order: string[]; failover: boolean } {
  const t = cfg.task[input.task];
  if (!Object.hasOwn(cfg.task, input.task) || !t)
    throw new LauncherConfigError('unknown task');
  let order: string[];
  let failover: boolean;
  if (input.model && t.seats)
    throw new LauncherConfigError('fixed seats use --seat, not --model');
  if (input.cli && !CLIS.includes(input.cli))
    throw new LauncherConfigError('invalid cli');
  if (input.model) {
    if (!Object.hasOwn(cfg.alias, input.model))
      throw new LauncherConfigError('unknown model alias');
    order = [input.model];
    failover = false;
  } else if (t.seats) {
    if (!input.seat || !Object.hasOwn(t.seats, input.seat))
      throw new LauncherConfigError('task needs --seat');
    order = [t.seats[input.seat]!];
    failover = false;
  } else {
    order = [...t.order!];
    const rotate = t.rotate ?? [];
    if (rotate.length) {
      const k = counter % rotate.length;
      order = [
        ...rotate.slice(k),
        ...rotate.slice(0, k),
        ...order.filter((a) => !rotate.includes(a)),
      ];
    }
    failover = t.failover ?? true;
  }
  if (input.writer && t.avoid_writer) {
    const writer = cfg.alias[input.writer];
    if (!Object.hasOwn(cfg.alias, input.writer) || !writer)
      throw new LauncherConfigError('unknown writer alias');
    order = order.filter((a) => cfg.alias[a]!.cli !== writer.cli);
  }
  if (input.cli) order = order.filter((a) => cfg.alias[a]!.cli === input.cli);
  if (!order.length)
    throw new LauncherConfigError('--cli/--writer remove every candidate');
  const allow = cfg.privacy?.allow;
  if (allow)
    order = allow.includes('none')
      ? []
      : order.filter(
          (a) => allow.includes(a) || allow.includes(cfg.alias[a]!.cli),
        );
  order = order.filter((a) =>
    ceilingsFor(cfg).every(
      (p) =>
        !p.allow.includes('none') &&
        p.allow.some((token) =>
          CLIS.includes(token as never)
            ? cfg.alias[a]!.cli === token
            : token === a &&
              p.aliases[a]?.cli === cfg.alias[a]!.cli &&
              p.aliases[a]?.model === cfg.alias[a]!.model,
        ),
    ),
  );
  return { order: failover ? order : order.slice(0, 1), failover };
}
export async function prepare(
  input: RunTaskInput,
  options: LauncherOptions = {},
) {
  options.signal?.throwIfAborted();
  const env = snapshot(options.environment);
  const [major, minor, patch] = process.versions.node.split('.').map(Number);
  if (major !== 24 || minor! < 22 || (minor === 22 && patch! < 3))
    throw new LauncherConfigError('unsupported Node version');
  if (
    process.platform === 'win32' ||
    process.release.name !== 'node' ||
    'electron' in process.versions ||
    isSea()
  )
    throw new LauncherConfigError('unsupported Node host');
  let repo: string;
  try {
    repo = realpathSync(resolve(input.repo));
    if (!statSync(repo).isDirectory()) throw new Error();
  } catch {
    throw new LauncherConfigError('repo is not a directory');
  }
  if (!plainName(input.task)) throw new LauncherConfigError('invalid task');
  const bot = input.bot || env.AGENT_BOT || 'unknown';
  for (const value of [bot, input.task, input.runId ?? ''])
    if (
      redact(value, env) !== value ||
      Array.from(value).some((c) => [0, 10, 13].includes(c.charCodeAt(0)))
    )
      throw new LauncherConfigError('invalid identifier');
  if (input.runId && !/^[A-Za-z0-9][A-Za-z0-9_-]{0,100}$/.test(input.runId))
    throw new LauncherConfigError('invalid run id');
  const cfg = await loadRouting({
    repo,
    environment: env,
    ...(options.signal ? { signal: options.signal } : {}),
    ...(input.routingPath ? { routingPath: resolve(input.routingPath) } : {}),
  });
  const task = cfg.task[input.task];
  if (!Object.hasOwn(cfg.task, input.task) || !task)
    throw new LauncherConfigError('unknown task');
  const timeout = duration(
    input.timeout ?? task.timeout ?? cfg.defaults.timeout ?? '60m',
  );
  const stall = duration(
    input.stall ?? task.stall ?? cfg.defaults.stall ?? '20m',
  );
  if (timeout <= 0 || stall <= 0)
    throw new LauncherConfigError('timeout and stall must be positive');
  const maxWait = duration(input.maxWait ?? '6h');
  for (const key of ['AGENT_RUN_POLL_SECONDS', 'AGENT_RUN_GIT_POLL_SECONDS'])
    if (env[key] && duration(env[key]) <= 0)
      throw new LauncherConfigError('invalid poll interval');
  let prompt: string;
  try {
    prompt =
      input.prompt.kind === 'file'
        ? readFileSync(resolve(input.prompt.path), 'utf8')
        : input.prompt.text;
  } catch {
    throw new LauncherConfigError('cannot read prompt file');
  }
  if (!prompt.trim())
    throw new LauncherConfigError('give --prompt-file or --prompt');
  const runId =
    input.runId ||
    `${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15).replace('T', '-')}-${randomBytes(4).toString('hex')}`;
  const out = resolve(input.out || join(stateDir(env), 'runs', runId));
  for (const cli of [...CLIS, 'timeout'] as const)
    resolveExecutable(cli, cfg, env);
  const selection = candidates(cfg, input, 0);
  return {
    input,
    env,
    cfg,
    task,
    repo,
    cwd: repo,
    timeout,
    stall,
    maxWait,
    prompt,
    runId,
    out,
    bot,
    state: stateDir(env),
    started: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    usesRotation: !!task.rotate?.length && !input.model && !task.seats,
    ...selection,
  };
}
export type Prepared = Awaited<ReturnType<typeof prepare>>;
export const publicPath = (value: string, env: Environment): string =>
  redact(value, env);
