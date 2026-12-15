import {
  copyFileSync,
  existsSync,
  lstatSync,
  readdirSync,
  rmSync,
} from 'node:fs';
import { attemptArchive, managed } from './artifact-names.js';
import { join } from 'node:path';
import { atomicWrite, iso, noSymlink, privateDir } from './state.js';
import type { Environment } from './environment.js';
import { redact, snapshot } from './environment.js';
import type { Prepared } from './routing.js';
import type {
  ArtifactRef,
  LauncherCli,
  RunReason,
  RunResult,
} from './types.js';
export const SAFETY =
  'Never use pkill, killall or pattern-based killing. Kill only PIDs/process groups you started and recorded.';
export const FOOTER =
  'Rules for any test or build you run: use timeout --foreground -k 10 900 (or less) for Godot, pytest, cargo test, go test and similar commands. The phrase timeout 900 is guidance; use --foreground to retain process-group ownership. Never leave a command running with no time limit.';
export function checkOutput(out: string): void {
  noSymlink(out);
  for (const name of managed) {
    const entry = lstatSync(join(out, name), { throwIfNoEntry: false });
    if (
      entry?.isSymbolicLink() ||
      (entry && ['run.log', 'run.err', 'last.md'].includes(name) && !entry.isFile())
    )
      throw new Error('invalid managed artifact');
  }
  if (existsSync(out))
    for (const name of readdirSync(out))
      if (attemptArchive.test(name)) noSymlink(join(out, name));
}
export function clearOutput(out: string): void {
  checkOutput(out);
  privateDir(out);
  for (const name of readdirSync(out))
    if (
      ['.end', 'last.md', 'run.log', 'run.err'].includes(name) ||
      attemptArchive.test(name)
    ) {
      const path = join(out, name);
      if (!lstatSync(path).isFile())
        throw new Error('invalid managed artifact');
      rmSync(path);
    }
}
export function writePrompt(p: Prepared): void {
  atomicWrite(
    join(p.out, 'prompt.md'),
    p.prompt.replace(/\n+$/, '') +
      '\n\n---\n' +
      (p.cfg.defaults.prompt_footer ?? FOOTER) +
      '\n' +
      SAFETY +
      '\n',
  );
}
export function writeStatus(
  p: Prepared,
  state: string,
  extra: Record<string, string | number> = {},
): void {
  const fields: Record<string, string | number> = {
    run: p.runId,
    bot: p.bot,
    task: p.input.task,
    repo: p.repo,
    state,
    started: p.started ?? iso(),
    heartbeat: iso(),
    timeout: `${Math.trunc(p.timeout)}s`,
    stall: `${Math.trunc(p.stall)}s`,
    ...extra,
  };
  atomicWrite(
    join(p.out, 'STATUS.md'),
    '# agent-run status\n\n' +
      Object.entries(fields)
        .map(
          ([key, value]) =>
            `- ${key.replaceAll('_', ' ')}: ${redact(String(value), p.env).replace(/[\r\n]/g, ' ')}`,
        )
        .join('\n') +
      '\n',
  );
}
export function archive(out: string, attempt: number, alias: string): string[] {
  const archived: string[] = [];
  for (const [from, to] of [
    ['run.log', `run.${attempt}.${alias}.log`],
    ['run.err', `run.${attempt}.${alias}.err`],
    ['last.md', `run.${attempt}.${alias}.last.md`],
  ]) {
    const src = join(out, from!);
    if (existsSync(src)) {
      noSymlink(src);
      const dest = join(out, to!);
      noSymlink(dest);
      copyFileSync(src, dest);
      archived.push(to!);
    }
  }
  return archived;
}
export function artifacts(
  out?: string,
  environment?: Environment,
  endWritten?: boolean,
  archives: string[] = [],
): Record<string, ArtifactRef> {
  if (!out) return {};
  return Object.fromEntries(
    [
      ['prompt', 'prompt.md'],
      ['status', 'STATUS.md'],
      ['end', '.end'],
      ['stdout', 'run.log'],
      ['stderr', 'run.err'],
      ['last', 'last.md'],
      ...archives.map((file) => [file, file]),
    ].map(([key, file]) => {
      const path = join(out, file!);
      let present = false;
      let failed = key === 'end' && endWritten === false;
      try {
        const stat = lstatSync(path, { throwIfNoEntry: false });
        present = !!stat?.isFile();
        failed ||= !!stat && !present;
      } catch {
        failed = true;
      }
      return [
        key,
        {
          path: redact(path, environment ?? snapshot()),
          present,
          writeStatus: failed ? 'failed' : present ? 'written' : 'absent',
        },
      ];
    }),
  );
}
export interface Terminal {
  code: number;
  marker: RunResult['marker'];
  reason?: RunReason;
  text?: string;
  cli?: LauncherCli;
  model?: string;
  cliExit?: number;
  resetAt?: string;
}
export function writeEnd(out: string, terminal: Terminal, environment: Environment): void {
  atomicWrite(
    join(out, '.end'),
    `EXIT=${terminal.code} CLI=${terminal.cli || '-'} MODEL=${terminal.model || '-'}\n${terminal.marker}\n` +
      (terminal.resetAt
        ? `reset_at=${terminal.resetAt}\n`
        : terminal.text
          ? `reason=${redact(terminal.text, environment).replace(/[\r\n]/g, ' ')}\n`
          : ''),
  );
}
export function finish(
  p: Prepared,
  terminal: Terminal,
  archives: string[] = [],
): RunResult {
  let code = terminal.code;
  let marker = terminal.marker;
  let reason = terminal.reason;
  let written = false;
  try {
    writeStatus(p, marker, {
      cli: terminal.cli || '-',
      model: terminal.model || '-',
      exit: code,
    });
    writeEnd(p.out, terminal, p.env);
    written = true;
  } catch {
    code = code === 143 || code === 124 ? code : 1;
    marker = 'STOP';
    reason = terminal.reason === 'cleanup-unconfirmed' ? terminal.reason : 'io';
    try {
      writeStatus(p, marker, {
        cli: terminal.cli || '-',
        model: terminal.model || '-',
        exit: code,
      });
    } catch {
      /* Try to publish the terminal sentinel independently. */
    }
    try {
      writeEnd(p.out, {
        ...(terminal.cli ? { cli: terminal.cli } : {}),
        ...(terminal.model ? { model: terminal.model } : {}),
        code,
        marker,
        text: reason === 'cleanup-unconfirmed' ? terminal.text ?? reason : 'io',
      }, p.env);
      written = true;
    } catch {
      /* The caller receives evidenceWritten=false. */
    }
  }
  const base = {
    runId: p.runId,
    out: redact(p.out, p.env),
    ...(terminal.cli ? { cli: terminal.cli } : {}),
    ...(terminal.model ? { model: terminal.model } : {}),
    ...(reason ? { reason } : {}),
    ...(terminal.cliExit !== undefined ? { cliExit: terminal.cliExit } : {}),
    ...(terminal.resetAt ? { resetAt: terminal.resetAt } : {}),
    evidenceWritten: written,
    artifacts: artifacts(p.out, p.env, written, archives),
  };
  if (marker === 'DONE' && code === 0)
    return { ...base, marker: 'DONE', exitCode: 0 };
  if (marker === 'BLOCKED' && (code === 75 || code === 78))
    return { ...base, marker: 'BLOCKED', exitCode: code };
  return { ...base, marker: 'STOP', exitCode: code };
}
