import { homedir } from 'node:os';
import { resolve, join } from 'node:path';
import type { LauncherCli } from './types.js';
export type Environment = Readonly<Record<string, string | undefined>>;
export const SCRUB = {
  claude: [
    'CLAUDE_CODE_OAUTH_TOKEN',
    'ANTHROPIC_API_KEY',
    'ANTHROPIC_AUTH_TOKEN',
    'ANTHROPIC_BASE_URL',
    'ANTHROPIC_CUSTOM_HEADERS',
    'ANTHROPIC_MODEL',
    'ANTHROPIC_DEFAULT_OPUS_MODEL',
    'ANTHROPIC_DEFAULT_SONNET_MODEL',
    'ANTHROPIC_DEFAULT_HAIKU_MODEL',
    'CLAUDE_CODE_SUBAGENT_MODEL',
    'CLAUDE_CODE_USE_BEDROCK',
    'CLAUDE_CODE_USE_VERTEX',
    'CLAUDE_CODE_USE_FOUNDRY',
    'CLAUDECODE',
  ],
  codex: [
    'OPENAI_API_KEY',
    'OPENAI_BASE_URL',
    'CODEX_API_KEY',
    'CODEX_THREAD_ID',
    'CLAUDE_CODE_OAUTH_TOKEN',
  ],
  agy: [
    'AGY_ADC_AUTH',
    'GOOGLE_APPLICATION_CREDENTIALS',
    'GOOGLE_GEMINI_BASE_URL',
    'GOOGLE_VERTEX_BASE_URL',
  ],
} as const;
export const snapshot = (env?: Environment): Environment =>
  Object.freeze({ ...(env ?? process.env) });
export const homeFor = (env: Environment): string => env.HOME || homedir();
export const stateDir = (env: Environment): string =>
  resolve(
    env.AGENT_RUN_STATE_DIR ||
      join(
        env.XDG_STATE_HOME || join(homeFor(env), '.local/state'),
        'agent-run',
      ),
  );
export function redact(text: string, env: Environment): string {
  for (const [key, value] of Object.entries(env))
    if (
      /(?:TOKEN|KEY|SECRET|PASSWORD|AUTH|CREDENTIAL|CUSTOM_HEADERS)/i.test(
        key,
      ) &&
      value &&
      value.length >= 8 &&
      !/\s/.test(value)
    )
      text = text.split(value).join('[REDACTED]');
  return text.replace(
    /\b(?:sk-[A-Za-z0-9_-]{8,}|gh[pousr]_[A-Za-z0-9_]{8,}|Bearer\s+[A-Za-z0-9._-]{8,})/gi,
    '[REDACTED]',
  );
}
export function discoveryEnv(base: Environment): NodeJS.ProcessEnv {
  const env = { ...base };
  for (const key of Object.keys(env))
    if (key.startsWith('GIT_')) delete env[key];
  return {
    ...env,
    LC_ALL: 'C',
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: '/dev/null',
    DD_INSTRUMENT_SERVICE_WITH_APM: 'false',
  };
}
export const roundEven = (n: number): number =>
  n % 1 === 0.5 ? 2 * Math.round(n / 2) : Math.round(n);
export interface ChildContext {
  runId: string;
  task: string;
  bot: string;
  timeout: number;
  testTimeout: number;
  shims: string;
  wrap: readonly string[];
  timeoutPath: string | undefined;
}
export function childEnv(
  base: Environment,
  cli: LauncherCli,
  ctx: ChildContext,
): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...base };
  for (const key of SCRUB[cli]) delete env[key];
  for (const key of Object.keys(env))
    if (
      (cli === 'agy' &&
        /^(?:GEMINI_|GOOGLE_API_|GOOGLE_CLOUD_|GOOGLE_GENAI_)/.test(key)) ||
      /^AGENT_RUN_(?:INTERNAL|RESERVATION|SUPERVIS)/.test(key)
    )
      delete env[key];
  Object.assign(env, {
    DD_INSTRUMENT_SERVICE_WITH_APM: 'false',
    AGENT_RUN: '1',
    AGENT_RUN_ID: ctx.runId,
    AGENT_RUN_EXPECTED_SECONDS: String(roundEven(ctx.timeout)),
    AGENT_RUN_TASK: ctx.task,
    AGENT_RUN_CLI: cli,
    AGENT_BOT: ctx.bot,
    AGENT_RUN_TEST_TIMEOUT: String(Math.trunc(ctx.testTimeout)),
    AGENT_RUN_SHIM_WRAP: ctx.wrap.join(' '),
    PATH: `${ctx.shims}:${base.PATH || ''}`,
  });
  delete env.AGENT_RUN_TIMEOUT_PATH;
  if (ctx.timeoutPath) env.AGENT_RUN_TIMEOUT_PATH = ctx.timeoutPath;
  return env;
}
