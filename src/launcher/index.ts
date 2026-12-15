import type {
  LoadRoutingOptions,
  Routing,
  RunTaskInput,
  LauncherOptions,
  LaunchPlan,
  RunResult,
} from './types.js';
import { loadRouting as load } from './config.js';
import { planTask as plan, runTask as run } from './run.js';
export type * from './types.js';
export { LauncherConfigError } from './types.js';
export function loadRouting(options: LoadRoutingOptions): Promise<Routing> {
  return load(options);
}
export function planTask(
  input: RunTaskInput,
  options?: LauncherOptions,
): Promise<LaunchPlan> {
  return plan(input, options);
}
export function runTask(
  input: RunTaskInput,
  options?: LauncherOptions,
): Promise<RunResult> {
  return run(input, options);
}
