import { redact } from './environment.js';
import { basename, join, resolve } from 'node:path';
import { acquireLease, atomicWrite } from './state.js';
import { checkOutput, clearOutput } from './artifacts.js';
import { prepare } from './routing.js';
import { resolveExecutable, LauncherConfigError } from './config.js';
import { probe, selfEntry } from './process.js';
import type { LauncherOptions, RunTaskInput } from './types.js';
export class TmuxLaunchError extends LauncherConfigError {}
export const quote = (s: string): string =>
  /^[A-Za-z0-9_./:=+-]+$/.test(s) ? s : `'${s.replaceAll("'", "'\\''")}'`;
const slug = (s: string): string =>
  s
    .replace(/[^A-Za-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24) || 'x';
export async function launchTmux(
  input: RunTaskInput,
  options: LauncherOptions = {},
): Promise<{ tmux_session: string; run_id: string; out: string }> {
  const p = await prepare(input, options);
  const tmux = resolveExecutable('tmux', p.cfg, p.env);
  if (!tmux) throw new LauncherConfigError('tmux unavailable');
  checkOutput(p.out);
  const lease = await acquireLease(p.out, undefined, options.signal);
  let reserved = false;
  try {
    clearOutput(p.out);
    atomicWrite(join(p.out, 'prompt.in'), p.prompt);
    const token = await lease.reserve();
    reserved = true;
    const name =
      `agentrun-${slug(redact(basename(p.repo), p.env))}-${slug(input.task)}-${p.runId}`.replaceAll(
        '.',
        '-',
      );
    const self = selfEntry();
    const inner = [
      self.nodePath,
      self.cliPath,
      input.task,
      '--repo',
      p.repo,
      '--run-id',
      p.runId,
      '--out',
      p.out,
      '--prompt-file',
      join(p.out, 'prompt.in'),
      '--max-wait',
      String(input.maxWait ?? '6h'),
      '--reservation',
      token,
    ];
    for (const [flag, value] of [
      ['bot', input.bot],
      ['timeout', input.timeout],
      ['stall', input.stall],
      ['seat', input.seat],
      ['model', input.model],
      ['cli', input.cli],
      ['writer', input.writer],
    ] as const)
      if (value !== undefined) inner.push(`--${flag}=${value}`);
    const routing = input.routingPath || p.env.AGENT_RUN_ROUTING;
    if (routing) inner.push('--routing', resolve(routing));
    inner.push(input.wait === false ? '--no-wait' : '--wait');
    if (input.worktree) inner.push('--worktree');
    const allowed = [
      'PATH',
      'HOME',
      'AGENT_BOT',
      'CODEX_HOME',
      'XDG_STATE_HOME',
      'XDG_CONFIG_HOME',
      'AGENT_RUN_ROUTING',
      'AGENT_RUN_STATE_DIR',
      'AGENT_RUN_POLL_SECONDS',
      'AGENT_RUN_GIT_POLL_SECONDS',
      ...['CLAUDE', 'CODEX', 'AGY', 'GIT', 'TMUX', 'TIMEOUT'].map(
        (c) => `AGENT_RUN_${c}_PATH`,
      ),
    ];
    const envPairs = allowed
      .filter((k) => p.env[k] !== undefined && k !== 'AGENT_RUN_STATE_DIR')
      .map((k) =>
        k === 'PATH'
          ? 'PATH=' +
            p.env
              .PATH!.split(':')
              .filter(Boolean)
              .map((d) => resolve(d))
              .join(':')
          : `${k}=${['AGENT_RUN_ROUTING', 'XDG_CONFIG_HOME', 'HOME', 'CODEX_HOME'].includes(k) && p.env[k] ? resolve(p.env[k]!) : p.env[k]}`,
      );
    envPairs.push(
      `AGENT_RUN_STATE_DIR=${p.state}`,
      'DD_INSTRUMENT_SERVICE_WITH_APM=false',
    );
    const argv = ['env', '-i', ...envPairs, ...inner];
    if (argv.some((arg) => redact(arg, p.env) !== arg))
      throw new LauncherConfigError('sensitive tmux argument');
    const command = argv.map(quote).join(' ');
    const r = await probe(
      [tmux, 'new-session', '-d', '-s', name, '-c', p.repo, command],
      p.repo,
      { ...p.env, DD_INSTRUMENT_SERVICE_WITH_APM: 'false' },
      20,
      options.signal,
    );
    if (r.code !== 0) throw new LauncherConfigError('tmux new-session failed');
    return { tmux_session: name, run_id: p.runId, out: redact(p.out, p.env) };
  } catch (error) {
    if (reserved) {
      try {
        const rollback = await acquireLease(p.out, lease.token);
        try {
          atomicWrite(
            join(p.out, '.end'),
            options.signal?.aborted
              ? 'EXIT=143 CLI=- MODEL=-\nSTOP\nreason=agent-run terminated\n'
              : 'EXIT=2 CLI=- MODEL=-\nSTOP\nreason=tmux launch failed\n',
          );
        } finally {
          await rollback.release();
        }
      } catch {
        /* A claimed inner owner is the sole finalizer. */
      }
    }
    if (reserved) throw new TmuxLaunchError('tmux launch failed');
    throw error;
  } finally {
    if (!reserved) await lease.release();
  }
}
