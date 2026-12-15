import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { AliasSpec, LauncherDefaults, TaskRouting } from './types.js';
export function buildArgv(
  alias: string,
  spec: AliasSpec,
  task: TaskRouting,
  cwd: string,
  out: string,
  defaults: LauncherDefaults,
): { argv: string[]; stdin: boolean } {
  const extra = task.extra?.[alias] ?? [];
  const effort = task.effort;
  if (spec.cli === 'claude')
    return {
      argv: [
        'claude',
        '--model',
        spec.model,
        '-p',
        ...(task.skip_permissions === false
          ? []
          : ['--dangerously-skip-permissions']),
        ...(effort ? ['--effort', effort] : []),
        ...(defaults.claude_stream === false
          ? []
          : ['--output-format', 'stream-json', '--verbose']),
        ...extra,
      ],
      stdin: true,
    };
  if (spec.cli === 'codex')
    return {
      argv: [
        'codex',
        'exec',
        '-m',
        spec.model,
        '--dangerously-bypass-approvals-and-sandbox',
        '-c',
        'forced_login_method="chatgpt"',
        '-C',
        cwd,
        '-o',
        join(out, 'last.md'),
        ...(existsSync(join(cwd, '.git')) ? [] : ['--skip-git-repo-check']),
        ...(effort ? ['-c', `model_reasoning_effort=${effort}`] : []),
        ...extra,
        '-',
      ],
      stdin: true,
    };
  return {
    argv: [
      'agy',
      '--dangerously-skip-permissions',
      '--model',
      spec.model,
      '--add-dir',
      cwd,
      '--add-dir',
      out,
      ...(effort ? ['--effort', effort] : []),
      ...extra,
      '-p',
      `Read ${join(out, 'prompt.md')} and carry out every instruction in it. Never use pkill, killall or pattern-based killing. Kill only PIDs/process groups you started and recorded.`,
    ],
    stdin: false,
  };
}
