import type { RunTaskInput, LauncherOptions, LaunchPlan, RunResult } from './types.js';
import { LauncherConfigError } from './config.js';
export async function planTask(_input: RunTaskInput, _options?: LauncherOptions): Promise<LaunchPlan> { throw new LauncherConfigError('Runner implementation pending'); }
export async function runTask(_input: RunTaskInput, _options?: LauncherOptions): Promise<RunResult> { throw new LauncherConfigError('Runner implementation pending'); }
