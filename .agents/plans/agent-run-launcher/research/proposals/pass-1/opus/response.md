I made no edits, ran no builds, and pushed or tagged nothing. Every new symbol below is a proposal; anything I cite with a line number I read in the source.

# Plan: port `agent-run` into `src/launcher`

## 1. What I read

**Spec (`../spec`)**

| Source | What it fixes |
|---|---|
| `scripts/agent-run` (1,118 lines) | Exit codes, CLI families, scrub lists and limit-detection constants are at :33-75. The shim script is :77-111. Strict layer check is :195-215, per-key merge :218-232, validation :239-296, privacy narrowing :329-332. Rotation and cooldown locks are at :338-377. `parse_reset` and `_tz` are :387-457 and `parse_agy_usage` is :460-475. Command building is `build_argv` :479-510; environment is `child_env` :513-532 and shims are `make_shims` :535-552. Candidate selection is :556-592, the git digest :596-624, group CPU and kill :627-693, the attempt loop :736-812, and `reset_for` :815-831. The files `.end` and STATUS.md are written by `finish` :835-842 and `write_status` :706-716. `prepare` and `execute` are :845-1035, tmux :1039-1070, argparse :1073-1096, and `main` :1099-1114, which writes `.end` on a config error. |
| `tests/test_agent_run.py` | Exactly 84 `def test_` methods (counted with grep) in 15 classes: 3+5+2+10+5+4+2+4+6+4+5+9+16+6+3. |
| `config/spark-agents/routing.toml` | 6 aliases, 9 tasks. `implement` and `fix` rotate `[sol, neon]`; `write` rotates `[neon, fable]`. Review seats are `{opus, sol, agy→neon}`. It also holds the `[limits]` regexes and `[shims]` lists. |
| `config/shims/agy`, `config/codex/{sol,astra}.config.toml`, `scripts/install-agent-run.sh` | The default-model shim, the codex profiles, and the link installer. The installer only changes the codex default when asked, and it guards against symlinks and multi-line TOML values. |
| `README-dotfiles.md`, `design.md`, `audit.md`, `pr-body.md` | Where design prose disagrees with Python, Python wins: tmux is opt-in, the `agentrun-` prefix is used, and the launcher exits 75 instead of waiting once a run has started. `audit.md` and `pr-body.md` contain hostnames, usernames, PIDs and home paths. **None of that text gets ported.** |

**Repo at f64caeb**

- `package.json`: private/version at :3-4, exports :10-59, files :66-73, engines/packageManager :74-77, scripts :78-106, devDependencies :107-126. There is no `bin`.
- `tsconfig.json`: includes `src/**/*.ts` with strict NodeNext and no `rewriteRelativeImportExtensions`. The insertion point is after :15.
- `scripts/verify-package.mjs`:
  - :34 allows only `.js` and `.d.ts` files in `dist`, and :35-45 pins the exact pack file list.
  - :61-74 pins the export map and :134-136 requires `private` and zero dependencies.
  - :110 is the per-directory loop that rejects `@ag-ui` and `@opentelemetry` imports, and :138-173 is the installed-consumer `runtime.mjs`.
- Tests import `src/**/*.ts` directly through Node's type stripping (for example `tests/core/image-input.test.mjs:3`). `process.features.typescript` is `strip` on Node v24.22.3. Value imports between modules that use `.js` specifiers would not run that way.
- TypeScript is 7.0.2 (the native binary in `node_modules/@typescript/typescript-linux-arm64`). Its binary contains the `rewriteRelativeImportExtensions` and `erasableSyntaxOnly` option strings.
- `.github/workflows/ci.yml`:
  - :3-7 triggers on pull requests, `main` and manual runs, with no `workflow_call`.
  - Actions are pinned to commit SHAs: checkout `d23441a4…`, setup-node `24997072…`.
  - Node 24.22.3 and npm 11.19.1 come in through `npx`, and the verify job has a 10-minute timeout.
- No-launcher statements:
  - `docs/architecture/host-adapter-contract.md:3` says the contract "contains no launcher", and :5 says the host owns the launcher.
  - `docs/architecture/boundaries.md:37-38` (host ownership) and the source-area table at :66-79.
  - README :7, :19 and :121, and `docs/reference.md:5-11`.
- `src/observability/types.ts:106` hard-codes version `0.0.0` (relevant to the version bump below).
- The repo is **public** with no releases and no tags (`gh repo view` and `gh release list`). Release assets are anonymous downloads, so committed text must be clean of hostnames and usernames.
- On this machine `tmux`, `timeout`, `git`, `sha256sum`, `tar` and `curl` are present; **`shellcheck` is missing**. `Intl` has full time-zone data.
- Registry today: esbuild `0.28.2`, smol-toml `1.9.1` (BSD-3-Clause).

**Release reference (`/tmp/agent-run-beans-research` @ c9bc865)**

- `release.yml` runs validate → ci (`uses: ./.github/workflows/ci.yml`) → build → package → publish (draft, then prerelease) → smoke → promote.
- Validate requires an annotated tag on `main` that equals the package version and is a new, highest release (the `NO_NEWER_RELEASE` jq filter).
- `manifest.py` writes schema 1 with a fixed two-space layout that `install.sh` parses with `awk`.
- `install.sh` reads `BN_RELEASE_BASE_URL` (https or file), `BN_INSTALL_DIR` and `BN_INSTALL_VERSION`, enforces https-only redirects, checks SHA-256, runs a `--version` probe, then does an atomic `mv`.

## 2. Decisions

1. **One tree, no reuse.** Everything lives in `src/launcher/**`. It imports only `node:` builtins and its own modules: no `src/core`, no adapters, no SDKs. Core's event streams and diagnostics are not reused, for two reasons. Child output goes straight to file descriptors (`run.log` and `run.err`), so there is no in-process stream to bound. And launcher errors are fixed CLI strings, not `AdapterError`s. Reuse would couple the launcher to core and buy nothing.
2. **Module resolution.** Launcher files import each other with `.ts` specifiers. `tsconfig.json` gets `"rewriteRelativeImportExtensions": true` (inserted after :15), so `tsc` emits `.js`. Tests then run `node src/launcher/bin/agent-run.ts` directly, with no build step in `npm test`, and esbuild resolves `.ts` natively.
   - Step 0 spike: confirm TypeScript 7.0.2 accepts `.ts` imports under this flag without `allowImportingTsExtensions`.
   - Fallback: a launcher test support module compiles `src/launcher` with `tsc --outDir <mkdtemp>` once per process (the precedent is `tests/pi-host-route.test.mjs:12`).
3. **TOML parser.** A hand-written, strict TOML 1.0 parser at `src/launcher/config/toml.ts`, about 450 lines.
   - Datetime values are rejected with a `ConfigError` that names the file. No key accepts one, so the result is still exit 2, the same as Python.
   - `smol-toml@1.9.1` is added as an exact **devDependency used only as a differential test oracle**. It is never imported from `src`.
   - Zero runtime dependencies holds for both `dist` and the bundle.
   - Alternative not taken: vendoring smol-toml (needs a BSD notice in `THIRD_PARTY_NOTICES` and 1.5k lines to maintain).
4. **Bundler.** `esbuild@0.28.2`, exact devDependency, used only to build the release asset. It produces one ESM file (`--platform=node --target=node24 --format=esm`) with the shebang banner `#!/usr/bin/env node`. Version and routing are embedded at build time.
5. **Version ownership.** `package.json` `version` is authoritative and `"private": true` stays. Nothing publishes to npm, and `verify-package.mjs:134` already asserts `private`.
   - `src/launcher/version.ts` exports `AGENT_RUN_VERSION`. A test asserts it equals `package.json` and both version entries in `package-lock.json` (:3 and :9).
   - The release tag is `v${version}`. `agent-run --version` prints `agent-run v${version}`.
6. **Shipped routing.** The canonical file is `distribution/agent-run/routing.toml`, an exact port of the spec file.
   - `scripts/agent-run/sync-routing.mjs` generates `src/launcher/config/shipped-routing.ts`, which holds it as a `String.raw` constant. A test asserts the two are byte-equal.
   - This keeps `dist` limited to `.js` and `.d.ts` (`verify-package.mjs:34`) and makes the bundle self-contained.
7. **Routing lookup order (replaces the host-named `<runtime-home>/.config/spark-agents` path):**
   1. `--routing`
   2. `$AGENT_RUN_ROUTING`
   3. `${XDG_CONFIG_HOME:-<runtime-home>/.config}/agent-run/routing.toml`
   4. the embedded routing, labelled `<built-in routing.toml>` in errors

   State keeps Python's rule: `$AGENT_RUN_STATE_DIR`, else `${XDG_STATE_HOME:-<runtime-home>/.local/state}/agent-run`.
8. **Locks.** Node has no `flock`. `src/launcher/state/lock.ts` takes an atomic `mkdirSync` lock directory containing an `owner` file with the PID and `/proc/<pid>/stat` start time.
   - It retries every 20 ms with a synchronous `Atomics.wait` sleep for up to 10 s.
   - It breaks a lock only when the recorded owner PID is dead or its start time differs. That is a filesystem cleanup; no process is ever signalled.
   - JSONL appends are a single `writeSync` on an `O_APPEND` descriptor. Records are a few KB at most, because `matched_text` is capped at 400.
   - Consequence: these locks do not interoperate with the Python `flock`. Do not run both launchers on one state directory.
9. **Regex dialect.** `[limits]` values are ECMAScript regexes compiled with `new RegExp(rx, 'i')`. A non-string or Python-only syntax such as `(?P<n>…)` is rejected at load with exit 2. The three shipped regexes compile unchanged. `parse_reset`'s own patterns are ported by hand.
10. **JSON byte format.** `src/launcher/state/pyjson.ts` reproduces Python's `json.dumps`:
    - sorted keys where Python used `sort_keys`, and insertion order where it did not (`rotation.json`)
    - `", "` and `": "` separators, with `indent=2` for the dry run
    - `ensure_ascii` escaping
    - `duration_s` always written with a decimal point

    All logs, cooldown files and dry-run output keep Python's shape.
11. **Deviations from Python.**
    1. `CLAUDE_CODE_OAUTH_TOKEN` is also scrubbed for **codex**, at your request. The agy list stays exactly Python's.
    2. A mandatory process-safety rule is appended to every `prompt.md`, even when `prompt_footer` is overridden or empty. The proposed constant `PROCESS_SAFETY_RULE` reads: "never run pkill, killall or any pattern-based kill; never signal a process, process group or tmux session you did not start; stop only PIDs or process groups you recorded when you started them."
    3. grok and opencode are denied at load, in the shipped file and in any override, in alias names, `cli`, `model`, seat values and `extra` flags. Model-selecting `extra` flags are also rejected: claude `--model`, `--model=*`, `--fallback-model`; codex `-m`, `--model`, `-p`, `--profile`, `-c model=…`, `-c model_provider=…`, `-c profile=…`; agy `--model`, `--model=*`.
    4. `--run-id` must match `^[A-Za-z0-9_-]{1,64}$`. In Python it is joined unchecked into `state/runs/<id>` and into tmux names, which allows path traversal.
    5. No argparse prefix abbreviations (`--rep`). Exact flags and `--flag=value` are accepted.
    6. `--version` is added.
    7. The inner tmux command is `process.execPath <entry file>`.
12. **Faithful subtleties kept on purpose.**
    - `AGENT_RUN_EXPECTED_SECONDS` uses round-half-even, like Python `round`.
    - Other integers truncate, like `int()`.
    - Invalid calendar dates such as Feb 29 rolled into a non-leap year fall through to the next parse branch instead of rolling over the way `Date.UTC` does.
    - A missing time-zone name means the **current fixed local offset**, matching `datetime.now().astimezone().tzinfo`. An unknown zone falls back to UTC.
    - An `EACCES` spawn failure is an internal error (exit 1); only `ENOENT` counts as `missing`, as in Python.
13. **Signals.** Listeners on SIGTERM, SIGHUP and SIGINT go in at the same point as Python (`execute`, after `prepare`). The first signal sets `terminating` and aborts the run's `AbortController`. Later signals are ignored. Because escalation is async and the listener stays installed, a second SIGTERM cannot cut the escalation short, which is the same effect as Python's `pthread_sigmask`.

## 3. Interfaces, state ownership and flow

**Public `./launcher` export (`src/launcher/index.ts`, types first):**

```ts
export const LAUNCHER_EXIT: { done: 0; stop: 1; usage: 2; blocked: 75; privacy: 78; timeout: 124; terminated: 143 };
export type LauncherCli = 'claude' | 'codex' | 'agy';
export type SeatName = 'opus' | 'sol' | 'agy';
export type AttemptResult = 'ok' | 'limit' | 'stall' | 'timeout' | 'error' | 'missing';
export type EndMarker = 'DONE' | 'BLOCKED' | 'STOP';
export interface AliasSpec { readonly cli: LauncherCli; readonly model: string }
export interface TaskSpec { readonly order?: readonly string[]; readonly rotate?: readonly string[];
  readonly seats?: Readonly<Partial<Record<SeatName, string>>>; readonly extra?: Readonly<Record<string, readonly string[]>>;
  readonly timeout?: string | number; readonly stall?: string | number; readonly effort?: string;
  readonly skip_permissions?: boolean; readonly avoid_writer?: boolean; readonly failover?: boolean }
export interface RoutingDefaults { timeout?; stall?; heartbeat?; reset_guess?; test_timeout?: number; claude_stream?: boolean; prompt_footer?: string }
export interface RoutingConfig { alias; task; defaults; limits: Partial<Record<LauncherCli, string>>;
  shims: { commands?: readonly string[]; wrap_all?: readonly string[] }; privacy: { allow?: readonly string[] } }
export interface LaunchArguments { task: string; repo: string; promptFile?: string; prompt?: string; out?: string; bot?: string;
  seat?: string; model?: string; cli?: LauncherCli; writer?: string; timeout?: string; stall?: string; routing?: string;
  runId?: string; tmux: boolean; worktree: boolean; wait: boolean; maxWait: string; dryRun: boolean }
export interface DryRunPlan { task; repo; timeout_s; stall_s; failover; candidates: { alias; cli; model; argv; cooldown_until: string | null }[] }
export interface RunRecord { ts; bot; task; cli; alias; model; repo; run_id; attempt; exit_code; duration_s; result: AttemptResult }
export interface LimitRecord { ts; bot; task; cli; model; repo; run_id; exit_code; reset_at; reset_guess; matched_text }
export class LauncherConfigError extends Error {}
export function parseLaunchArguments(argv: readonly string[]): { kind: 'run'; args: LaunchArguments } | { kind: 'help' | 'version' } | { kind: 'usage-error'; message: string };
export function loadRouting(repo: string, routing?: string, env?: NodeJS.ProcessEnv): RoutingConfig;
export function parseReset(text: string, now: Date): Date | null;
export function parseAgyUsage(text: string): Date | null;
export function runAgentRun(argv: readonly string[], env?: NodeJS.ProcessEnv): Promise<number>;
export const AGENT_RUN_VERSION: string;
```

JSON-facing field names stay snake_case, exactly as Python wrote them. Internal modules are exported only to tests, by relative `.ts` path.

**Module layout and ownership**

- `bin/agent-run.ts` (shebang; checks `process.versions.node` is at least 24.22.3, otherwise exit 2)
- `cli/arguments.ts`, `cli/main.ts`
- `config/{toml,schema,families,load,validate,shipped-routing}.ts`
- `routing/candidates.ts`
- `state/{paths,lock,rotation,cooldown,jsonl,pyjson}.ts`. This group owns `<state>/rotation.json` with its lock directory, `cooldown/<cli>.json` with its lock directory, `runs.jsonl` and `limits.jsonl`.
- `limits/{reset,agy-usage,detect}.ts`
- `process/{argv,environment,shims,group,git-digest,attempt}.ts`. This group owns the child process group. It is the only code that signals, and only the recorded `-pgid`.
- `run/{output,prompt,execute,tmux}.ts`. This group owns `<out>`: `prompt.md`, `run.log`, `run.err`, `run.<n>.<alias>.*`, `last.md`, `STATUS.md`, `.end`, `shims/`, `worktree/`.

**Flow (identical to Python)**

1. Parse arguments.
2. `prepare`: load routing and overrides, then validate; resolve timeout and stall; read the prompt; compute candidates with counter 0; resolve the run ID and out directory. A `ConfigError` here writes `.end` only when `--out` was given.
3. If `--dry-run`, print the plan and stop. Otherwise, if `--tmux`, start the detached session and stop.
4. `execute`:
   - Clean the out directory, write `prompt.md` (footer plus the process-safety rule), create the shims, optionally add a worktree, and write STATUS.md (`starting`).
   - If privacy leaves no candidate: exit 78.
   - Cooldown wait loop: if every candidate is cooling, exit 75 with `--no-wait` or when the wait would pass `--max-wait`; otherwise wait.
   - Advance the rotation counter.
   - Attempt loop: spawn with `detached: true` (setsid), stdio as file descriptors. Watch the deadline, log and stderr sizes, `/proc` group CPU, the git digest every `AGENT_RUN_GIT_POLL_SECONDS`, and the heartbeat. Then reap the group: SIGTERM, wait 5 s (2 s if the leader already exited), then SIGKILL.
   - Classify the attempt, append to the JSONL logs, copy the per-attempt files, and handle limit, cooldown and failover.
   - Write `.end` and STATUS.md.

**Error contract.** `.end` line 1 is `EXIT=<rc> CLI=<cli|-> MODEL=<id|->`. Line 2 is `DONE`, `BLOCKED` or `STOP`. An optional line 3 is `reset_at=…` or `reason=…`, with Python `splitlines` semantics collapsed to spaces. The exit codes and every `reason=` and `agent-run: …` string are copied verbatim from :931-1034 and :1105-1114. No environment value is ever printed.

## 4. Shared-file edits

| File | Change |
|---|---|
| `tsconfig.json` | Insert `"rewriteRelativeImportExtensions": true,` after :15. |
| `package.json` | Insert `"bin": { "agent-run": "./dist/launcher/bin/agent-run.js" },` after :9. Insert the `"./launcher"` export (`types` `./dist/launcher/index.d.ts`, `import` `./dist/launcher/index.js`) before the export map closes at :59. Add scripts `test:launcher` (tripwire, `--test-concurrency=4`, `tests/launcher/*.test.mjs`), `build:agent-run-release` (`node scripts/agent-run/bundle.mjs`) and `sync:agent-run-routing`. Add exact devDependencies `esbuild` 0.28.2 and `smol-toml` 1.9.1. `files` (:66-73) and `verify` (:84) are unchanged: `npm test` and `tsc` already cover the launcher. |
| `package-lock.json` | Regenerated by `npm install` for the two devDependencies only. |
| `scripts/verify-package.mjs` | Add the `./launcher` row to the exact export map at :61-74. Assert the `installedManifest.bin` normalization (confirm npm 11's form at implementation). Add `'launcher'` to the directory list at :110. In `runtime.mjs` (:138-172): import `/launcher`, assert no SDK resolves, and run `node_modules/.bin/agent-run --version` and a `--dry-run` with a stub-free routing file. Assert every `dist/launcher/**/*.js` import is `node:` or relative. |
| `tests/package.test.mjs` | After :17, assert `index.js` and `index.d.ts` do not match `/launcher/`. |
| `.github/workflows/ci.yml` | Add `workflow_call:` under `on:` (after :6). Raise verify `timeout-minutes` at :42 from 10 to 15 **only if** the measured suite needs it. |
| `.gitignore` | Add `.release/` (the bundle staging directory). |
| Docs (exact edits in §8) | `boundaries.md` :6, :38 and a new row after :79; `host-adapter-contract.md` :3 and :5; README :7, after :56, :119-127, :141-147; `reference.md` after :11 and in the development notes. |

**Untouched:** `src/index.ts`, `src/core/**`, every adapter, `spikes/**`, `docs/architecture/frontend-restore.md`, and anything on #85/frontend-restore or feat/live-voice.

**New paths:** `src/launcher/**`, `tests/launcher/**`, `distribution/agent-run/**`, `scripts/agent-run/**`, `.github/workflows/release.yml`, `docs/launcher/{agent-run,release}.md`, `docs/qualification/agent-run-live.md`.

## 5. Work order

Branch `feat/agent-run-launcher` from `origin/main`. Each step is one commit.

The per-commit gate, as separate commands:
- `npm run lint`
- `npm run check`
- `npm run test:launcher`

Subagents or worktrees that write code must not run tests while others are still writing.

0. **Grounding spikes (no commit).** In `mktemp -d` fixtures: TypeScript 7.0.2 with `rewriteRelativeImportExtensions` and two `.ts`-importing files; Node 24.22.3 running them by type stripping; `npm i esbuild@0.28.2` on aarch64; `Intl` named-zone offsets. Choose the decision-2 fallback if the first fails.
1. **API types and CLI flags.**
   - Code: `types.ts`, `cli/arguments.ts` (`node:util` `parseArgs` with tokens, so `--wait`/`--no-wait` is last-wins and `--brief` aliases `--prompt-file`), `version.ts`, an `index.ts` barrel, a `bin` stub with `--help` and `--version`, plus the tsconfig line, package.json export/bin and verify-package export map.
   - Tests: argument parsing, version parity, and the boundary scan (launcher imports only `node:` and relative modules; `src/index.ts` and `src/core` never import the launcher).
   - Also adds `tests/launcher/python-parity.json` (84 `Class.method` names) and `parity.test.mjs`, which requires each name exactly once as a test title of the form `python: <method>`.
2. **TOML parser and config.** `toml.ts`, `schema.ts` (KNOWN_KEYS), `families.ts` (FAMILY, SEAT_CLI, SEAT_MODEL, the deny scan), `load.ts` (repo root, root then cwd overrides, per-key merge, privacy narrowing), `validate.ts`, `distribution/agent-run/routing.toml`, `shipped-routing.ts` and the sync script. Unit tests include the smol-toml differential corpus.
3. **Candidates and dry run.** `candidates.ts` (rotation, seats, writer, `--cli`, privacy), `argv.ts`, `pyjson.ts`, the dry-run path in `main.ts`, and `prepare`. The ported dry-run-only tests go green.
4. **State.** `lock.ts`, `rotation.ts`, `cooldown.ts` (never shortens), `jsonl.ts`, `paths.ts`.
5. **Limits.** `reset.ts` with all of Python's branches and the zone handling, `agy-usage.ts`, and `detect.ts` (last 1 MiB of stderr; stdout tail of 16 KiB for claude, 2 KiB for codex, 4 KiB for agy).
   - Optional local cross-check: run the spec's `parse_reset` with `python3 -I` against a generated corpus and diff. The spec is never copied into the repo.
6. **Process control.** `environment.ts` (scrub per CLI plus the codex token; markers; APM false; shim PATH), `shims.ts` (Python's `SHIM_SCRIPT` byte for byte; owned-file guards), `group.ts` (`process.kill(-pgid, 0)` liveness, `/proc` ticks, TERM→KILL escalation), `git-digest.ts` (async `execFile` with a 20 s timeout; `-z -uall`; capped at 5,000 entries; skip-prefix and worktree rule), `attempt.ts`.
7. **Run loop and outputs.** `output.ts` (atomic write, tail, STATUS.md, `.end`), `prompt.ts` (footer plus `PROCESS_SAFETY_RULE`), `execute.ts` (cleanup, worktree, privacy 78, wait loop, rotation advance, failover, reserved exits `{2, 75, 78, 124, 143}` mapped to 1 with `cli_exit=`, 128+N, signals → 143, internal error).
8. **tmux.** `tmux.ts`: arguments checked first, name `agentrun-<slug(repo)>-<slug(task)>-<run_id>` with dots replaced, a Python-`shlex.quote`-compatible quoter, the env pair list from :1059-1061 plus the resolved `AGENT_RUN_STATE_DIR`, stale `.end` cleared, an absolute routing path, and JSON on stdout. It never lists, attaches to or kills any session.
9. **Distribution.**
   - `distribution/agent-run/shims/agy` (verbatim), `codex/{sol,astra}.config.toml` (verbatim).
   - `link.sh`: a port of `install-agent-run.sh` that links into the routing path from decision 7, `<runtime-home>/.local/shims/agy`, `${CODEX_HOME:-<runtime-home>/.codex}/*.config.toml` and `<runtime-home>/.local/bin/agent-run`. It takes `--dry-run` and an opt-in `--set-codex-default`. The env var `AGENT_RUN_LINK_ROOT` sets the link target; `AGENT_RUN_LINK_OWNER` sets the containment root.
   - `install.sh`: the release installer.
   - `manifest.mjs`, `scripts/agent-run/bundle.mjs` (esbuild, then a staged tree, then a deterministic tarball), `scripts/agent-run/live-check.mjs`.
10. **Release workflow and CI.** `ci.yml` gets `workflow_call:`; add `release.yml` (§7).
11. **Docs** (§8), then the full gate (§6), the review gauntlet (§9), and a draft PR when you ask for it.

Steps 2–8 are coupled at the config and state boundaries, so do them in order. Distribution and docs (9, 11) can run in parallel with 6–8.

## 6. Tests

**The 84 ported tests.** Each Python class becomes one `tests/launcher/<class>.test.mjs` file:

| File | Python class | Count |
|---|---|---|
| `routing-file.test.mjs` | RoutingFile | 3 |
| `commands.test.mjs` | Commands | 5 |
| `rotation.test.mjs` | Rotation | 2 |
| `failover.test.mjs` | Failover | 10 |
| `watchdogs.test.mjs` | Watchdogs | 5 |
| `environment.test.mjs` | Environment | 4 |
| `tmux.test.mjs` | Tmux | 2 |
| `parsing.test.mjs` | Parsing | 4 |
| `teardown.test.mjs` | Teardown | 6 |
| `progress.test.mjs` | Progress | 4 |
| `limit-detection.test.mjs` | LimitDetection | 5 |
| `guards.test.mjs` | Guards | 9 |
| `pass-two.test.mjs` | PassTwo | 16 |
| `installer.test.mjs` | Installer | 6 |
| `agy-shim.test.mjs` | AgyShim | 3 |

- `tests/launcher/support/sandbox.mjs` ports `Sandbox`: the same `STUB` and `TMUX_STUB` shell text, `mkdtemp` directories, a `git init`, and the same env (`TZ=UTC`, poll 0.2 s, git poll 1 s).
- The CLI under test is `process.execPath` with `src/launcher/bin/agent-run.ts`, or `$AGENT_RUN_BIN` when set (the release build job sets it to the bundle).
- Tests within a file run sequentially. Files run in parallel.

Adaptations, all recorded in `python-parity.json`:
- The installer asserts links to the fixture install root, not to the checkout script.
- The routing link path is the XDG path from decision 7.
- `test_cpu_work_counts_as_progress` uses a `node -e` busy loop instead of `sys.executable`.
- The `Parsing` `TZ` setup becomes a per-test env, because Node reads `TZ` at start.

**Cleanup rule.** Cleanup only ever signals PIDs that a stub wrote to its own scratch file, and only if they are still alive. There is no pattern-based kill anywhere.

**Additions** (`tests/launcher/ts-additions.test.mjs`, `toml.test.mjs`, `bundle.test.mjs`, `release.test.mjs`):

1. codex children have `CLAUDE_CODE_OAUTH_TOKEN` unset; agy keeps exactly Python's scrub list.
2. grok and opencode are rejected in an alias, model, seat or `extra`, including through an override. Model-selecting `extra` flags are rejected.
3. The process-safety rule is present with the default footer, an overridden footer and `prompt_footer = ""`.
4. Bad `--run-id` values (`../x`, `a:b`, an empty string) exit 2 and nothing is created outside the out directory.
5. TOML: valid and invalid differential corpus against smol-toml; a datetime value is rejected with the file name.
6. Python JSON byte format for runs, limits, cooldown and the dry run.
7. Round-half-even for `EXPECTED_SECONDS`.
8. Four concurrent launches give exactly four distinct rotation increments. A stale lock whose recorded owner is dead is recovered.
9. Named-zone daylight saving (`America/New_York` in July and December), an invalid zone falls back to UTC, and the fixed local offset applies with `TZ=Asia/Kolkata`.
10. Invalid dates fall through without rolling over.
11. `--help` exits 0 and `--version` prints the version. An unknown flag or an abbreviation exits 2 and writes no `.end`.
12. Secret sentinel values in the env appear in no stdout, stderr, `.end`, STATUS.md, `*.jsonl`, dry-run or tmux output.
13. Python-only regex syntax in `[limits]` exits 2.
14. A repo name with dots or spaces still yields a valid tmux name.
15. Bundle: esbuild builds into `mkdtemp`; `--version` and one stub failover run pass; the bundle has no `import` of a package.
16. Node below 24.22.3 is refused (tested by calling the guard directly).
17. Installer and manifest over `file://` fixtures: schema, tag/version mismatch, wrong URL, bad digest, a relative install directory, Node too old, an atomic switch of `current`, and an idempotent re-run.
18. Shell syntax via `sh -n` on every distribution script. `shellcheck` runs in CI only, because it is not installed locally.

**Full local gate** (the components of `npm run verify`, so `jobs <= 4` holds), run as separate checked commands:
1. `npm ci`
2. `npm run lint`
3. `npm run check`
4. `node --import ./tests/support/native-sdk-tripwire.mjs --test --test-concurrency=4 "tests/**/*.test.mjs"`
5. `npm run build`
6. `npm run verify:package`
7. `npm run test:codex-guarded`
8. `npm run verify:agui`
9. `npm run verify:compiler`

The Docker gates are not needed, because no native or Codex fixture code changes. Remove any untracked generated files before committing.

## 7. Release and installation

**Version:** the first release is `0.1.0`. Bump with `npm version 0.1.0 --no-git-tag-version`, update `version.ts`, and update README :7 and :121 and `reference.md:6`. Merge through a normal PR. `src/observability/types.ts:106` is left alone and listed as an open question.

**Assets** (fixed names, so `latest/download/…` URLs work):
- `agent-run.tar.gz` contains `agent-run/{VERSION, LICENSE, bin/agent-run (the bundle, mode 0755), share/agent-run/{routing.toml, shims/agy, codex/sol.config.toml, codex/astra.config.toml, link.sh}}`. It is built deterministically with `tar --sort=name --mtime=@$SOURCE_DATE_EPOCH --owner=0 --group=0 --numeric-owner` and `gzip -n`.
- `agent-run-manifest.json`
- `agent-run-install.sh`

**Manifest schema 1.** `distribution/agent-run/manifest.mjs` writes `JSON.stringify(m, null, 2) + "\n"` and refuses any string containing `"` or a newline:

```json
{
  "schema": 1,
  "version": "0.1.0",
  "tag": "v0.1.0",
  "node_min": "24.22.3",
  "assets": {
    "node": "https://github.com/operatorworks/switchboard/releases/download/v0.1.0/agent-run.tar.gz"
  },
  "sha256": {
    "node": "<64 lowercase hex>"
  }
}
```

**Installer.** `install.sh` is POSIX sh with `set -eu`, ported from the bn installer: `fetch` (https-only redirects, timeouts), `awk` field parsing, three hash tools, tag validation.

- Environment: `AGENT_RUN_RELEASE_BASE_URL` (https or file), `AGENT_RUN_INSTALL_DIR` (default `${XDG_DATA_HOME:-<runtime-home>/.local/share}/agent-run`), `AGENT_RUN_INSTALL_VERSION` (`vX.Y.Z`, default latest).
- Requires `node` at least `node_min`.
- Downloads to a `mktemp` file inside the install dir and checks the digest.
- Extracts to `versions/vX.Y.Z.tmp`, renames it to `versions/vX.Y.Z`, and probes `bin/agent-run --version` with `timeout 10` when available, expecting `agent-run vX.Y.Z`.
- Atomically switches `current`, using `node -e` `renameSync` because `mv -T` is not POSIX.
- Runs `current/share/agent-run/link.sh`, forwarding `--set-codex-default`. Setting `AGENT_RUN_INSTALL_NO_LINK=1` skips the link step.
- Never edits shell rc files. Rollback is `AGENT_RUN_INSTALL_VERSION=<older tag>`.

**`.github/workflows/release.yml`**
- Triggers: a pushed tag matching `v[0-9]+.[0-9]+.[0-9]+`, or `workflow_dispatch` with input `version` (default `v0.0.0`), which is a dry run.
- Permissions: `contents: read` at workflow level; `write` only on publish and promote.
- Concurrency group: `release`, or `release-dry-<ref>` for dry runs.
- Actions are pinned to the commit SHAs already used in `ci.yml` (checkout `d23441a4…`, setup-node `24997072…`). The `upload-artifact` and `download-artifact` SHAs are resolved at implementation with `gh api repos/actions/<name>/git/ref/tags/<tag>` and written down.
- Node comes from `npx --yes --package=node@24.22.3 --package=npm@11.19.1`.

| Job | Runs on | Does |
|---|---|---|
| `validate` (tag only) | ubuntu-24.04 | Annotated tag, on `origin/main`, `v$(node -p "require('./package.json').version")` equals the tag, `version.ts` equals it, no published release for the tag, and the version is highest (beans' `NO_NEWER_RELEASE` filter). |
| `ci` | — | `uses: ./.github/workflows/ci.yml` (needs `workflow_call`). The called workflow's concurrency key resolves to `release-<ref>`, which is distinct from the caller's group. |
| `build` | ubuntu-24.04 and ubuntu-24.04-arm | `npm ci`, `npm run build:agent-run-release`, `--version` must print `agent-run $TAG`, the launcher suite with `AGENT_RUN_BIN=<bundle>`, `shellcheck` on the distribution scripts, and installer tests over `file://`. The bundle is uploaded from x64 only; arm64 just checks that its build is byte-identical. |
| `package` | ubuntu-24.04 | Manifest, plus asserts on origin and URL equality and that every digest re-hashes correctly. |
| `publish` (tag) | ubuntu-24.04 | Delete a stale draft, create a draft prerelease with `--verify-tag`, upload the 3 assets, check the asset list exactly, then publish as a prerelease with `--latest=false`. |
| `smoke` (tag) | ubuntu-24.04 and ubuntu-24.04-arm | Pinned HTTPS install into `$RUNNER_TEMP`, `--version`, a dry run, and a **stub failover** (PATH stubs in `$RUNNER_TEMP`: codex prints `usage limit … try again at 2099-01-01T00:00:00Z` and exits 1; agy prints ok). Asserts `.end` is `EXIT=0 CLI=agy MODEL=gemini-4-neon-high` / `DONE` and that `limits.jsonl` has one row. |
| `promote` (tag) | ubuntu-24.04 | No newer release, mark latest, install through `latest/download/agent-run-install.sh` with up to 12 retries, and check the version. |

macOS is out of scope; the launcher depends on `/proc`, `setsid` and GNU `timeout --foreground`.

**Future tag commands** (not now; only after the version-bump PR is merged, a green dry run via `gh workflow run release.yml -f version=v0.0.0`, and your explicit approval of the version and SHA). Run them as separate commands:
1. `git fetch origin main`
2. `git tag -a v0.1.0 -m "agent-run v0.1.0" <merged-main-sha>`
3. `git push origin v0.1.0`

## 8. Docs

- **`boundaries.md`.** At :6 add: "`./launcher` (the `agent-run` bin) is a standalone CLI launcher. It has no runtime dependencies, and the root, core, testkit and adapters never import it." After :38: "The adapter contract still contains no launcher; the separate `agent-run` CLI launches subscription CLIs as child process groups it owns." After :79, a new row: `src/launcher/` | `./launcher` and the `agent-run` bin | may import only `node:` builtins and its own modules; never imported by `src/index.ts`, core, the testkit, baseline or adapters; imports no adapter or SDK.
- **`host-adapter-contract.md`.** :3 becomes "…and contains no launcher. The standalone `agent-run` CLI (`./launcher`) is outside this contract; no adapter uses it." :5 becomes "The host owns the store, retry, approval policy, and the launcher it hands to an adapter."
- **README.** :7 mentions the `agent-run` CLI. A new row after :56: `/launcher` + `agent-run` bin | launch one task on the routed CLI with failover | none. :119-127 gets an "agent-run is unqualified against live CLIs until `docs/qualification/agent-run-live.md` records a run" bullet. :141-147 gets `npm run test:launcher` and the release/install pointers.
- **`reference.md`.** After :11, the `./launcher` summary. In the development notes, test, bundle and release lines.
- **`docs/launcher/agent-run.md`.** A sanitized port of the README-dotfiles agent-run section: routing table, hard rules, what every run does, outputs, exit codes, logs, the process-safety rule, and the deviations in decision 11.
- **`docs/launcher/release.md`.** Release checklist, recovery (bn's rules: failed versions are spent; tags are never moved), dry run, rollback.
- **Defaults and open questions** (each documented with its default):
  1. Should agy also drop `CLAUDE_CODE_OAUTH_TOKEN`? Default: no, per your instruction.
  2. The prompt footer's `timeout 900` puts tests in their own process group outside teardown (a Python known gap). Default: keep the footer text.
  3. The legacy `<runtime-home>/.config/spark-agents/routing.toml` is not read. Default: `link.sh` prints a migration note if it exists.
  4. Should `instrumentationScope` follow the package version? Default: unchanged.
  5. macOS support. Default: none.
  6. The codex and agy limit wording is unverified. Default: tune `[limits]` after the first rows land in `limits.jsonl`.

## 9. Live proof, review, CI

**Gated live commands.** These need your explicit per-run approval because they spend subscription turns. `scripts/agent-run/live-check.mjs` prints this plan by default, and runs only with `AGENT_RUN_LIVE=1 AGENT_RUN_LIVE_CLIS=claude,codex,agy`:

```sh
lab=$(mktemp -d); git init -q "$lab/repo"
printf 'Reply with exactly READY. Do not run any command.\n' > "$lab/p.md"
AGENT_RUN_STATE_DIR="$lab/state" agent-run design --repo "$lab/repo" --prompt-file "$lab/p.md" --model fable --timeout 5m --stall 4m --no-wait --out "$lab/fable"
AGENT_RUN_STATE_DIR="$lab/state" agent-run fix --repo "$lab/repo" --prompt-file "$lab/p.md" --model sol --timeout 5m --stall 4m --no-wait --out "$lab/sol"
AGENT_RUN_STATE_DIR="$lab/state" agent-run fix --repo "$lab/repo" --prompt-file "$lab/p.md" --model neon --timeout 5m --stall 4m --no-wait --out "$lab/neon"
AGENT_RUN_STATE_DIR="$lab/state" agent-run review --seat opus --repo "$lab/repo" --prompt-file "$lab/p.md" --timeout 5m --no-wait --out "$lab/opus"
head -2 "$lab"/*/.end; cat "$lab/fable/last.md" "$lab/sol/last.md"
```

Record the `.end` lines, the `--version` output of each CLI and the `claude` result-event shape in `docs/qualification/agent-run-live.md`. Do not record secrets, hosts or paths. Failover is proven by stubs (the `Failover` tests and the CI smoke job), never by forcing a real limit.

**Review gauntlet.** The change is large and risky (process killing, env scrubbing, the release pipeline), so it gets two passes (correctness, then maintainability plus a check that each fix holds), each with opus, sol and agy seats and no substitutions.

Every reviewer, helper and subagent packet must carry:
- never `pkill` or `killall` or any pattern kill; signal only PIDs or groups you recorded
- no `sudo`
- never call the real claude, codex or agy; stubs go only in `mktemp -d` directories
- jobs at most 4

Each fix needs a test that fails before it. Re-run the §6 gate after fixes. Run `/review` at commits 3, 7 and 10.

**CI pins.** Node 24.22.3 and npm 11.19.1, actions pinned to SHAs, exact esbuild and smol-toml, Linux runners only. The existing CI picks up the launcher tests through `npm test`; add `workflow_call` and keep cancel-superseded.

## 10. Risks and rollback

| Risk | Mitigation |
|---|---|
| TS 7 rejects `.ts` imports under the flag | Step-0 spike; temp-build fallback. |
| Timing tests flake under parallel files | Python's timing margins, files sequential inside, `--test-concurrency=4`. Measure the verify job before raising its timeout. |
| Node's async signal handling differs from `sigmask` | The second-SIGTERM and SIGHUP tests; listeners never removed while escalating. |
| No lock interop with Python | Documented: one launcher per state dir; the installer replaces the bin link. |
| Hand-written TOML parser | Strict, rejects datetimes, differential oracle. |
| Truncated stdout when the process exits | Use `process.exitCode`, never `process.exit` after writes. |
| Shared `v*` tag namespace with any future library release | Documented in `docs/launcher/release.md`. |
| Public repo | A test greps committed launcher, distribution and docs files for an absolute home path, `<home-prefix>` or `<home-prefix>`, and for usernames or hostnames from a denylist read from the environment at test time, so the denylist itself is never committed. |

**Rollback.** Additions are isolated in new subtrees. Revert in this order:
1. the docs commit
2. the release workflow and the `ci.yml` `workflow_call` line
3. `git rm -r src/launcher tests/launcher distribution/agent-run scripts/agent-run docs/launcher` and the qualification doc
4. revert the enumerated lines in `tsconfig.json:15+`, `package.json` (bin, export, scripts, devDependencies), `package-lock.json`, `verify-package.mjs` (:61-74, :110, runtime block), `tests/package.test.mjs:17+` and `.gitignore`

Core, adapters and existing tests are never modified, so the subtree removal plus those line reverts restore f64caeb behaviour. Installed users roll back with `AGENT_RUN_INSTALL_VERSION=<older>`; pre-release, they remove `$AGENT_RUN_INSTALL_DIR` and the four symlinks `link.sh` reports.

## 11. Tradeoffs and alternative

- **Chosen:** in-package TypeScript, a hand-written TOML parser with a dev oracle, and an esbuild bundle as the release asset. This fits the zero-dependency, pinned, `node:test` conventions and gives you one artifact plus a SHA manifest.
- **Viable alternative:** build the launcher as a separate tsconfig project (`launcher/tsconfig.json`, `rootDir src/launcher`, like `adapters/*/tsconfig.json`), with `allowImportingTsExtensions` and `emitDeclarationOnly` for checking, and let esbuild produce both `dist/launcher` and the bundle, with the root `tsconfig.json` excluding `src/launcher/**`.
  - Gain: the root compiler options are untouched.
  - Cost: a second build path, `check:launcher` and `build:launcher` scripts, and declarations would have to come from a separate `tsc --emitDeclarationOnly` pass.
  - Take it if the step-0 spike shows `rewriteRelativeImportExtensions` is unusable on TS 7.0.2.
