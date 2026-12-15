#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { materializeAssets } from './install.js';
import { OutputBusyError } from './state.js';
import { launchTmux, TmuxLaunchError } from './tmux.js';
import { prepare } from './routing.js';
import { planTask, preflightFailure, runPrepared } from './run.js';
import { supervise } from './supervisor.js';
import { LauncherConfigError } from './config.js';
import type { RunTaskInput, ReviewSeat, LauncherCli } from './types.js';
const args = process.argv.slice(2);
if (args[0] === '--internal-supervise') await supervise();
else if (args[0] === '--internal-install-assets' && args.length === 2)
  materializeAssets(args[1]!);
else if (args[0] === '--internal-build-identity')
  console.log(
    JSON.stringify({
      version: LAUNCHER_VERSION,
      inputs_sha256: LAUNCHER_INPUTS,
    }),
  );
else {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  const signals = ['SIGTERM', 'SIGHUP', 'SIGINT'] as const;
  let executing = false;
  let fallback: { out?: string; reservation?: string; dry?: boolean } = {};
  try {
    const strings = [
      'repo',
      'prompt-file',
      'brief',
      'prompt',
      'out',
      'bot',
      'seat',
      'model',
      'cli',
      'writer',
      'timeout',
      'stall',
      'routing',
      'run-id',
      'max-wait',
      'reservation',
    ];
    const options: Record<string, { type: 'string' | 'boolean' }> = {};
    for (const name of strings) options[name] = { type: 'string' };
    for (const name of [
      'tmux',
      'worktree',
      'wait',
      'no-wait',
      'dry-run',
      'help',
      'version',
    ])
      options[name] = { type: 'boolean' };
    // Keep missing values explicit so fallback evidence sees subsequent options.
    const normalized: string[] = [];
    for (let i = 0; i < args.length; i++) {
      const arg = args[i]!;
      if (arg === '--') {
        normalized.push(...args.slice(i));
        break;
      }
      if (arg.startsWith('--') && strings.includes(arg.slice(2))) {
        const value = args[i + 1];
        normalized.push(
          arg +
            '=' +
            (value === undefined || value.startsWith('-') ? '' : args[++i]),
        );
      } else normalized.push(arg);
    }
    const parsing = { args: normalized, options, allowPositionals: true };
    const loose = parseArgs({ ...parsing, strict: false }).values;
    fallback = {
      ...(typeof loose.out === 'string' ? { out: loose.out } : {}),
      ...(typeof loose.reservation === 'string'
        ? { reservation: loose.reservation }
        : {}),
      dry: loose['dry-run'] === true,
    };
    const {
      values: v,
      positionals,
      tokens,
    } = parseArgs({ ...parsing, tokens: true });
    if (tokens.some((t) => t.kind === 'option' && t.value === ''))
      throw new Error();
    if (v.version) console.log(`agent-run v${LAUNCHER_VERSION}`);
    else if (v.help)
      console.log(
        'agent-run <task> --repo <path> --prompt-file <file> [--model alias] [--seat opus|sol|agy] [--cli claude|codex|agy] [--timeout 60m] [--stall 20m] [--out dir] [--routing file] [--dry-run] [--tmux] [--worktree] [--wait|--no-wait] [--max-wait 6h] [--bot name] [--writer alias] [--brief file] [--prompt text]',
      );
    else {
      if (positionals.length !== 1 || typeof v.repo !== 'string')
        throw new Error();
      const input: RunTaskInput = {
        task: positionals[0]!,
        repo: v.repo,
        prompt:
          v['prompt-file'] || v.brief
            ? { kind: 'file', path: String(v['prompt-file'] || v.brief) }
            : { kind: 'inline', text: String(v.prompt || '') },
        ...Object.fromEntries(
          [
            ['out', 'out'],
            ['bot', 'bot'],
            ['model', 'model'],
            ['writer', 'writer'],
            ['timeout', 'timeout'],
            ['stall', 'stall'],
            ['routing', 'routingPath'],
            ['run-id', 'runId'],
            ['max-wait', 'maxWait'],
          ]
            .filter(([flag]) => v[flag!] !== undefined)
            .map(([flag, key]) => [key, v[flag!] as string]),
        ),
        ...(v.seat ? { seat: v.seat as ReviewSeat } : {}),
        ...(v.cli ? { cli: v.cli as LauncherCli } : {}),
        wait:
          tokens
            .filter((t) => t.kind === 'option')
            .filter((t) => t.name === 'wait' || t.name === 'no-wait')
            .at(-1)?.rawName !== '--no-wait',
        worktree: !!v.worktree,
      };
      if (v['dry-run'])
        console.log(JSON.stringify(await planTask(input), null, 2));
      else {
        executing = true;
        for (const signal of signals) process.on(signal, cancel);
        if (v.tmux) {
          console.log(
            JSON.stringify(
              await launchTmux(input, { signal: controller.signal }),
            ),
          );
          process.exitCode = 0;
        } else {
          const options = { signal: controller.signal };
          const result = await runPrepared(
            await prepare(input, options),
            options,
            fallback.reservation,
          );
          process.exitCode = result.exitCode;
          if (result.exitCode)
            console.error(
              `agent-run: ${result.reason ?? result.marker}${result.evidenceWritten ? '' : ' (no terminal evidence)'}`,
            );
        }
      }
    }
  } catch (error) {
    const reason = controller.signal.aborted
      ? 'cancelled'
      : !executing || error instanceof LauncherConfigError
        ? 'config'
        : 'io';
    const code = reason === 'cancelled' ? 143 : reason === 'config' ? 2 : 1;
    const diagnostic = reason === 'cancelled'
      ? 'agent-run terminated'
      : error instanceof LauncherConfigError || error instanceof OutputBusyError
        ? error.message
        : reason === 'config' ? 'invalid arguments or configuration' : 'io';
    console.error(`agent-run: ${diagnostic}`);
    process.exitCode = code;
    if (
      fallback.out &&
      !fallback.out.includes('\0') &&
      !fallback.dry &&
      !(error instanceof TmuxLaunchError) &&
      !(error instanceof OutputBusyError)
    )
      await preflightFailure(
        { out: fallback.out },
        code,
        reason,
        undefined,
        fallback.reservation,
        controller.signal,
      );
    if (controller.signal.aborted) process.exitCode = 143;
  } finally {
    for (const signal of signals) process.removeListener(signal, cancel);
  }
}
