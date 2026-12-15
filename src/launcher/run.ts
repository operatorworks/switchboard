import type { RunTaskInput, LauncherOptions, LaunchPlan, RunResult } from './types.js';
import { LauncherConfigError } from './config.js';
import { prepare, candidates } from './routing.js';
import { buildArgv } from './commands.js';
import { nextCounter, readCooldown, iso } from './state.js';
import { redact } from './environment.js';
export async function planTask(input: RunTaskInput, options: LauncherOptions = {}): Promise<LaunchPlan> {
  const p = await prepare(input,options);
  const { order, failover } = candidates(p.cfg,input,p.usesRotation ? await nextCounter(p.state,input.task,false) : 0);
  return { task: p.input.task, repo: redact(p.repo,p.env), timeout_s: Math.trunc(p.timeout), stall_s: Math.trunc(p.stall), failover, candidates: order.map(alias => {
    const spec = p.cfg.alias[alias]!; const { argv } = buildArgv(alias,spec,p.task,p.cwd,p.out,p.cfg.defaults);
    const override = p.env[`AGENT_RUN_${spec.cli.toUpperCase()}_PATH`] || p.cfg.executables?.[spec.cli]; if (override) argv[0] = override;
    return { alias, ...spec, argv: argv.map(v => redact(v,p.env)), cooldown_until: readCooldown(p.state,spec.cli) ? iso(readCooldown(p.state,spec.cli)!) : null };
  }) };
}
export async function runTask(_input: RunTaskInput, _options?: LauncherOptions): Promise<RunResult> { throw new LauncherConfigError('Runner implementation pending'); }
