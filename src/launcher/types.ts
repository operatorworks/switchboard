export class LauncherConfigError extends Error {
  readonly code = 'invalid-config';
}
export type LauncherCli = 'claude' | 'codex' | 'agy';
export type ReviewSeat = 'opus' | 'sol' | 'agy';
export type Duration = string | number;
export interface AliasSpec {
  readonly cli: LauncherCli;
  readonly model: string;
}
export interface TaskRouting {
  readonly order?: readonly string[];
  readonly rotate?: readonly string[];
  readonly seats?: Readonly<Partial<Record<ReviewSeat, string>>>;
  readonly extra?: Readonly<Record<string, readonly string[]>>;
  readonly timeout?: Duration;
  readonly stall?: Duration;
  readonly effort?: string;
  readonly skip_permissions?: boolean;
  readonly avoid_writer?: boolean;
  readonly failover?: boolean;
}
export interface LauncherDefaults {
  readonly timeout?: Duration;
  readonly stall?: Duration;
  readonly heartbeat?: Duration;
  readonly reset_guess?: Duration;
  readonly test_timeout?: number;
  readonly claude_stream?: boolean;
  readonly prompt_footer?: string;
}
export type ExecutableName = LauncherCli | 'git' | 'timeout' | 'tmux';
export interface Routing {
  readonly alias: Readonly<Record<string, AliasSpec>>;
  readonly task: Readonly<Record<string, TaskRouting>>;
  readonly defaults: LauncherDefaults;
  readonly limits?: Readonly<Partial<Record<LauncherCli, string>>>;
  readonly shims?: {
    readonly commands?: readonly string[];
    readonly wrap_all?: readonly string[];
  };
  readonly privacy?: { readonly allow?: readonly string[] };
  readonly executables?: Readonly<Partial<Record<ExecutableName, string>>>;
}
export type PromptInput =
  | { readonly kind: 'file'; readonly path: string }
  | { readonly kind: 'inline'; readonly text: string };
export interface RunTaskInput {
  readonly task: string;
  readonly repo: string;
  readonly prompt: PromptInput;
  readonly routingPath?: string;
  readonly out?: string;
  readonly bot?: string;
  readonly seat?: ReviewSeat;
  readonly model?: string;
  readonly cli?: LauncherCli;
  readonly writer?: string;
  readonly timeout?: Duration;
  readonly stall?: Duration;
  readonly wait?: boolean;
  readonly maxWait?: Duration;
  readonly worktree?: boolean;
  readonly runId?: string;
}
export interface LauncherEvent {
  readonly kind:
    | 'starting'
    | 'waiting'
    | 'attempt-start'
    | 'attempt-end'
    | 'limit'
    | 'finished';
  readonly runId: string;
  readonly cli?: LauncherCli;
  readonly attempt?: number;
}
export interface LauncherOptions {
  readonly environment?: Readonly<Record<string, string | undefined>>;
  readonly signal?: AbortSignal;
  readonly onEvent?: (event: LauncherEvent) => void | Promise<void>;
}
export interface LoadRoutingOptions {
  readonly signal?: AbortSignal;
  readonly repo: string;
  readonly routingPath?: string;
  readonly environment?: Readonly<Record<string, string | undefined>>;
}
export interface LaunchPlan {
  readonly task: string;
  readonly repo: string;
  readonly timeout_s: number;
  readonly stall_s: number;
  readonly failover: boolean;
  readonly candidates: readonly {
    readonly alias: string;
    readonly cli: LauncherCli;
    readonly model: string;
    readonly argv: readonly string[];
    readonly cooldown_until: string | null;
  }[];
}
export interface ArtifactRef {
  readonly path: string;
  readonly present: boolean;
  readonly writeStatus: 'written' | 'absent' | 'failed';
}
export type RunReason =
  | 'timeout'
  | 'stall'
  | 'missing'
  | 'cli-error'
  | 'privacy'
  | 'cooldown'
  | 'cancelled'
  | 'config'
  | 'io'
  | 'internal'
  | 'cleanup-unconfirmed';
export interface RunResultBase {
  readonly runId?: string;
  readonly out?: string;
  readonly cli?: LauncherCli;
  readonly model?: string;
  readonly reason?: RunReason;
  readonly cliExit?: number;
  readonly resetAt?: string;
  readonly evidenceWritten: boolean;
  readonly artifacts: Readonly<Record<string, ArtifactRef>>;
}

export type RunResult = RunResultBase &
  (
    | { readonly marker: 'DONE'; readonly exitCode: 0 }
    | { readonly marker: 'BLOCKED'; readonly exitCode: 75 | 78 }
    | { readonly marker: 'STOP'; readonly exitCode: number }
  );
