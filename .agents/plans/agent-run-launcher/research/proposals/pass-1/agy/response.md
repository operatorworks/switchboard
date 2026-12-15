# Implementation Proposal: TypeScript `agent-run` Launcher in `@operatorworks/switchboard`

> **Planning only.** No source files, tests, workflows, tags, or PRs were created or modified. All proposed symbols, files, and edits below are grounded in direct reads of `operatorworks/switchboard`, `../spec/`, and the `operatorworks/beans` release baseline. All paths are portable (repo-relative or runtime `os.homedir()` / XDG / env variables); no hostnames, IPs, usernames, or absolute home paths are embedded.

---

## 1. Evidence & Context Grounding

### Verified Repository Baselines
- **Target repo:** `operatorworks/switchboard` at `origin/main` `f64caeb3bad065e25ce322b64818c8499a8a93bd` (`f64caeb`), clean worktree on branch `plan/agent-run-launcher`.
- **Toolchain & host:** `.node-version` = `24.22.3`; `package.json:74-77` pins `engines.node: ">=24.22.3 <25"` and `packageManager: "npm@11.19.1"`; `tsconfig.json:1-26` uses strict `NodeNext` + `ES2022` + `noUncheckedIndexedAccess` + `exactOptionalPropertyTypes` + `verbatimModuleSyntax` + `skipLibCheck: false` + `declaration: true`, compiling `src/**/*.ts` into `dist/`. `.oxlintrc.json:1-23` enforces `correctness: error`, `typescript/no-explicit-any: error`, and bans `@ts-expect-error`/`@ts-ignore`/`@ts-nocheck`. Authorized build host is `aarch64` (`node v24.22.3`, `npm 11.19.1`; enforce `jobs <= 4`, no `sudo`).
- **Existing tests & package gate:** `package.json:83` runs `node --import ./tests/support/native-sdk-tripwire.mjs --test "tests/**/*.test.mjs"`. `package.json:84` `verify` runs `lint && check && test && build && verify:package && test:codex-guarded && verify:agui && verify:compiler`. `scripts/verify-package.mjs:34-45,61-74,135-173,222-235` asserts exact `dist/` extensions (`/\.(?:js|d\.ts)$/`), exact packed file list, exact `exports`, `private: true`, zero runtime `dependencies`, root-import isolation, and TypeScript consumer type-checking. `src/index.ts:1-126` stays completely untouched.
- **Release research baseline:** `operatorworks/beans` at `c9bc865aca18f077205077b2c35120025403b43e` (`docs/release.md`, `.github/workflows/release.yml`, `distribution/install.sh`, `distribution/manifest.py`).
- **Spec inventory read in full (`../spec/`):** `scripts/agent-run` (1,118 lines), `tests/test_agent_run.py` (1,147 lines; 12 test classes, 84 `test_*` methods verified by AST), `config/spark-agents/routing.toml` (126 lines), `config/shims/agy` (29 lines), `config/codex/sol.config.toml` & `astra.config.toml`, `scripts/install-agent-run.sh` (94 lines), `README-dotfiles.md`, `design.md`, `audit.md`, `pr-body.md`.
- **Application context (fixed):** `has_active_users=false`, `backward_compatibility_required=false`, `feature_flags=not-appropriate`.
- **Out of scope (untouched):** branches `#85/frontend-restore` and `feat/live-voice`, `src/index.ts`, native SDK adapters, AG-UI, observability, and frontend-restore fixtures.

### Spec Precedence: Python Implementation Wins Over `design.md` Prose
Direct comparison of `../spec/scripts/agent-run` + `../spec/pr-body.md:118-122` against `../spec/design.md` establishes the authoritative contract:
1. **`--tmux` is opt-in**, not default; session names use `agentrun-<repo>-<task>-<run_id>` (dots replaced with `-`), never `<botprefix>-...`.
2. **Mid-run exhaustion exits `75` (`BLOCKED`)** with `reset_at=`; `--wait` / `--max-wait` applies only before the first attempt starts.
3. **`rotate` is a list of alias names** (`rotate = ["sol", "neon"]`), not a boolean; overrides that change `order` without updating `rotate` fail validation (`rotate` must be a subset of `order`).
4. **No `--tier` flag, no `nice -n 5`, no Datadog forwarding** (Datadog APM injection is explicitly disabled via `DD_INSTRUMENT_SERVICE_WITH_APM=false`).
5. **Tightened `[limits]` regexes** searched only on the last `1 MiB` of `run.err` plus per-CLI stdout tails (`claude: 16384`, `codex: 2048`, `agy: 4096`), never matching bare `"429"` or `"rate limit"`.
6. **Explicit user strengthening over Python:** `CLAUDE_CODE_OAUTH_TOKEN` is unset for **both `claude` and `codex`** (in Python `../spec/scripts/agent-run:57-61`, it was only in `SCRUB["claude"]`). All other scrubbing matches Python verbatim.

---

## 2. CLI Flags, Exit Codes & Proposed Public API Types

### 2.1 CLI Contract (`agent-run` bin)
```text
agent-run <task> --repo <path> (--prompt-file <file> | --brief <file> | --prompt <text>) [options]
agent-run --version | -V
agent-run --help | -h
```

| Flag | Type / Default | Behavior |
| --- | --- | --- |
| `<task>` | positional string (required) | Task name in `routing.toml` (`research`, `cross-review`, `design`, `implement`, `fix`, `review`, `test-gen`, `bulk-audit`, `write`, or custom override task) |
| `--repo <path>` | string (required) | Target repository directory (resolved via `path.resolve()`) |
| `--prompt-file <file>`, `--brief <file>` | string | Read prompt from file (`--brief` is an alias for `--prompt-file`) |
| `--prompt <text>` | string | Inline prompt text (overridden if `--prompt-file` is also passed, matching Python `scripts/agent-run:861-866`) |
| `--out <dir>` | string (default `<state>/runs/<run_id>`) | Output directory for `prompt.md`, `STATUS.md`, `run.log`, `run.err`, `run.<n>.<alias>.*`, `last.md`, `.end`, `shims/`, optional `worktree/` |
| `--bot <name>` | string (default `$AGENT_BOT` or `"unknown"`) | Bot label written to `STATUS.md`, `runs.jsonl`, `limits.jsonl`, and child `AGENT_BOT` |
| `--seat <seat>` | `"opus" \| "sol" \| "agy"` | Required for `seats`-based tasks (`review`); fixed family + model, no failover |
| `--model <alias>` | string | Pin one alias from `[alias.*]`; disables failover; rejected on `seats` tasks |
| `--cli <cli>` | `"claude" \| "codex" \| "agy"` | Filter candidates to one CLI family; rejecting all candidates is exit `2` |
| `--writer <alias>` | string | For `avoid_writer = true` tasks (`cross-review`), excludes candidates sharing the writer's CLI |
| `--timeout <duration>` | string/number (e.g. `45m`) | Whole-run wall-clock budget, failovers included (must be `> 0`) |
| `--stall <duration>` | string/number (e.g. `20m`) | Kill and fail over if no log growth, `/proc` group CPU ticks, or `git` digest change (must be `> 0`) |
| `--routing <path>` | string | Override routing TOML path (default `$AGENT_RUN_ROUTING` -> `<runtime-home>/.config/spark-agents/routing.toml` -> packaged `config/spark-agents/routing.toml` -> embedded fallback) |
| `--run-id <id>` | string (hidden) | Internal handoff flag passed by `--tmux` so inner process uses identical `run_id` |
| `--tmux` | boolean (`false`) | Launch detached tmux session `agentrun-<repo>-<task>-<run_id>`, print JSON, exit `0` |
| `--worktree` | boolean (`false`) | Create detached `git worktree` at `<out>/worktree` and run child there |
| `--wait` / `--no-wait` | boolean (`wait: true`) | Wait for earliest cooldown reset when all candidates are cooling down vs exit `75`; last flag wins |
| `--max-wait <duration>` | string (`"6h"`) | Maximum wait budget for pre-run cooldown wait (parsed with `parseDuration`, `>= 0`) |
| `--dry-run` | boolean (`false`) | Resolve plan without mutating state/rotation/files, print pretty JSON, exit `0` |
| `--version` / `-V` | boolean | Print `agent-run v<version>` and exit `0` |
| `--help` / `-h` | boolean | Print usage text and exit `0` |

**Exit codes (exact parity with `../spec/scripts/agent-run:33,45,169-171,991-994`):**
- `0` (`EXIT_DONE`): candidate succeeded (`DONE`).
- `1` (`EXIT_STOP`): non-limit CLI failure whose code collides with `RESERVED_EXITS = [2, 75, 78, 124, 143]` (original code recorded as `cli_exit=<n>` in `.end`), all candidates exhausted by `stall`/`missing`, or unrecoverable internal error (`STOP`).
- `2` (`EXIT_USAGE`): CLI usage error, invalid TOML, unknown/misspelled config key, invalid family/seat/regex/duration/shim name, `--cli`/`--writer` emptying candidate list, or `tmux`/`worktree` setup failure (`STOP`; writes `.end` whenever `--out` was provided and `--dry-run` is false).
- `75` (`EXIT_BLOCKED`): every candidate CLI is in cooldown (`--no-wait` or exceeds `--max-wait`), pinned/seat run hits a limit, or mid-run failover exhausts all candidates with at least one active cooldown (`BLOCKED` with `reset_at=<ISO>`).
- `78` (`EXIT_PRIVACY`): `[privacy] allow` leaves zero eligible candidates (`BLOCKED` with `reason=privacy: ...`).
- `124` (`EXIT_TIMEOUT`): whole-run wall-clock budget exhausted (`STOP` with `reason=timeout` or `reason=run timeout budget used`).
- `143` (`EXIT_SIGNAL`): `agent-run` received `SIGTERM`, `SIGHUP`, or `SIGINT` (`STOP` with `reason=agent-run terminated`).
- `128 + N`: child CLI died from signal `N` (e.g. `SIGKILL` -> `137`), unless `128 + N` is in `RESERVED_EXITS` (`143` -> mapped to `1` with `cli_exit=143`). Other non-reserved non-zero CLI exit codes pass through unchanged.

### 2.2 Public TypeScript API (`@operatorworks/switchboard/launcher`)
Exported from `src/launcher/index.ts` (zero native SDK, adapter, AG-UI, or OTel types in public declarations):

```ts
export type LauncherCli = 'claude' | 'codex' | 'agy';
export type ReviewSeat = 'opus' | 'sol' | 'agy';
export type AttemptOutcomeKind = 'ok' | 'limit' | 'stall' | 'timeout' | 'error' | 'missing';
export type EndMarker = 'DONE' | 'BLOCKED' | 'STOP';

export const EXIT_CODES = {
  DONE: 0,
  STOP: 1,
  USAGE: 2,
  BLOCKED: 75,
  PRIVACY: 78,
  TIMEOUT: 124,
  SIGNAL: 143,
} as const;
export type ExitCode = (typeof EXIT_CODES)[keyof typeof EXIT_CODES] | number;

export interface AliasSpec {
  readonly cli: LauncherCli;
  readonly model: string;
}

export interface TaskConfig {
  readonly order?: readonly string[];
  readonly rotate?: readonly string[];
  readonly seats?: Readonly<Record<string, string>>;
  readonly extra?: Readonly<Record<string, readonly string[]>>;
  readonly timeout?: string | number;
  readonly stall?: string | number;
  readonly effort?: string;
  readonly skip_permissions?: boolean;
  readonly avoid_writer?: boolean;
  readonly failover?: boolean;
}

export interface DefaultsConfig {
  readonly timeout?: string | number;
  readonly stall?: string | number;
  readonly heartbeat?: string | number;
  readonly reset_guess?: string | number;
  readonly test_timeout?: number;
  readonly claude_stream?: boolean;
  readonly prompt_footer?: string;
}

export interface ShimsConfig {
  readonly commands?: readonly string[];
  readonly wrap_all?: readonly string[];
}

export interface PrivacyConfig {
  readonly allow?: readonly string[];
}

export interface RoutingConfig {
  readonly alias: Readonly<Record<string, AliasSpec>>;
  readonly task: Readonly<Record<string, TaskConfig>>;
  readonly defaults: DefaultsConfig;
  readonly limits: Readonly<Partial<Record<LauncherCli, string>>>;
  readonly shims: ShimsConfig;
  readonly privacy: PrivacyConfig;
}

export interface LauncherCliArgs {
  readonly task: string;
  readonly repo: string;
  readonly promptFile?: string;
  readonly prompt?: string;
  readonly out?: string;
  readonly bot?: string;
  readonly seat?: string;
  readonly model?: string;
  readonly cli?: LauncherCli;
  readonly writer?: string;
  readonly timeout?: string;
  readonly stall?: string;
  readonly routing?: string;
  readonly runId?: string;
  readonly tmux?: boolean;
  readonly worktree?: boolean;
  readonly wait: boolean;
  readonly maxWait: string;
  readonly dryRun?: boolean;
}

export interface PlannedCandidate {
  readonly alias: string;
  readonly cli: LauncherCli;
  readonly model: string;
  readonly argv: readonly string[];
  readonly cooldown_until: string | null;
}

export interface DryRunPlan {
  readonly task: string;
  readonly repo: string;
  readonly timeout_s: number;
  readonly stall_s: number;
  readonly failover: boolean;
  readonly candidates: readonly PlannedCandidate[];
}

export interface TmuxLaunchInfo {
  readonly tmux_session: string;
  readonly run_id: string;
  readonly out: string;
}

export interface RunLogRecord {
  readonly ts: string;
  readonly bot: string;
  readonly task: string;
  readonly cli: LauncherCli;
  readonly alias: string;
  readonly model: string;
  readonly repo: string;
  readonly run_id: string;
  readonly attempt: number;
  readonly exit_code: number;
  readonly duration_s: number;
  readonly result: AttemptOutcomeKind;
}

export interface LimitLogRecord {
  readonly ts: string;
  readonly bot: string;
  readonly task: string;
  readonly cli: LauncherCli;
  readonly model: string;
  readonly repo: string;
  readonly run_id: string;
  readonly exit_code: number;
  readonly reset_at: string;
  readonly reset_guess: boolean;
  readonly matched_text: string;
}

export type LauncherEvent =
  | { readonly kind: 'starting'; readonly runId: string; readonly task: string; readonly out: string }
  | { readonly kind: 'waiting-for-reset'; readonly runId: string; readonly resetAt: string }
  | { readonly kind: 'attempt-start'; readonly runId: string; readonly attempt: number; readonly alias: string; readonly cli: LauncherCli; readonly model: string }
  | { readonly kind: 'attempt-end'; readonly record: RunLogRecord }
  | { readonly kind: 'limit-hit'; readonly record: LimitLogRecord }
  | { readonly kind: 'finished'; readonly runId: string; readonly exitCode: number; readonly marker: EndMarker; readonly cli: LauncherCli | null; readonly model: string | null };

export interface RunLauncherOptions {
  readonly args: LauncherCliArgs;
  readonly env?: Readonly<Record<string, string | undefined>>;
  readonly now?: () => Date;
  readonly signal?: AbortSignal;
  readonly onEvent?: (event: LauncherEvent) => void;
  readonly stdout?: (chunk: string) => void;
  readonly stderr?: (chunk: string) => void;
}

export interface RunLauncherResult {
  readonly exitCode: number;
  readonly runId: string;
  readonly out: string;
  readonly marker?: EndMarker;
  readonly plan?: DryRunPlan;
  readonly tmux?: TmuxLaunchInfo;
}

export class ConfigError extends Error {
  override readonly name = 'ConfigError';
}

// Primary entrypoints and deterministic helpers exported for library & unit testing:
export declare function parseLauncherArgv(argv: readonly string[]):
  | { readonly kind: 'help'; readonly text: string }
  | { readonly kind: 'version'; readonly text: string }
  | { readonly kind: 'run'; readonly args: LauncherCliArgs };
export declare function runLauncher(options: RunLauncherOptions): Promise<RunLauncherResult>;
export declare function runCli(argv?: readonly string[]): Promise<number>;
export declare function parseToml(source: string, filePath?: string): Record<string, unknown>;
export declare function loadConfig(repo: string, routing?: string, env?: Readonly<Record<string, string | undefined>>): RoutingConfig;
export declare function mergeConfig(base: Record<string, unknown>, over: Record<string, unknown>): Record<string, unknown>;
export declare function validateConfig(cfg: Record<string, unknown>): RoutingConfig;
export declare function parseDuration(value: unknown): number;
export declare function parseReset(text: string, now: Date, localTimeZone?: string): Date | null;
export declare function parseAgyUsage(text: string): Date | null;
export declare function buildArgv(alias: string, spec: AliasSpec, taskCfg: TaskConfig, ctx: { readonly cwd: string; readonly out: string }, defaults?: DefaultsConfig): { readonly argv: readonly string[]; readonly promptOnStdin: boolean };
export declare function buildChildEnv(base: Readonly<Record<string, string | undefined>>, cli: LauncherCli, ctx: { readonly runId: string; readonly timeout: number; readonly task: string; readonly bot: string; readonly testTimeout: number; readonly shims: string; readonly shimWrap: readonly string[] }): Record<string, string>;
export declare function makeShims(directory: string, commands: readonly string[]): void;
export declare function computeGitDigest(cwd: string, skip?: string): string | null;
export declare function normalizeExitCode(code: number | null, signal: NodeJS.Signals | null): number;
export declare function setCooldown(stateDir: string, cli: LauncherCli, until: Date, info: Readonly<Record<string, unknown>>, now?: Date): Date;
export declare function readCooldown(stateDir: string, cli: LauncherCli): Date | null;
export declare function cooldownUntil(stateDir: string, cli: LauncherCli, now: Date): Date | null;
export declare function nextCounter(stateDir: string, task: string, advance?: boolean): number;
```

---

## 3. Architecture, Module Ownership, Reuse Decision & Shared File Edits

### 3.1 New Subtree Ownership (`src/launcher/`)
All implementation lives in one isolated subtree with **only `node:*` imports** (zero imports from `src/core/`, `src/adapters/`, `adapters/`, `src/agui/`, `src/observability/`, `src/baseline/`, or any external npm package):

| File | Responsibility |
| --- | --- |
| `src/launcher/types.ts` | Public TypeScript types, `EXIT_CODES`, `RESERVED_EXITS`, `ConfigError`, family/seat constants |
| `src/launcher/toml.ts` | Self-contained, strict TOML 1.0 parser (zero runtime deps; duplicate-key/table rejection; line/col errors naming the file) |
| `src/launcher/defaults.ts` | Embedded canonical default `routing.toml`, `DEFAULT_FOOTER`, `DEFAULT_SHIMS`, `SHIM_SCRIPT`, `LAUNCHER_VERSION` (build-time constant with package fallback) |
| `src/launcher/config.ts` | `defaultRoutingPath`, `loadToml`, `checkLayer`, `mergeConfig`, `validateConfig`, `repoRoot`, `loadConfig` (with subdirectory privacy narrowing), `resolveCandidates`, `parseDuration` |
| `src/launcher/state.ts` | `stateDir`, `atomicWrite`, portable cross-process file lock (`withFileLock`), `appendJsonl` (sorted keys), `nextCounter`, `readCooldown`, `cooldownUntil`, `setCooldown` |
| `src/launcher/limits.ts` | `parseReset` (ISO, month-day + IANA `Intl.DateTimeFormat`, relative duration, clock-only), `parseAgyUsage`, `detectLimit`, `resetFor` |
| `src/launcher/command.ts` | `buildArgv` (exact per-CLI flags & order), `buildChildEnv` (per-CLI scrubbing + `CLAUDE_CODE_OAUTH_TOKEN` on both `claude` and `codex` + `AGENT_RUN*` + `DD_INSTRUMENT_SERVICE_WITH_APM=false`), `validShimName`, `makeShims` |
| `src/launcher/watchdog.ts` | `computeGitDigest`, `groupCpuTicks` (`/proc`), `groupAlive`, `killGroup` (SIGTERM -> grace -> SIGKILL on recorded owned PGID only), `reap`, `tailText`, `extractClaudeResult`, `runAttempt` |
| `src/launcher/runner.ts` | `prepare`, `writeStatus`, `finish`, `execute` (stale artifact cleanup, signal latch, pre-run cooldown wait, rotation advance, failover loop, `.end` guarantees), `launchTmux` |
| `src/launcher/argv.ts` | Strict CLI parser (`--help`, `--version`, `--brief`/`--prompt-file`, `--wait`/`--no-wait`, `--out` recovery on usage error) |
| `src/launcher/cli.ts` | `#!/usr/bin/env node` bin entrypoint (`runCli`), Node `>=24.22.3` runtime guard, exit code propagation |
| `src/launcher/index.ts` | Public `./launcher` barrel re-exporting API & types |

**New repo-level assets & distribution files:**
- `config/spark-agents/routing.toml` — verbatim port of `../spec/config/spark-agents/routing.toml`
- `config/codex/sol.config.toml`, `config/codex/astra.config.toml` — verbatim port of `../spec/config/codex/*.config.toml`
- `config/shims/agy` — verbatim port of `../spec/config/shims/agy` (mode `0755`)
- `scripts/install-agent-run.sh` — ported from `../spec/scripts/install-agent-run.sh`, linking `$root/dist/launcher/cli.js` (or bundled executable; see Section 4.10) to `<runtime-home>/.local/bin/agent-run`, plus routing, agy shim, and codex profiles
- `scripts/build-launcher-bundle.mjs` — deterministic pinned `esbuild` bundler producing standalone `dist-release/agent-run`
- `scripts/launcher-live.mjs` — opt-in gated live CLI check (excluded from `npm test` and CI)
- `distribution/manifest.mjs` — schema-1 fixed-format SHA-256 manifest writer (Node 24, zero deps)
- `distribution/install.sh` — POSIX `/bin/sh` release installer modeled on `beans/distribution/install.sh`
- `.github/workflows/release.yml` — `validate -> ci -> build -> package -> publish -> smoke -> promote`
- `docs/launcher.md` and `docs/release.md` — full user/operator and release documentation
- `tests/launcher/*.test.mjs` + `tests/launcher/support/sandbox.mjs` — 84 one-to-one ported tests + TS/bundle/installer additions

### 3.2 Reuse Decision: Bounded Event Streams & Safe Diagnostics
- **`src/core/diagnostics.ts` — DO NOT REUSE.** Inspected at `src/core/diagnostics.ts:4-27`: `DiagnosticCode` is closed to adapter/auth error codes with fixed prose (`"The adapter is busy."`), and `normalizeError` collapses everything else to `"native-failure"`. Reusing it would violate `agent-run`'s strict requirement to report offending file paths, misspelled keys, invalid regexes, and `cli_exit=` values (verified by `PassTwo` tests), or force polluting `src/core/diagnostics.ts` with launcher-specific codes.
- **`src/core/events.ts` — DO NOT REUSE.** Inspected at `src/core/events.ts:1-165`: `createEventStream<T>` provides multi-observer async pub/sub and imports `Outcome` from `src/core/contracts.ts`. The launcher is a single-owner CLI/runner whose primary outputs are files (`run.log`, `STATUS.md`, `.end`, JSONL); importing `src/core/events.ts` would couple `src/launcher/` declarations to `src/core/` without real benefit. Instead, `RunLauncherOptions.onEvent` uses a lightweight launcher-local callback (catching listener errors so callbacks never break execution), keeping `src/launcher/` 100% self-contained on `node:*` builtins only.

### 3.3 Minimal Shared File Edits (Exact Base Line Numbers at `f64caeb`)
No other existing files are modified. `src/index.ts` (lines `1-126`) is untouched.

| Existing File | Base Lines (`f64caeb`) | Exact Minimal Edit |
| --- | --- | --- |
| `package.json` | `9`, `55-59`, `66-73`, `78-106`, `107-126` | Add `"bin": { "agent-run": "./dist/launcher/cli.js" }` after line `9`; add `"./launcher": { "types": "./dist/launcher/index.d.ts", "import": "./dist/launcher/index.js" }` inside `exports` after line `58`; add launcher shipped config/shim/installer files to `files` (`66-73`); add `test:launcher`, `build:launcher-bundle`, `test:launcher-live` scripts (`78-106`) and ensure `build` marks `dist/launcher/cli.js` executable (`0o755`); add exact-pinned `esbuild` to `devDependencies` (`107-126`). Keep `"private": true` (`4`) and zero `dependencies`. |
| `scripts/verify-package.mjs` | `35-45`, `61-74`, `138-173`, `222-235` | Add launcher shipped config/shim/installer files to expected `files` (`35-45`); add `'./launcher'` to `installedManifest.exports` (`61-74`) and assert `installedManifest.bin` equals `{ 'agent-run': './dist/launcher/cli.js' }`; add `launcherPrefix` assertion in `runtime.mjs` (`138-156`) proving root import never loads `dist/launcher/`, plus import `@operatorworks/switchboard/launcher` with zero peers installed; assert `!coreTypes.includes('/launcher/')` (`222-231`); add `checkConsumer('launcher', ...)` verifying zero native SDK / AG-UI / OTel / adapter references in `dist/launcher/*.d.ts`. |
| `docs/architecture/boundaries.md` | `3-8`, `35-39`, `68-80`, end (`499`) | Update intro (`3-8`) and `## Host ownership` (`35-39`) to explicitly carve out the standalone opt-in `./launcher` subpath + `agent-run` bin while preserving no-launcher ownership for core and adapters; add `src/launcher/` row to Source Ownership table (`68-80`); append `## Subscription CLI launcher` section documenting isolation, CLI family rules, scrubbing, and owned-PID-only signaling. |
| `docs/architecture/host-adapter-contract.md` | `3-5`, `85`, `116-123` | Preserve `"contains no launcher"` for `HostAdapter` (`3`, `5`, `85`) and add an explicit cross-reference sentence noting that `./launcher` (`src/launcher/`) is an independent, opt-in CLI-subscription launcher outside `HostAdapter` and never imported by host adapters; note `./launcher` as outside `./host/*` in `116-123`. |
| `README.md` | `45-57`, `119-128`, `149-158` | Add `@operatorworks/switchboard/launcher` (`agent-run` bin, optional peer: none) row to `What's in the box` (`45-57`); document stub-verified vs live-CLI-unverified status in `Honest status` (`119-128`); link `docs/launcher.md` and `docs/release.md` in `Where to read more` (`149-158`). |
| `docs/reference.md` | `5-12`, end (`313`) | Mention optional `./launcher` entry and `agent-run` bin in intro (`5-12`); append concise `## Subscription CLI launcher` section linking `docs/launcher.md` and documenting `npm run test:launcher-live` gates. |
| `.github/workflows/ci.yml` | `3-8` | Add `workflow_call:` under `on:` (after `workflow_dispatch:` at line `7`) so `.github/workflows/release.yml` can invoke `uses: ./.github/workflows/ci.yml` with existing Node `24.22.3` / npm `11.19.1` pins intact. |

---

## 4. Detailed Behavioral Design & State Ownership

### 4.1 Strict Routing, Family Rules, Nested Overrides & Privacy Narrowing
- **Zero-dependency TOML 1.0 parser (`src/launcher/toml.ts`):** Parses tables `[a.b]`, dotted/bare/quoted keys, inline tables `{ opus = "opus", ... }`, arrays (multiline + trailing commas), basic/literal/multiline strings (`"""`, `'''`, escapes), integers/floats/booleans, and comments. Rejects duplicate keys, redefining tables, and syntax errors with `ConfigError("${path}: invalid TOML: ...")` — never uncaught stack traces.
- **Per-layer strict key & shape validation (`checkLayer`):** Rejects any unknown key at top-level, `[alias.<name>]`, `[task.<name>]`, `[defaults]`, `[shims]`, `[privacy]`, and `[limits]` (keys must be in `('claude', 'codex', 'agy')`), naming the exact file path so typos like `[privacy] alow = ["none"]` or `[task.fix] timout = "5m"` always fail fast with exit `2`.
- **Hard CLI family & model validation (`validateConfig`):**
  - `claude`: `/^(?:claude-)?(?:fable|opus|sonnet)(?:-[a-z0-9.-]+)?(?:\[[0-9a-z]+\])?$/`
  - `codex`: `/^gpt-[0-9.]+-(?:sol|astra)(?:-[a-z0-9-]+)?$/`
  - `agy`: `/^gemini-4-neon(?:-[a-z0-9]+)*$/`
  - **`grok` and `opencode` are unconditionally rejected** in both base config and repo overrides (`alias.<x>.cli` and `[limits]`), regardless of Switchboard's existing `./host/opencode` adapter.
  - Review seats enforce BOTH family (`SEAT_CLI`: `opus -> claude`, `sol -> codex`, `agy -> agy`) AND model (`SEAT_MODEL`: `opus -> /opus/`, `sol -> /-sol(?:-|$)/`, `agy -> /neon/`), preventing same-CLI wrong-model substitutions like `sol = "astra"`.
  - `order`/`rotate` must be string arrays of known aliases; `rotate` must be a subset of `order` (failing with the `set rotate = [] in your override to turn rotation off` hint); `extra.<alias>` must be a string array; `timeout`/`stall`/`heartbeat`/`reset_guess` must parse to `> 0` (rejecting booleans/NaN/Infinity); `test_timeout` must be finite number `>= 1` (rejecting `0`, `0.5`, booleans); every `[limits]` value must compile with `new RegExp(rx, 'i')`; every `[shims]` command in `commands`/`wrap_all` must match `/^[A-Za-z0-9][A-Za-z0-9._+-]*$/` and `!== 'agent-run-shim'`.
- **Layered merge & privacy narrowing (`loadConfig`):**
  1. Resolve base routing file: `--routing` -> `$AGENT_RUN_ROUTING` -> `<runtime-home>/.config/spark-agents/routing.toml` -> `<packageRoot>/config/spark-agents/routing.toml` -> embedded fallback (only when no explicit path was given and no default file exists, e.g. standalone release binary).
  2. Discover `root = repoRoot(repo)` (`git -C <repo> rev-parse --show-toplevel`, 20s timeout, fallback `repo`).
  3. Apply `<root>/.agents/routing.toml` then `<repo>/.agents/routing.toml` (deduplicated by resolved path). `mergeConfig` merges `alias` per alias, `task` per field with nested `seats` and `extra` merged per key, and `defaults`/`limits`/`shims`/`privacy` per key.
  4. **Narrow-only privacy:** If multiple override layers define `[privacy] allow`, intersect them preserving order from the root override; if any layer includes `"none"` or intersection is empty, force `allow = ["none"]`. A subdirectory override can narrow, never widen, the repo root's privacy policy.

### 4.2 Rotation, Failover, `--writer`, `--seat`, `--cli`, `--model`
- **No caps:** Nothing ever tracks token/request budgets or pre-emptively throttles. Balancing is strictly round-robin rotation plus reactive cooldowns after observed limit hits.
- **Candidate resolution (`resolveCandidates`):**
  1. `--model` on a `seats` task -> `ConfigError`.
  2. `--model <alias>` -> `[alias]`, `failover = false`.
  3. `seats` task -> require `--seat` in `task.seats`, `[seats[seat]]`, `failover = false`.
  4. Standard task -> `order = [...task.order]`; if `task.rotate` is non-empty, rotate `pool` by `counter % rotate.length` and prepend before non-rotated fallbacks (so `implement`/`fix` alternate `sol` and `neon` with `astra` as fallback; `write` alternates `neon` and `fable` with `astra` as fallback); `failover = task.failover ?? true`.
  5. `--writer <alias>` when `task.avoid_writer` -> validate alias exists, remove candidates with `aliases[a].cli === aliases[writer].cli`.
  6. `--cli <cli>` -> keep only candidates matching `cli`.
  7. If `order` is empty here -> `ConfigError` (exit `2`, NOT exit `78`).
  8. Apply `[privacy] allow`: `"none"` -> `[]`; otherwise keep aliases where `a in allow || aliases[a].cli in allow`. Empty list here exits `78` (`BLOCKED`) in `execute()`.
- **Rotation counter timing:** `prepare()` checks candidates with `counter = 0`. `--dry-run` reads `nextCounter(state, task, false)`. `execute()` advances `nextCounter(state, task, true)` **only after** validation, privacy check, and pre-run cooldown waiting succeed, and only when `usesRotation` (`Boolean(task.rotate?.length) && !args.model && !task.seats`). Rejected, pinned, seat, privacy-blocked, cooldown-blocked, and dry-run calls never consume a rotation slot.

### 4.3 Cross-Process State & Portable File Locking (`src/launcher/state.ts`)
State root: `$AGENT_RUN_STATE_DIR` (if non-empty) -> `${XDG_STATE_HOME || path.join(os.homedir(), '.local', 'state')}/agent-run` (resolved).
- Because Node.js lacks native `fcntl.flock(2)` and `flock(1)` is unavailable on macOS, `withFileLock(lockPath, fn)` uses POSIX-atomic `fs.openSync(lockPath, 'wx')` writing `{ pid, ts }`:
  - On `EEXIST`, retries with bounded jittered sleep (`5–25 ms`) up to lock timeout (15s).
  - Stale-lock recovery: if recorded `pid` is dead (`process.kill(pid, 0)` throws `ESRCH`) or lock file age exceeds 30s, atomically reclaims and retries.
  - Always unlinks in `finally` (verifying ownership).
- **`atomicWrite(path, text)`:** writes to `.${basename}.${process.pid}.${randomBytes(4).toString('hex')}.tmp` and `fs.renameSync` into place.
- **State files:**
  - `rotation.json` (locked via `rotation.lock`): `{ "<task>": <count> }`.
  - `cooldown/<cli>.json` (locked via `cooldown/<cli>.lock`): `{ "model", "reset_at", "run_id", "set_at" }` (sorted keys). `setCooldown` **never shortens** an active cooldown (`current > until` keeps `current`).
  - `runs.jsonl` & `limits.jsonl` (locked via `<file>.lock`): append one canonical `JSON.stringify` line with sorted keys matching Python `json.dumps(..., sort_keys=True)`.

### 4.4 Limit Detection, Reset Timezone Parsing, `agy usage` & Cooldown Waiting
- **Limit search:** Only runs after non-zero exit (`kind !== 'timeout' && kind !== 'stall'`). Reads last `1 MiB` (`1 << 20`) of `run.err` + `"\n"` + last `STDOUT_TAIL[cli]` (`claude: 16384`, `codex: 2048`, `agy: 4096`) of `run.log`. Matches `new RegExp(cfg.limits[cli], 'i')`. Extracts snippet `[Math.max(0, start - 80), end + 160].trim()` (`matched_text` truncated to 400 chars in `limits.jsonl`).
- **`parseReset(text, now, localTimeZone?)`:** Exact 4-stage parser matching `../spec/scripts/agent-run:416-457`:
  1. **ISO timestamps:** scan all matches of `/\d{4}-\d\d-\d\d[T ]\d\d:\d\d(?::\d\d)?(?:\.\d+)?(?:Z|[+-]\d\d:?\d\d)?/g`; bare naive timestamps default to UTC; validate calendar day (no silent JS Date rollover); return first match strictly `> now` (ignoring past leading log timestamps).
  2. **Month-day + clock + optional `(TZ)`:** e.g. `"resets Nov 16, 4pm (UTC)"`, `"resets Dec 20, 7pm (America/New_York)"`, `"try again at Nov 22nd, 2026 3:45 PM"`. Converts wall clock in IANA timezone via Node 24 ICU `Intl.DateTimeFormat` two-pass fixed-point UTC solver (falls back to UTC for unknown zone names; uses `localTimeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone` when omitted). Validates leap-year dates (Feb 29 on non-leap year returns `null` without throwing). Wraps year `+1` when year is omitted and `when < now - 1d` (re-validating Feb 29!).
  3. **Relative duration:** `\b(?:in|after)\s+(?=\d)` over next 60 chars up to `[;\n]|\.\s`, summing `d/h/m/s` units; returns `now + seconds` if `> 0`.
  4. **Clock-only + optional `(TZ)`:** e.g. `"resets 4pm (UTC)"`, `"resets 9am (UTC)"` -> next occurrence in `tz`; if `<= now`, advances 1 calendar day in `tz`.
- **`parseAgyUsage(text)`:** Parses tab-separated lines from `agy usage` (10s timeout, scrubbed `agy` env, repo `cwd`), keeps `Gemini*` rows with `<= 0%` remaining and valid ISO reset timestamp (naive treated as UTC), and returns the **latest** empty-window reset timestamp (`null` if none empty or all `<= now`).
- **Fallback guess:** If both `parseReset` and (for `agy`) `parseAgyUsage` yield `null` or `<= now`, sets `reset_guess = true` and `when = now + parseDuration(defaults.reset_guess ?? "1h")`.
- **Pre-run wait loop:** When every candidate CLI is cooling down: if `!args.wait` or `elapsed + wait > maxWait`, writes `.end` (`EXIT=75`, `BLOCKED`, `reset_at=<earliest>`) and returns `75`. Otherwise writes `STATUS.md` (`state: waiting-for-reset`, `reset at: <earliest>`) and sleeps abortably in chunks of `Math.max(200, Math.min((wait + 0.5) * 1000, 30_000))` ms.

### 4.5 CLI Command Construction, Environment Scrubbing & Markers
- **Exact argv per CLI (`buildArgv`):**
  - `claude` (prompt on **stdin**): `['claude', '--model', model, '-p', ...(skipPermissions ? ['--dangerously-skip-permissions'] : []), ...(effort ? ['--effort', effort] : []), ...(claudeStream ? ['--output-format', 'stream-json', '--verbose'] : []), ...extra]`
  - `codex` (prompt on **stdin**): `['codex', 'exec', '-m', model, '--dangerously-bypass-approvals-and-sandbox', '-c', 'forced_login_method="chatgpt"', '-C', cwd, '-o', path.join(out, 'last.md'), ...(!existsSync(path.join(cwd, '.git')) ? ['--skip-git-repo-check'] : []), ...(effort ? ['-c', 'model_reasoning_effort=' + effort] : []), ...extra, '-']`
  - `agy` (prompt **by path**, ALL flags before `-p`): `['agy', '--dangerously-skip-permissions', '--model', model, '--add-dir', cwd, '--add-dir', out, ...(effort ? ['--effort', effort] : []), ...extra, '-p', 'Read ' + path.join(out, 'prompt.md') + ' and carry out every instruction in it.']`
- **Scrubbing (`buildChildEnv`):**
  - `claude`: unset `CLAUDE_CODE_OAUTH_TOKEN`, `ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN`, `ANTHROPIC_BASE_URL`, `ANTHROPIC_CUSTOM_HEADERS`, `ANTHROPIC_MODEL`, `ANTHROPIC_DEFAULT_OPUS_MODEL`, `CLAUDE_CODE_USE_BEDROCK`, `CLAUDE_CODE_USE_VERTEX`, `CLAUDE_CODE_USE_FOUNDRY`, `CLAUDECODE`.
  - `codex`: unset **`CLAUDE_CODE_OAUTH_TOKEN`** (explicit user strengthening), `OPENAI_API_KEY`, `OPENAI_BASE_URL`, `CODEX_API_KEY`, `CODEX_THREAD_ID`.
  - `agy`: unset `AGY_ADC_AUTH`, `GOOGLE_APPLICATION_CREDENTIALS`, `GOOGLE_GEMINI_BASE_URL`, `GOOGLE_VERTEX_BASE_URL`, plus any var starting with `GEMINI_`, `GOOGLE_API_`, `GOOGLE_CLOUD_`, `GOOGLE_GENAI_`.
  - Never print any secret env value to stdout, stderr, `STATUS.md`, `.end`, or JSONL logs.
- **Injected env markers (every child):**
  - `DD_INSTRUMENT_SERVICE_WITH_APM=false`
  - `AGENT_RUN=1`
  - `AGENT_RUN_ID=<run_id>`
  - `AGENT_RUN_EXPECTED_SECONDS=<Math.round(timeoutSeconds)>`
  - `AGENT_RUN_TASK=<task>`
  - `AGENT_RUN_CLI=<cli>`
  - `AGENT_BOT=<bot>`
  - `AGENT_RUN_TEST_TIMEOUT=<Math.trunc(testTimeout)>`
  - `AGENT_RUN_SHIM_WRAP=<shimWrap.join(' ')>`
  - `PATH=<out>/shims<delimiter><existing PATH>`

### 4.6 Logs, `STATUS.md`, `.end`, `last.md` & Reused `--out`
- At `execute()` start: unlink stale `.end`, `last.md`, `run.log`, `run.err`, and `run.[0-9]*` in `--out` (and unlink `.end` in `launchTmux()` before returning).
- Write `<out>/prompt.md`: `prompt.trimEnd('\n') + (footer ? '\n\n---\n' + footer + '\n' : '\n')` where `footer = defaults.prompt_footer ?? DEFAULT_FOOTER` (empty string `""` omits footer).
- Before each attempt: unlink `<out>/last.md`.
- After each attempt: append `\nEXIT=${rc} (${cli})\n` to `run.log`; extract final `type === 'result'` string from `run.log` to `last.md` on `claude` `stream-json` exit `0`; copy `run.log`, `run.err`, and (if present) `last.md` to `run.<attempt>.<alias>.log|err|last.md`; append attempt row to `runs.jsonl`.
- `STATUS.md` written atomically on `starting`, `waiting-for-reset`, `running` (every `defaults.heartbeat`, default `30s`), and terminal `DONE`/`BLOCKED`/`STOP`.
- `.end` written atomically on every terminal path (including `ConfigError` when `--out` is set and not `--dry-run`, signals, and unexpected errors before rethrowing):
  ```text
  EXIT=<rc> CLI=<cli|-> MODEL=<model|->
  <DONE|BLOCKED|STOP>
  [<single-line extra: reset_at=... or reason=...>]
  ```

### 4.7 Timeout/Stall Watchdog, Process-Group Teardown & Signal Safety
- Child spawned with `detached: true` (`setsid`, so `pgid === child.pid`), stdio wired directly to opened file descriptors (`prompt.md` or `'ignore'` for stdin, `run.log` for stdout, `run.err` for stderr; parent closes FDs immediately after spawn).
- **Progress signals (every `AGENT_RUN_POLL_SECONDS`, default `2s`):**
  1. `(stat(run.log).size, stat(run.err).size)` changed.
  2. Linux `/proc` `groupCpuTicks(pgid)` changed (reads `/proc/<pid>/stat`, matches field `pgrp === pgid`, sums `utime + stime + cutime + cstime`; returns `null` when `/proc` unavailable on macOS).
  3. Every `AGENT_RUN_GIT_POLL_SECONDS` (default `60s`): `computeGitDigest(cwd, skip)` changed — hashes `git rev-parse HEAD` + up to 5,000 `git status --porcelain=v1 -z -uall` entries resolved against `repoRoot(cwd)` with `statSync(..., { bigint: true })` size + `mtimeNs`. When `--worktree` places checkout inside `<out>`, disables `skip` so worktree edits count as progress while non-worktree `<out>` inside repo is ignored.
- **Process-group teardown (`killGroup` / `reap`):**
  - Strictly signals **only** `-recordedChildPid` (`process.kill(-pgid, 'SIGTERM')` -> poll 50 ms up to grace (`5s` if leader running, `2s` if leader already exited) -> `process.kill(-pgid, 'SIGKILL')` -> poll -> bounded 2s wait). **Never uses `pkill` or `killall`.**
  - Always runs `reap(child)` in `finally` after every attempt, even when the leader exited `0`, so background children cannot outlive the attempt.
- **Double-signal safety (`SIGTERM`, `SIGHUP`, `SIGINT`):**
  - Install JS signal listeners once at start of `execute()`. First signal latches `terminated = true` and aborts the active `AbortController` to break sleep/poll loops immediately. Subsequent signals during `reap()` are no-ops (Node's installed listener suppresses default termination), guaranteeing `SIGTERM -> grace -> SIGKILL` completes before writing `.end` (`EXIT=143`, `STOP`, `reason=agent-run terminated`) and returning `143`.

### 4.8 Test-Timeout Shims & `agy` PATH Shim
- **`makeShims(dir, commands)`:** Validates every name against `/^[A-Za-z0-9][A-Za-z0-9._+-]*$/` and `!== 'agent-run-shim'`. Refuses to overwrite `agent-run-shim` if it is a symlink or lacks `"Generated by agent-run"`. Refuses to overwrite any existing non-symlink command file. Writes exact POSIX `SHIM_SCRIPT` (`0o755`) using `timeout --foreground -k 10 "$limit" "$real" "$@"` (keeping wrapped tests inside the agent's process group!) and handling `godot`, `pytest`, `py.test`, global options (`cargo +nightly test`, `go -C sub test`), `npm|yarn|pnpm|bun run test:*|test-*`, and `AGENT_RUN_SHIM_WRAP` (`wrap_all`).
- **`config/shims/agy`:** Verbatim POSIX `/bin/sh` shim (mode `0o755`). Passes through subcommands (`usage`, `models`, `login`, etc.) and invocations that already specify `--model`/`--model=*` before prompt flags; otherwise prepends `--model "${AGY_DEFAULT_MODEL:-gemini-4-neon-high}"` ahead of `"$@"` so `-p` is never first.

### 4.9 Opt-In `--tmux` Isolation
- `launchTmux()` calls `prepare(args)` first (bad args fail exit `2` with no session created).
- Unlinks stale `<out>/.end`, writes `<out>/prompt.in`.
- Builds POSIX-quoted `env ... <process.execPath> <resolvedCliEntry> <task> ...` preserving `PATH`, `HOME`, `AGENT_BOT`, `CODEX_HOME`, `XDG_STATE_HOME`, all `AGENT_RUN_*` (resolving relative `AGENT_RUN_ROUTING` to absolute path), and `AGENT_RUN_STATE_DIR=<resolved stateDir>`.
- Runs `tmux new-session -d -s <agentrun-repo-task-runId> -c <repo> <command>` (missing `tmux` or non-zero exit raises `ConfigError` -> exit `2`). Prints `{ tmux_session, run_id, out }` JSON. Never lists, attaches to, or kills other tmux sessions.

### 4.10 Checkout Installer (`scripts/install-agent-run.sh`)
- Preserves exact safety invariants of `../spec/scripts/install-agent-run.sh`: `--dry-run` (changes nothing), `--set-codex-default` (opt-in, off by default), never edits shell rc files, never overwrites existing real files, never replaces symlinks whose resolved `readlink -f` target falls outside `$root/*` (blocks `../` traversal), idempotent (`ok <dst>` on repeat runs).
- Links:
  1. `$root/dist/launcher/cli.js` -> `<runtime-home>/.local/bin/agent-run` (requires `npm run build` first; script verifies source exists and is executable, printing a clear error if unbuilt).
  2. `$root/config/spark-agents/routing.toml` -> `<runtime-home>/.config/spark-agents/routing.toml`.
  3. `$root/config/shims/agy` -> `<runtime-home>/.local/shims/agy`.
  4. `$root/config/codex/{sol,astra}.config.toml` -> `${CODEX_HOME:-<runtime-home>/.codex}/{sol,astra}.config.toml`.
- `--set-codex-default`: skips if `${CODEX_HOME:-<runtime-home>/.codex}/config.toml` is a symlink; uses exact multiline-string (`"""`/`'''`) and table-header (`^[ \t]*\[`) aware `awk` to replace only top-level `model = "gpt-6.1-sol"` with `model = "gpt-6.2-sol"`, keeping `<cfg>.bak-agent-run`.

---

## 5. Release Pipeline, Bundler/TOML Decisions & Version Ownership

Modeled directly on `operatorworks/beans` (`c9bc865aca18f077205077b2c35120025403b43e`).

### 5.1 Key Technical Decisions
1. **TOML parser (zero runtime deps):** Implement strict, zero-dependency TOML 1.0 parser in `src/launcher/toml.ts` rather than depending on an npm TOML library. **Why:** `package.json` enforces zero `dependencies` (`verify-package.mjs:136`), and `@operatorworks/switchboard/launcher` (`dist/launcher/index.js`) is emitted directly by `tsc` and imported by consumers with no `devDependencies` installed. An in-repo parser keeps both `./launcher` and the standalone bundle 100% dependency-free with full `tsc` declaration clarity.
2. **Pinned bundler for standalone Node artifact:** Pin **`esbuild`** at an exact version in `package.json` `devDependencies` + `package-lock.json` (verified against npm registry at implementation time; never added to `dependencies` or `peerDependencies`). `scripts/build-launcher-bundle.mjs` bundles `src/launcher/cli.ts` with `platform: 'node'`, `format: 'esm'`, `target: 'node24.22'`, `bundle: true`, `minify: false`, `banner: { js: '#!/usr/bin/env node\n' }`, and `define: { __AGENT_RUN_VERSION__: JSON.stringify(version) }` into a single portable `agent-run` executable (`0o755`) that embeds default `routing.toml`, checks `process.versions.node >= 24.22.3` at startup, and requires zero `node_modules`.
3. **Version ownership (`private: true`, no npm publication):** `package.json` `"version"` is the single canonical version source (kept synchronized with `package-lock.json` root version), while **`"private": true` remains permanent** (enforced by `verify-package.mjs:135` and `release.yml`, preventing any accidental `npm publish`). During pre-release development `package.json` stays `0.0.0` (supporting dry-run `v0.0.0` dispatches); before cutting the first release, bump `package.json` + `package-lock.json` via PR to `0.1.0` and push annotated tag `v0.1.0` on `main`.

### 5.2 GitHub Release Assets & Schema-1 Manifest (`distribution/manifest.mjs`)
Every tagged release on `https://github.com/operatorworks/switchboard/releases` attaches 3 assets:
- `agent-run` — standalone bundled ESM Node executable (`>=24.22.3`), outputs `agent-run vX.Y.Z` on `--version`.
- `agent-run-manifest.json` — schema 1 fixed-format JSON (2-space indent, one key per line, `"assets": {` and `"sha256": {` on dedicated lines, no embedded quotes/newlines, parseable with POSIX `awk` identical to `beans`):
```json
{
  "schema": 1,
  "version": "0.1.0",
  "tag": "v0.1.0",
  "min_node": "24.22.3",
  "assets": {
    "agent-run": "https://github.com/operatorworks/switchboard/releases/download/v0.1.0/agent-run"
  },
  "sha256": {
    "agent-run": "<64 lowercase hex>"
  }
}
```
- `install.sh` — `distribution/install.sh` as of the tag.

### 5.3 POSIX Installer (`distribution/install.sh`)
Mirrors `beans/distribution/install.sh` with Node runtime validation:
- **Env vars:** `AGENT_RUN_RELEASE_BASE_URL` (default `https://github.com/operatorworks/switchboard/releases`; allows `https://` with `--proto '=https' --proto-redir '=https'` or `file://` for offline tests), `AGENT_RUN_INSTALL_DIR` (default `${HOME:?}/.local/bin`), `AGENT_RUN_INSTALL_VERSION` (optional `vX.Y.Z`, validated strictly with no leading zeros; default `latest`).
- **Checks:** Verifies `curl`, `awk`, hasher (`sha256sum`/`shasum`/`openssl`), and `node` on `PATH` with semver `>= 24.22.3` (matching `min_node` from manifest).
- **Atomic verified install:** Downloads manifest, checks `schema == 1`, `version`, `tag == "v$version"`, requested version match, exact equality of `assets.agent-run` URL (`$base/download/v$version/agent-run`), and 64 lowercase hex `sha256`. Downloads `agent-run` to `mktemp "$dir/.agent-run-install.XXXXXX"`, verifies SHA-256, `chmod 0755`, smoke-runs `"$tmp" --version` (bounded by `timeout 10` when available) asserting exact output `agent-run v$version`, then atomically `mv -f "$tmp" "$dir/agent-run"`. Warns if `$dir` is not on `PATH` or shadowed.

### 5.4 Release Workflow (`.github/workflows/release.yml`)
7-stage pipeline triggered by annotated `v[0-9]+.[0-9]+.[0-9]+` tag push on `main` or manual `workflow_dispatch` dry-run (`version: v0.0.0`), with pinned immutable action commit SHAs, Node `24.22.3`, npm `11.19.1`, and `concurrency: release` (`cancel-in-progress: false`):

| Job | Runs on | Responsibility |
| --- | --- | --- |
| `validate` | tag push | Requires annotated tag (`git cat-file -t == tag`), commit is ancestor of `origin/main`, `package.json` has `"private": true`, `v${package.json.version} == TAG`, `package-lock.json` root version matches, no existing non-draft release for tag, and tag is strictly greater than every published non-prerelease `vX.Y.Z` release. |
| `ci` | tag, dry run | Calls `uses: ./.github/workflows/ci.yml` (`workflow_call`), running the full existing CI suite including `npm run verify`. |
| `build` | tag, dry run | Builds `dist-release/agent-run` via `npm run build:launcher-bundle` with `AGENT_RUN_VERSION`, verifies `--version == "agent-run $TAG"`, runs `tests/launcher/*.test.mjs` against the bundled artifact and runs `distribution/install.sh` offline `file://` tests. Uploads `agent-run` artifact. |
| `package` | tag, dry run | Generates `agent-run-manifest.json` via `distribution/manifest.mjs`, copies `distribution/install.sh`, verifies manifest schema/version/origin/exact URL/SHA-256 against `distribution/install.sh` default base URL. Uploads `release-assets`. |
| `publish` | tag push (`contents: write`) | Deletes any stale draft for `$TAG`, creates draft prerelease (`--draft --prerelease --verify-tag --generate-notes`), uploads exact 3 assets, verifies exact asset list, edits to public prerelease (`--draft=false --prerelease --latest=false`). |
| `smoke` | tag push (matrix: `ubuntu-24.04`, `ubuntu-24.04-arm`, `macos-15`) | Installs Node `24.22.3`, runs pinned HTTPS `curl ... \| AGENT_RUN_INSTALL_VERSION="$TAG" AGENT_RUN_INSTALL_DIR="$RUNNER_TEMP/pinned" sh`, verifies `agent-run --version` and a stub-CLI `--dry-run` invocation. |
| `promote` | tag push (`contents: write`) | Re-verifies no newer published release exists, marks `--prerelease=false --latest`, polls `releases/latest/download/install.sh` (up to 12 attempts x 10s), installs into `$RUNNER_TEMP/latest`, and verifies `agent-run --version == "agent-run $TAG"`. |

---

## 6. Ordered Implementation Work Plan

All commands on the authorized `aarch64` build machine keep parallelism bounded (`jobs <= 4`, e.g., `node --test --test-concurrency=4`), never use `sudo`, and never use `pkill` or `killall`.

1. **Wave 1 — Core config, TOML & state primitives:**
   - Add `src/launcher/{types,toml,defaults,config,state}.ts` and `config/spark-agents/routing.toml`, `config/codex/{sol,astra}.config.toml`, `config/shims/agy`.
   - Verify strict `tsc --noEmit` + `oxlint` + unit tests for TOML, routing validation, overrides, privacy narrowing, rotation, cooldowns, and file locking.
2. **Wave 2 — Limits, command builder, shims, watchdog & runner:**
   - Add `src/launcher/{limits,command,watchdog,runner,argv,cli,index}.ts`.
   - Port `scripts/install-agent-run.sh` (linking `dist/launcher/cli.js` + config/shims/profiles).
3. **Wave 3 — Package boundary wiring & documentation:**
   - Apply minimal edits to `package.json`, `scripts/verify-package.mjs`, `docs/architecture/boundaries.md`, `docs/architecture/host-adapter-contract.md`, `README.md`, `docs/reference.md`, and `.github/workflows/ci.yml`.
   - Author `docs/launcher.md` and `docs/release.md`.
4. **Wave 4 — Full 84-test 1:1 suite + TS additions:**
   - Build `tests/launcher/support/sandbox.mjs` (stub CLIs in unique per-test temp dirs, recorded PIDs only, deterministic cleanup) and all `tests/launcher/*.test.mjs` files.
   - Run `npm run lint && npm run check && npm test && npm run verify`.
5. **Wave 5 — Release bundler, manifest, installer & workflow:**
   - Pin `esbuild` in `devDependencies`, add `scripts/build-launcher-bundle.mjs`, `distribution/manifest.mjs`, `distribution/install.sh`, `.github/workflows/release.yml`, and distribution tests in `tests/launcher/distribution.test.mjs`.
   - Add `scripts/launcher-live.mjs` (opt-in gated live CLI check).
   - Run full `npm ci && npm run verify` and dry-run bundle + `file://` installer tests.
6. **Wave 6 — Large/Risky Two-Pass Review Gauntlet & Hardening:**
   - Run the two-pass review gauntlet (Section 7.4), resolve all critical/important findings with regression tests, and re-run `npm run verify`.

---

## 7. Verification, 84-Test 1:1 Mapping, Live Gating & Review Gauntlet

### 7.1 Complete 1:1 Port of All 84 Python Tests (`tests/launcher/*.test.mjs`)
Every one of the 84 methods from `../spec/tests/test_agent_run.py` is preserved one-to-one using `node:test` (running under `npm test` with `tests/support/native-sdk-tripwire.mjs` preloaded, proving zero native SDK imports):

| Target File (`tests/launcher/`) | Ported Python Class | Count | Exact Preserved Test Cases |
| --- | --- | ---: | --- |
| `routing-file.test.mjs` | `RoutingFile` | 3 | `shipped_routing_obeys_the_hard_rules`, `model_through_the_wrong_cli_is_rejected`, `repo_override_cannot_smuggle_a_forbidden_alias` |
| `commands.test.mjs` | `Commands` | 5 | `each_cli_gets_its_own_models_and_flag_order`, `research_astra_uses_live_web_search_and_claude_is_read_only`, `repo_override_wins_per_field_and_privacy_filters`, `cross_review_skips_the_writers_cli`, `every_run_has_a_timeout_and_a_stall_limit` |
| `rotation.test.mjs` | `Rotation` | 2 | `implement_alternates_codex_and_agy_and_logs_every_attempt`, `fix_rotates_independently_of_implement` |
| `failover.test.mjs` | `Failover` | 10 | `limit_hit_fails_over_logs_and_sets_cooldown`, `cooldown_keeps_later_runs_off_the_exhausted_cli`, `limit_without_a_reset_time_guesses_and_says_so`, `agy_limit_takes_its_reset_from_agy_usage`, `non_limit_failure_stops_without_failover`, `missing_cli_fails_over`, `review_seat_never_falls_back_to_another_family`, `pinned_model_does_not_fail_over`, `every_cli_in_cooldown_blocks_with_the_reset_time`, `wait_flag_sleeps_until_the_reset_then_runs` |
| `watchdogs.test.mjs` | `Watchdogs` | 5 | `timeout_kills_the_whole_process_group`, `stall_kills_and_fails_over_without_a_limit_record`, `git_activity_counts_as_progress`, `test_shim_limits_test_commands_only`, `agents_get_the_shim_dir_first_on_path_and_a_timeout_rule_in_the_prompt` |
| `environment.test.mjs` | `Environment` | 4 | `markers_scrub_and_apm_flag` (+ asserts `CLAUDE_CODE_OAUTH_TOKEN` unset on `codex` too!), `default_expected_seconds_matches_the_tasks_timeout`, `prompt_reaches_claude_and_codex_on_stdin_and_agy_by_path`, `worktree_runs_in_a_fresh_checkout` |
| `tmux.test.mjs` | `Tmux` | 2 | `tmux_session_is_named_with_the_agentrun_prefix`, `the_inner_run_inside_tmux_exports_the_same_run_id` |
| `parsing.test.mjs` | `Parsing` | 4 | `real_claude_message`, `year_wraps_and_zones`, `other_shapes`, `agy_usage_picks_the_exhausted_window` |
| `teardown.test.mjs` | `Teardown` | 6 | `descendants_that_ignore_sigterm_are_killed_before_the_run_ends`, `shimmed_test_commands_stay_in_the_agents_group_and_die_with_it`, `sigterm_while_waiting_for_a_reset_still_writes_end`, `sighup_kills_the_child_and_writes_end`, `an_old_end_file_does_not_survive_into_a_new_run`, `a_signal_death_is_reported_as_128_plus_the_signal` |
| `progress.test.mjs` | `Progress` | 4 | `silent_edits_to_an_already_dirty_file_count_as_progress`, `cpu_work_counts_as_progress` (skipped if `/proc/self` absent), `every_candidate_stalling_is_stop_not_blocked`, `claude_streams_events_and_the_final_answer_lands_in_last_md` |
| `limit-detection.test.mjs` | `LimitDetection` | 5 | `a_status_code_in_ordinary_output_is_not_a_usage_limit`, `a_pinned_run_that_hits_a_limit_reports_the_reset_in_end`, `cooldown_never_shortens_an_active_one`, `reset_parsing_edge_cases`, `agy_usage_is_asked_when_the_limit_message_has_only_a_past_timestamp` |
| `guards.test.mjs` | `Guards` | 9 | `a_repo_subdirectory_still_picks_up_the_repos_privacy_override`, `review_seats_cannot_be_pinned_or_remapped_to_another_family`, `shim_names_are_validated_and_real_files_are_never_replaced`, `test_timeout_must_be_positive`, `shim_covers_global_options_custom_commands_and_npm_run_test`, `rejected_and_pinned_runs_do_not_use_up_a_rotation_slot`, `nested_override_tables_merge_per_key`, `cli_environment_overrides_are_scrubbed_per_cli`, `tmux_checks_arguments_first_and_passes_resolved_dirs` |
| `pass-two.test.mjs` | `PassTwo` | 16 | `a_misspelled_key_is_an_error_not_a_silent_no_op`, `broken_toml_names_the_file_instead_of_a_traceback`, `bad_values_fail_validation_before_anything_starts`, `a_subdirectory_override_can_narrow_but_never_widen_the_roots_privacy_rule`, `the_stall_digest_sees_edits_from_a_subdirectory_and_inside_a_worktree_out_dir`, `background_children_of_a_cli_that_exits_normally_are_reaped`, `a_second_sigterm_during_teardown_does_not_skip_the_sigkill`, `tmux_clears_a_stale_end_and_hands_over_an_absolute_routing_path`, `a_bad_argument_with_an_explicit_out_still_leaves_an_end_file`, `a_reused_out_dir_shows_only_this_runs_artifacts`, `a_cli_failing_with_one_of_our_own_exit_codes_is_reported_as_stop`, `flag_filters_that_empty_the_list_are_usage_errors_not_privacy_blocks`, `a_limit_message_before_a_long_stderr_is_still_found`, `the_shim_script_path_is_never_overwritten_in_a_reused_out_dir`, `a_seat_must_run_its_own_model_even_inside_its_own_cli`, `an_override_that_changes_order_must_say_what_to_do_about_rotate` |
| `installer.test.mjs` | `Installer` | 6 | `dry_run_changes_nothing_and_install_is_idempotent`, `codex_default_is_only_touched_on_request_and_only_the_stale_line`, `a_multiline_value_that_looks_like_the_model_line_is_preserved`, `a_symlink_that_only_starts_with_the_checkout_path_but_resolves_elsewhere_is_left_alone`, `a_symlink_pointing_elsewhere_and_an_indented_table_are_left_alone`, `existing_real_files_are_not_overwritten` |
| `agy-shim.test.mjs` | `AgyShim` | 3 | `bare_agy_gets_neon_first_so_p_is_never_first`, `a_named_model_and_subcommands_pass_through`, `default_can_be_overridden` |
| **Subtotal** | **All 12 classes** | **84** | **Exact 1:1 parity** |

### 7.2 Explicit TypeScript & Release Additions
- `tests/launcher/toml.test.mjs`: TOML 1.0 parser conformance (tables, dotted keys, inline tables, multiline basic/literal strings, escape sequences, comments, duplicate-key rejection, malformed syntax line/file reporting).
- `tests/launcher/ts-additions.test.mjs`:
  - `CLAUDE_CODE_OAUTH_TOKEN` explicitly unset for **both** `claude` and `codex` (and never leaked into logs/`.end`).
  - Cross-process lock contention (parallel child processes advancing `rotation.json`, updating `cooldown/codex.json`, appending `runs.jsonl`) + stale-PID lock recovery.
  - Programmatic `runLauncher()` API (`onEvent` emission, listener exception isolation, `AbortSignal` teardown, no global `process.exit`).
  - `--version` / `-V` / `--help` / `-h` outputs and exit `0`; embedded default `routing.toml` fallback when invoked outside a checkout.
  - Rejection of `grok` and `opencode` in `[limits]` as well as `[alias.*]`.
- `tests/launcher/distribution.test.mjs`:
  - Builds standalone bundle via `scripts/build-launcher-bundle.mjs`, runs it from a temp dir outside the repo (`--version`, `--dry-run`, stub failover), verifies embedded fallback routing.
  - Runs `distribution/manifest.mjs` and validates exact schema-1 formatting (`awk` field extraction parity).
  - Runs `distribution/install.sh` against a local `file://` release tree (valid install, pinned version, checksum mismatch rejection, URL tamper rejection, Node version check failure with a stub `node` reporting `v22.0.0`, atomic temp cleanup).
- `scripts/verify-package.mjs`: verifies `./launcher` export, `agent-run` bin, root-import non-loading, and zero SDK/adapter references in `dist/launcher/*.d.ts`.

### 7.3 Stub Failover Proof Path & Gated Live CLI Commands
- **Deterministic stub failover proof (local & CI, zero model calls):**
  ```sh
  npm ci
  npm run verify                                           # lint, check, all tests (incl. 84+ launcher tests behind native-sdk-tripwire), build, verify:package, codex-guarded, agui, compiler
  npm run build:launcher-bundle
  node --import ./tests/support/native-sdk-tripwire.mjs --test --test-concurrency=4 tests/launcher/failover.test.mjs tests/launcher/distribution.test.mjs
  ```
- **Opt-in gated live CLI proof (`npm run test:launcher-live`, NEVER run in `npm test` or CI):**
  Mirrors Switchboard's `scripts/live-baseline.mjs` gate discipline (`AGENT_RUN_LIVE_DRY_RUN=1` by default unless explicitly set to `0`; per-CLI opt-in gates `AGENT_RUN_LIVE_CLAUDE=1`, `AGENT_RUN_LIVE_CODEX=1`, `AGENT_RUN_LIVE_AGY=1`; uses isolated temp repo + unique temp `--out` + unique `AGENT_RUN_STATE_DIR`; runs cheap single-word `"Reply with the single word pong."` prompts with `--timeout 2m --stall 1m`; verifies live `claude` `--output-format stream-json --verbose` produces `last.md`, live `codex` produces `last.md` with ChatGPT subscription and scrubbed `CLAUDE_CODE_OAUTH_TOKEN`, and live `agy` accepts flags before `-p` and `agy usage` parses without error):
  ```sh
  # Preview only (no model calls):
  AGENT_RUN_LIVE_CLAUDE=1 AGENT_RUN_LIVE_CODEX=1 AGENT_RUN_LIVE_AGY=1 npm run test:launcher-live

  # Live single-CLI probes (explicit opt-in; spends subscription quota; requires human OK):
  AGENT_RUN_LIVE_DRY_RUN=0 AGENT_RUN_LIVE_CLAUDE=1 npm run test:launcher-live
  AGENT_RUN_LIVE_DRY_RUN=0 AGENT_RUN_LIVE_CODEX=1  npm run test:launcher-live
  AGENT_RUN_LIVE_DRY_RUN=0 AGENT_RUN_LIVE_AGY=1    npm run test:launcher-live
  ```
  *(Note: Live limit-hit failover cannot be forced safely against real subscriptions without exhausting real quota; failover mechanics are proved deterministically via stub CLIs in `tests/launcher/failover.test.mjs` and `tests/launcher/limit-detection.test.mjs`, and real limit wording is validated post-adoption from `limits.jsonl`.)*

### 7.4 Large/Risky Review-Gauntlet Plan
Because `agent-run` is shared infrastructure across all bots and modifies `package.json`, `verify-package.mjs`, architecture boundaries, and a GitHub release workflow, it runs as **large/risky tier**:
- **Two independent passes** with all 3 seats (**`opus` (`claude`), `sol` (`codex`), `agy` (`gemini-4-neon-high`)**), **no same-family substitutions** (`agent-run review --seat opus|sol|agy` or `review_panel.py` with agy seat):
  - **Pass 1 (Correctness, security & parity):** Audit full diff against `../spec/scripts/agent-run`, `../spec/tests/test_agent_run.py`, `beans` release pipeline, file locking, signal/PGID teardown, TOML edge cases, privacy narrowing, and env scrubbing.
  - **Pass 2 (Maintainability & regression verification):** Audit Pass-1 fixes, verify every critical/important finding has a failing-without-it test, verify zero native SDK/adapter leakage and clean rollback boundaries.
- **Mandatory safety clause injected into EVERY generated prompt, reviewer packet, and helper packet:**
  > *PROCESS SAFETY (NON-NEGOTIABLE): Never run `pkill`, `killall`, or any pattern-based process killer. Never signal any process or tmux session you did not start yourself. Record the exact PID/PGID of any child you start and signal ONLY that recorded PID/PGID. Place any stub CLIs in a unique scratch directory (e.g. `mktemp -d /tmp/arprobe-XXXXXX`) — never a shared PATH directory. Never run `sudo`. Keep build/test jobs `<= 4`.*

---

## 8. Docs, Open Questions & Explicit Defaults

### Documentation Plan
- **`docs/launcher.md`:** Complete operator and library guide (CLI flags, routing/override/privacy rules, rotation/failover/cooldowns, watchdog & shims, env markers & scrubbing, exit codes & `.end`/`STATUS.md` schema, bare-CLI defaults via `scripts/install-agent-run.sh`, programmatic `@operatorworks/switchboard/launcher` API, opt-in live probe gates).
- **`docs/release.md`:** Adapted from `beans/docs/release.md` — release workflow stages, schema-1 manifest contract, `distribution/install.sh` env vars, dry-run command, release checklist, failure recovery, and rollback via `AGENT_RUN_INSTALL_VERSION=<older-tag>`.
- Updated `docs/architecture/boundaries.md`, `docs/architecture/host-adapter-contract.md`, `README.md`, and `docs/reference.md` per Section 3.3.

### Open Questions & Explicit Defaults Chosen
| Open Question | Explicit Default in This Proposal | Revisit Trigger |
| --- | --- | --- |
| Live `codex` and `agy` limit wording and exit codes (`../spec/audit.md:61-62`, `pr-body.md:144`) | Ship exact `[limits]` regexes from `../spec/config/spark-agents/routing.toml:111-114`; log `matched_text` to `limits.jsonl`. | First real limit hits in `limits.jsonl`. |
| Prompt footer says `timeout 900` (which creates a new process group unlike the shim's `timeout --foreground`) (`../spec/pr-body.md:141`) | Keep `DEFAULT_FOOTER` identical to Python for 1:1 test parity (`test_agents_get_the_shim_dir_first_on_path_and_a_timeout_rule_in_the_prompt` asserts `"timeout 900"`). | Optional future change to `timeout --foreground 900`. |
| Should `distribution/install.sh` also install `routing.toml`, `config/shims/agy`, and codex profiles? | Keep `distribution/install.sh` single-artifact (`agent-run` only, using embedded default `routing.toml` fallback); keep `scripts/install-agent-run.sh` for checkout symlinking of bare-CLI defaults. | If standalone users want bare-CLI shims without cloning the repo. |
| Should `package.json` `"version"` or a separate file own `vX.Y.Z`? | `package.json` `"version"` (+ `package-lock.json`) owns `X.Y.Z` while `"private": true` remains permanently enforced. | Only if Switchboard core adopts an independent release cadence. |

---

## 9. Migration/Errors, Risks, Subtree Rollback, Tradeoffs & Viable Alternative

### Migration & Error Handling
- **Migration from Python (`dotfiles/scripts/agent-run`):** Because `has_active_users=false` and `backward_compatibility_required=false`, no compatibility shims for legacy `design.md` prose (`--tier`, `--no-tmux`) are needed; however, keeping 100% file-format parity on `routing.toml`, `rotation.json`, `cooldown/<cli>.json`, `runs.jsonl`, `limits.jsonl`, `STATUS.md`, and `.end` allows seamless drop-in adoption by existing bot scripts and `review_panel.py`.
- **Fail-closed error handling:** Any `ConfigError` fails before spawning a child (or tmux session), prints `agent-run: <message>` to stderr (never a raw JS stack trace), writes `.end` (`EXIT=2`, `STOP`) whenever `--out` is set and not `--dry-run`, and returns exit `2`. Unexpected internal exceptions write `.end` (`EXIT=1`, `STOP`, `reason=internal error: ...`) before propagating so polling callers never hang forever.

### Key Risks & Mitigations
1. **Cross-process lock races / stale locks on crash (Node lacks `flock`):** Mitigated with atomic `O_CREAT | O_EXCL` lockfiles + PID liveness (`ESRCH`) & age-based stale recovery + multi-process contention tests in `tests/launcher/ts-additions.test.mjs`.
2. **Timezone / DST bugs in `parseReset` without Python `zoneinfo`:** Mitigated with Node 24 full-ICU `Intl.DateTimeFormat` two-pass fixed-point UTC conversion, explicit calendar-date validation (rejecting non-leap Feb 29), and full coverage in `parsing.test.mjs` + `limit-detection.test.mjs`.
3. **Node signal teardown race on double `SIGTERM`:** Mitigated by keeping latched no-op listeners installed across the entire `SIGTERM -> grace -> SIGKILL` `reap()` sequence and verifying with `test_a_second_sigterm_during_teardown_does_not_skip_the_sigkill`.
4. **Package boundary regression (`verify:package`):** Mitigated by zero imports between `src/launcher/` and `src/core/`/`src/adapters/`, enforced by `verify-package.mjs` `registerHooks` and `tsc --listFilesOnly` isolation checks.
5. **Process safety during testing/review:** Mitigated by unique temp stub directories, recorded-PID cleanup only, and mandatory no-`pkill`/no-`killall` clauses in every packet.

### Clean Subtree Rollback
Because `src/launcher/` is never imported by `src/index.ts`, `src/core/`, or any adapter:
1. Delete `src/launcher/`, `tests/launcher/`, `config/`, `distribution/`, `scripts/install-agent-run.sh`, `scripts/build-launcher-bundle.mjs`, `scripts/launcher-live.mjs`, `.github/workflows/release.yml`, `docs/launcher.md`, `docs/release.md`.
2. Revert the 7 surgical shared-file edits (`package.json`, `package-lock.json`, `scripts/verify-package.mjs`, `.github/workflows/ci.yml`, `docs/architecture/boundaries.md`, `docs/architecture/host-adapter-contract.md`, `README.md`, `docs/reference.md`).
3. Run `npm ci && npm run verify` to restore exact `f64caeb` behavior with zero impact on core, adapters, AG-UI, observability, or `#85`/`feat/live-voice`.

### Tradeoffs & Viable Alternative
- **Tradeoffs of the proposed design (in-repo zero-dep TOML parser + pinned `esbuild` bundled Node artifact + `package.json` version ownership):**
  - *Pros:* Zero runtime dependencies for both `./launcher` ESM consumers and standalone `agent-run`; tiny (~50 KB) portable release artifact across Linux/macOS x64/arm64; clean `tsc` declarations; single version source with `private: true`.
  - *Cons:* Maintaining ~350 LOC of in-repo TOML 1.0 parsing; requires Node `>=24.22.3` on target machines (already satisfied on the target Linux/macOS developer/Spark boxes).
- **Viable Alternative — Standalone npm package / workspace (`packages/agent-run`) with bundled `smol-toml` + Node SEA binaries:**
  - *Approach:* Extract `agent-run` into its own private workspace package, depend on pinned `smol-toml` bundled via `esbuild`, and compile 4 platform-specific Node Single Executable Applications (SEA) so target hosts do not need Node 24 installed.
  - *Why not selected:* Violates the brief's single-package `src/launcher` + `./launcher` export + bundled Node `>=24.22.3` artifact constraints, adds workspace plumbing + 4x ~100 MB SEA binaries + macOS codesign complexity, and complicates `verify-package.mjs` for no benefit given Node `24.22.3` is already standardized across hosts and CI.

---

## 10. Exact Future Tag Command (Do Not Run Now)

After implementation merges to `main`, `package.json` & `package-lock.json` are bumped to `0.1.0` on `main`, `npm ci && npm run verify` and a manual dry run (`gh workflow run release.yml -f version=v0.0.0`) pass, and the repository owner explicitly approves the version and merged commit SHA:

```sh
git checkout main && git pull --ff-only origin main
git tag -a v0.1.0 -m "agent-run v0.1.0"
git push origin v0.1.0
```
