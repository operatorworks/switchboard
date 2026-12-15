#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { planTask, runTask } from './run.js';
import type { RunTaskInput, ReviewSeat, LauncherCli } from './types.js';
const args = process.argv.slice(2);
if (args.includes('--version')) console.log(`agent-run v${LAUNCHER_VERSION}`);
else if (args.includes('--help')) console.log('agent-run <task> --repo <path> --prompt-file <file> [--model alias] [--seat opus|sol|agy] [--cli claude|codex|agy] [--timeout 60m] [--stall 20m] [--out dir] [--routing file] [--dry-run] [--tmux] [--worktree] [--wait|--no-wait] [--max-wait 6h] [--bot name] [--writer alias] [--brief file] [--prompt text]');
else {
  try {
    const strings = ['repo','prompt-file','brief','prompt','out','bot','seat','model','cli','writer','timeout','stall','routing','run-id','max-wait'];
    const options: Record<string,{ type: 'string' | 'boolean' }> = {};
    for (const name of strings) options[name] = { type: 'string' };
    for (const name of ['tmux','worktree','wait','no-wait','dry-run']) options[name] = { type: 'boolean' };
    const { values: v, positionals } = parseArgs({ args, options, allowPositionals: true });
    if (positionals.length !== 1 || typeof v.repo !== 'string') throw new Error();
    const input: RunTaskInput = { task: positionals[0]!, repo: v.repo, prompt: v['prompt-file'] || v.brief ? { kind: 'file', path: String(v['prompt-file'] || v.brief) } : { kind: 'inline', text: String(v.prompt || '') },
      ...Object.fromEntries([['out','out'],['bot','bot'],['model','model'],['writer','writer'],['timeout','timeout'],['stall','stall'],['routing','routingPath'],['run-id','runId'],['max-wait','maxWait']].filter(([flag]) => v[flag!] !== undefined).map(([flag,key]) => [key,v[flag!] as string])),
      ...(v.seat ? { seat: v.seat as ReviewSeat } : {}), ...(v.cli ? { cli: v.cli as LauncherCli } : {}), wait: !v['no-wait'], worktree: !!v.worktree };
    if (v['dry-run']) console.log(JSON.stringify(await planTask(input),null,2));
    else process.exitCode = (await runTask(input)).exitCode;
  } catch (error) { console.error(`agent-run: ${error instanceof Error && error.name === 'Error' && 'code' in error && error.code === 'invalid-config' ? error.message : 'invalid arguments or configuration'}`); process.exitCode = 2; }
}
