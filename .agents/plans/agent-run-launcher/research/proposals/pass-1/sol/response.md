# Proposal for `agent-run` in Switchboard

**Base:** `operatorworks/switchboard` `origin/main` at `f64caeb3bad065e25ce322b64818c8499a8a93bd`, on `plan/agent-run-launcher`. The worktree is clean. This is a planning-only proposal. I read the named Python launcher, all 84 test methods, routing, both Codex profiles, both shell scripts, and the four accompanying documents. I also read the four release reference files from the clean Beans checkout at `c9bc865aca18f077205077b2c35120025403b43e`. No implementation, builds, model calls, review panels, PRs, or tags were run or created.

**Application context:** `has_active_users=false`, `backward_compatibility_required=false`, `feature_flags=not-appropriate`. The 84-test behavioral contract still applies. All launcher interfaces and paths below are proposed.

## 1. Define the CLI and TypeScript surface

Add `src/launcher/`, the explicit `@operatorworks/switchboard/launcher` export, and the `agent-run` bin. The CLI, API, and distribution use the same launcher implementation. The launcher owns local subscription CLI processes and its run files. Host adapters continue to use the process supplied through their own host contract.

Preserve the parser contract in `../spec/scripts/agent-run:1073–1118`:

| Input | Contract |
|---|---|
| `<task> --repo <dir>` | Required. Task names come from resolved routing. `--repo` is also the initial working directory. |
| `--prompt-file <file>`, `--brief <file>`, `--prompt <text>` | File and brief are synonyms. File wins over inline text. Require nonblank content. |
| `--seat opus\|sol\|agy`, `--model <alias>`, `--cli claude\|codex\|agy`, `--writer <alias>` | Fixed seat or model pin, CLI filtering, and writer-family exclusion as configured. |
| `--timeout <duration>`, `--stall <duration>`, `--max-wait <duration>`, `--wait`, `--no-wait` | Positive timeout and stall. Max wait allows zero, defaults to `6h`, and applies to the default pre-run wait. Last wait flag wins. |
| `--routing <file>`, `--out <dir>`, `--bot <name>`, `--worktree` | Resolve filesystem inputs before dispatch. Worktree runs use a detached checkout at `<out>/worktree`. |
| `--tmux`, `--dry-run`, hidden `--run-id <id>` | Foreground by default. Dry run takes precedence over tmux. The hidden ID carries the same run identity inside tmux. |
| `-h`, `--help`, proposed `--version` | Help and version work without routing, Git, CLI credentials, or a repo argument. Version prints `agent-run vX.Y.Z`. |

Use explicit long-option parsing with `--flag=value` support. Cover both parser errors and post-parse validation errors with an exit-2 `.end` when a valid explicit `--out` can be recovered. The Python parser exits before its `.end` handler for some malformed argv. This closes that gap. Dry runs leave the output directory alone.

Proposed public surface:

```ts
export type LauncherCli = 'claude' | 'codex' | 'agy';
export type LauncherSeat = 'opus' | 'sol' | 'agy';
export type LauncherPrompt =
  | { readonly kind: 'file'; readonly path: string }
  | { readonly kind: 'inline'; readonly text: string };

export interface LauncherRequest {
  readonly task: string;
  readonly repo: string;
  readonly prompt: LauncherPrompt;
  readonly routing?: string;
  readonly out?: string;
  readonly bot?: string;
  readonly selection?: {
    readonly seat?: LauncherSeat;
    readonly model?: string;
    readonly cli?: LauncherCli;
    readonly writer?: string;
  };
  readonly timeout?: string | number;
  readonly stall?: string | number;
  readonly wait?: boolean;
  readonly maxWait?: string | number;
  readonly worktree?: boolean;
}

export function planLauncherRun(
  request: LauncherRequest,
  options?: LauncherOptions,
): Promise<LauncherPlan>;

export function runLauncher(
  request: LauncherRequest,
  options?: LauncherOptions,
): Promise<LauncherResult>;
```

`LauncherOptions` carries an optional `AbortSignal` and explicit environment snapshot. `LauncherPlan` exposes the Python dry-run keys `task`, `repo`, `timeout_s`, `stall_s`, `failover`, `candidates`, with each candidate carrying `alias`, `cli`, `model`, `argv`, and nullable `cooldown_until`. `LauncherResult` carries run identity and output path when available, the numeric exit code, terminal marker, and a typed reason with optional CLI exit or reset time. Expected validation and launch failures have structured diagnostics with fixed safe messages. The CLI alone handles argv, stdout formatting, process signals, and tmux. Importing the API has no side effects.

Proposed ownership within `src/launcher/`:

| Area | Owns |
|---|---|
| `config.ts`, `routing.ts` | Parse and validate each TOML layer, resolve aliases and seats, and calculate candidates. |
| `commands.ts`, `shims.ts` | Build argv, prompt transport, child environment, and test shims. |
| `limits.ts`, `state.ts` | Match limit evidence, resolve reset instants, and serialize shared rotation, cooldown and JSONL updates. |
| `process.ts`, `artifacts.ts` | Own child groups and watchdogs, and write run-local output and completion evidence. |
| `run.ts`, `cli.ts`, `tmux.ts`, `index.ts` | Sequence a run, handle CLI and tmux entry, and expose the public API. |

Use launcher-local types and Node built-ins. Core event streams carry typed observer events. The launcher needs subprocess capture with file backpressure and a bounded diagnostic tail, so those streams add little here. Core safe diagnostics suppress native payloads in full. Launcher diagnostics need file and key context and an explicitly redacted limit excerpt. Keep that logic local as well. Evidence is in `src/core/diagnostics.ts` and `docs/architecture/boundaries.md:357–370`.

## 2. Resolve routing before launching anything

Use the shipped TOML as the default source of truth. Precedence is `--routing`, `AGENT_RUN_ROUTING`, the runtime home’s `.config/spark-agents/routing.toml`, then the bundled default. Resolve the canonical Git root and the requested repo directory. Load each distinct `.agents/routing.toml` once, root first and requested subdirectory second. A non-Git directory is supported. If Git cannot resolve an apparent checkout, fail before dispatch so nested runs cannot bypass a root privacy rule.

Validate each input layer as a partial schema, then validate the merged references. Record the source file and key for errors. Allow only `alias`, `task`, `defaults`, `limits`, `shims`, and `privacy` at top level, and the keys in the Python `KNOWN_KEYS` tables. Merge alias fields, task fields, and `extra` and `seats` by nested key. Lists replace lists. Validate scalar types, finite durations, boolean settings, lists, shim names, referenced aliases, limit regexes, and rotation membership. An override that removes a rotated alias from `order` must supply a new `rotate` or `rotate = []`. Use own-key maps and reject prototype-sensitive keys, control characters, and identifiers capable of escaping artifact paths.

Enforce the three CLI families in every layer, including partial overrides and `limits` CLI keys. The family patterns come from `../spec/scripts/agent-run:36–44`. Reject `grok` and `opencode` at load. Fixed seats also check the model family within the CLI, so `sol` cannot resolve to Astra and `opus` cannot resolve to Fable. Validate `extra` by CLI with a small allowlist covering shipped flags, the tested `--effort` override, and explicitly supported session flags. Reserve model selection, alternate provider or login settings, arbitrary config injection, and prompt transport for the launcher. This tightens the Python `extra` escape hatch, which can otherwise undercut the family and subscription rules.

Use the Python root/subdirectory privacy intersection. A candidate matches an allowed alias or CLI, `none` denies all, and a disjoint root/subdirectory intersection denies all. Preserve the base config’s default-versus-root override behavior. A requested subdirectory can only narrow the effective root policy, including when the root inherits a base allowlist. Apply writer and CLI filters before privacy. A flag-filtered empty list is usage exit `2`. A privacy-filtered empty list is `BLOCKED` exit `78`, with no model call. Dry-run JSON can report an empty privacy-filtered list.

The shipped defaults come from `../spec/config/spark-agents/routing.toml:9–125`:

| Task | Candidate order and special behavior | Timeout |
|---|---|---:|
| `research` | Astra, Fable, Neon. Astra gets `web_search=live`. Fable gets the read-only tool list and omits permission bypass. | 45m |
| `cross-review` | Same order and flags. `--writer` removes the writer’s entire CLI family. | 45m |
| `design` | Fable, Astra, Neon | 45m |
| `implement`, `fix` | Sol and Neon rotate independently per task. Astra follows the rotating pair. | 90m, 60m |
| `test-gen` | Sonnet, Sol, Neon | 30m |
| `bulk-audit` | Sol, Neon, Sonnet | 60m |
| `write` | Neon and Fable rotate. Astra follows. | 45m |
| `review` | Opus, Sol or Neon as selected by `--seat opus`, `sol` or `agy`. One fixed model per seat. | 10m |

Keep the default timeout `60m`, stall `20m`, review stall `10m`, heartbeat `30s`, reset guess `1h`, test timeout `900s`, and Claude stream mode on. The explicit timeout and stall flags win over task settings, which win over defaults. A model pin or fixed seat makes a single-candidate run. `failover = false` for an ordered task stops after the first **available** candidate, matching Python’s selection when the first configured alias is cooling. Peek at rotation on dry run. Advance exactly once when a valid unpinned rotating run is ready to attempt, after setup, privacy, and the initial cooldown wait.

## 3. Port commands, environment, shims, and tmux

`../spec/scripts/agent-run:479–553` is the argv and scrub reference.

| CLI | Effective argv and input |
|---|---|
| Claude | `claude --model <id> -p` then `--dangerously-skip-permissions` when enabled, `--effort <effort>` when configured, default `--output-format stream-json --verbose`, then validated extras. Send the prepared prompt on stdin. Extract the last valid streamed `result` event to `last.md`. |
| Codex | `codex exec -m <id> --dangerously-bypass-approvals-and-sandbox -c 'forced_login_method="chatgpt"' -C <cwd> -o <out>/last.md`, add `--skip-git-repo-check` when `<cwd>/.git` is absent, optional `-c model_reasoning_effort=<effort>`, extras, then `-`. Send the prepared prompt on stdin. |
| agy | `agy --dangerously-skip-permissions --model <id> --add-dir <cwd> --add-dir <out>`, optional effort, extras, then `-p '<instruction to read prompt.md>'`. Use closed stdin. Keep every flag before `-p`. The default Neon ID is `gemini-4-neon-high`. |

Clone the environment per child and never mutate the parent environment. Scrub the following exact Python names and prefixes, with the requested OAuth strengthening on Codex:

- **Claude:** `CLAUDE_CODE_OAUTH_TOKEN`, `ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN`, `ANTHROPIC_BASE_URL`, `ANTHROPIC_CUSTOM_HEADERS`, `ANTHROPIC_MODEL`, `ANTHROPIC_DEFAULT_OPUS_MODEL`, `CLAUDE_CODE_USE_BEDROCK`, `CLAUDE_CODE_USE_VERTEX`, `CLAUDE_CODE_USE_FOUNDRY`, `CLAUDECODE`.
- **Codex:** `OPENAI_API_KEY`, `OPENAI_BASE_URL`, `CODEX_API_KEY`, `CODEX_THREAD_ID`, `CLAUDE_CODE_OAUTH_TOKEN`.
- **agy:** `AGY_ADC_AUTH`, `GOOGLE_APPLICATION_CREDENTIALS`, `GOOGLE_GEMINI_BASE_URL`, `GOOGLE_VERTEX_BASE_URL`, and the prefixes `GEMINI_`, `GOOGLE_API_`, `GOOGLE_CLOUD_`, `GOOGLE_GENAI_`. Apply the same scrub to `agy usage`.

Set `DD_INSTRUMENT_SERVICE_WITH_APM=false`, `AGENT_RUN=1`, `AGENT_RUN_ID`, `AGENT_RUN_EXPECTED_SECONDS` from the total run timeout rounded as in Python, `AGENT_RUN_TASK`, `AGENT_RUN_CLI`, `AGENT_BOT`, `AGENT_RUN_TEST_TIMEOUT`, and `AGENT_RUN_SHIM_WRAP`. Set `PATH` to `<out>/shims` followed by the inherited PATH. `--bot` wins over `AGENT_BOT`, then `unknown`. Honor `AGENT_RUN_STATE_DIR`, `AGENT_RUN_ROUTING`, `AGENT_RUN_POLL_SECONDS` and `AGENT_RUN_GIT_POLL_SECONDS`. Validate the polling values before spawn.

Port the shell test shim from `../spec/scripts/agent-run:74–112,535–553`. Validate plain command names before touching disk. Deduplicate `commands` and `wrap_all`. Preflight all shim destinations, preserve real files and foreign links, and update only launcher-owned targets. Always wrap `godot`, `pytest`, and configured `py.test`. For cargo, go, npm, yarn, pnpm and bun, recognize the Python test tokens through global options up to `--`, including `cargo +nightly test`, `go -C sub test`, `npm run test`, and `run`/`run-script` with `test:*` and `test-*`. `wrap_all` applies to every invocation of the named command. Resolve the real executable after the shim directory. Use `timeout --foreground -k 10` when available to keep it in the agent group. Preserve the Python pass-through when GNU `timeout` is absent and document that prerequisite for per-command enforcement. The parent watchdog still applies.

Append an invariant process-safety rule to **every generated prompt, reviewer packet, and helper packet**, including the agy prompt argument and tmux handoff:

> Never use `pkill` or `killall`. Signal only PIDs or process groups that you started and recorded. Use an isolated scratch directory for probes. Do not use sudo. Use at most four jobs. Bound tests and builds with foreground timeouts.

Keep optional `prompt_footer` separate from this invariant. The default footer retains the 900-second instruction and tells agents to use foreground `timeout 900`, closing the process-group escape described in `../spec/pr-body.md:141`. Prompts, credentials, raw CLI output and full environments stay out of terminal diagnostics and exported proof.

For `--tmux`, validate first, clear a stale `.end`, stage the private `prompt.in`, and start exactly one `tmux new-session -d -s … -c …` with the isolated name `agentrun-<repo-slug>-<task-slug>-<run-id>`. Resolve paths, including env-provided routing, before handing them over. Re-enter through the exact Node executable and launcher entry. Pass the same run ID, selection, deadlines, wait policy, and worktree flag. Quote the inner POSIX command once and pass only the needed runtime environment entries. The parent prints `{tmux_session, run_id, out}` and returns. The inner run owns `.end`. A new-session failure writes exit `2` when `--out` is known. Validate the hidden ID as a single safe path component. Coordinate reuse of explicit output directories with a launcher-owned lease and a short-lived tmux handoff reservation keyed to the run, so a competing run cannot clear or overwrite active artifacts.

Port `../spec/config/shims/agy` as a separate, opt-in PATH shim. Scan for `--model` or `--model=…` before the first prompt flag, pass through the exact Python subcommand/help/version list including `usage`, `models`, `login` and `update`, and otherwise prepend `--model "${AGY_DEFAULT_MODEL:-gemini-4-neon-high}"`. Resolve the real agy after the shim path. Installation leaves the real agy available for updates.

## 4. Implement run ownership, cooldowns, watchdogs, and output

1. **Prepare.** Resolve routing, prompt, output, deadlines, and filters. For a real run, acquire the output lease, clear prior launcher-owned result artifacts, write the prompt, create shims, and optionally run `git worktree add --detach`. The worktree is retained for inspection. On a reused directory with an existing checkout, surface a usage error and preserve the checkout. Register cancellation before setup that starts children. Keep an explicit output lease independent of the chosen state directory.
2. **Admit.** Resolve state through `AGENT_RUN_STATE_DIR`, otherwise `$XDG_STATE_HOME/agent-run` or the runtime home’s `.local/state/agent-run`. Read cooldown per CLI, shared across aliases and tasks in that state directory. When all candidates are initially cooling, write `waiting-for-reset`, recheck the earliest reset in bounded interruptible intervals, and respect elapsed monotonic max-wait. `--no-wait` or an unaffordable wait ends at `75` with `reset_at`. A pre-run wait does not spend the attempt budget. Start one monotonic budget for the attempt chain after admission.
3. **Attempt.** Start a shell-free detached child and record its PID and process group immediately. Use backpressured log capture with bounded memory, file-backed full transcripts, and bounded tail reads. Watch stdout/stderr byte growth, all processes’ CPU ticks for the group via Linux `/proc`, and the Git fingerprint. Git samples use checkout-root-relative NUL porcelain, `HEAD`, and size plus nanosecond mtime for changed and untracked files, capped at the Python sample bound. Ignore launcher output in the checkout while still counting a worktree nested under `<out>`. Test rename parsing and path-component containment. Keep Git probes and `agy usage` bounded, cancellable, and under explicit child ownership. Poll defaults are 2s for the watchdog and 60s for Git. On platforms without `/proc`, logs and Git remain the progress signals. Node’s detached POSIX spawn creates the process group and session this design requires. [Node child-process documentation](https://nodejs.org/api/child_process.html#optionsdetached)
4. **Reap.** On timeout, stall, launcher signal, or ordinary leader exit with leftovers, use one idempotent teardown path. Send TERM to the recorded group, wait with the Python active/leftover grace periods of 5s/2s, then send KILL if the group remains. Wait for owned child exit and bound the final drain. Repeated signals latch cancellation without interrupting escalation. Drop the recorded identity when teardown completes. If cleanup remains unconfirmed, record `STOP` and suppress failover. The group can only cover descendants that stay in it. A deliberately detached descendant or abrupt launcher SIGKILL remains a documented limitation. Enforce the same ownership rules in the tests and probe helpers.
5. **Classify and persist.** After a nonzero exit, search the final 1 MiB of stderr and the CLI-specific stdout tail, in order, using the configured case-insensitive pattern. Python uses 16 KiB for Claude, 2 KiB for Codex, and 4 KiB for agy. A bare `429` or generic rate-limit noise is insufficient. Keep the bounded surrounding match for reset parsing, and cap the redacted `matched_text` persisted to 400 characters. Scrub known credential values from launcher-controlled captures and diagnostics, including chunk-split values. Keep prompt and transcript files private and treat them as provider-controlled data. A provider can emit sensitive material the launcher has no way to recognize, so proof exports use approved fields and synthetic fixtures.
6. **Resolve the reset.** Parse the first future ISO timestamp with offsets or UTC default, then month/day with optional year, ordinals, local clock and rollover, relative durations, and next occurrence of a time of day. Preserve Python’s timezone fallback, invalid date handling, and skip-past-timestamp behavior. Use strict date component validation and an explicit timezone conversion with DST ambiguity and gap fixtures. If agy has no usable future reset, run `agy usage` with a 10s bound. Read the Gemini tab-separated rows and choose the later reset from exhausted windows. Ignore other model pools and stale dates. Fall back to `reset_guess`, record that it was guessed, and keep the latest outstanding cooldown even if another run reports an earlier one. There are no usage caps, proactive usage calls, or budget throttles.
7. **Route or finish.** Only `limit`, `missing`, and `stall` may fail over when policy allows it. Skip tried aliases and cooling CLIs. Missing executable is an attempt result with CLI exit `127`. A recognized limit on Sol also cools Astra. A successful attempt is `DONE`; an ordinary CLI error or run timeout stops immediately. Exhaustion after attempts returns `75` with the earliest outstanding reset if one exists, or `1` if the remaining evidence is failed attempts. The Python launcher waits only before the first attempt. All attempts share the chosen checkout, so retrying the prompt can encounter changes made by a prior attempt.

For cross-process state, keep the Python JSON and JSONL formats. Use `node:sqlite` local writer transactions as crash-released locks for short synchronous file operations, with bounded busy retry and no lock held over a sleep, model call, or cooldown wait. Use a separate per-output lease for the run lifetime. This avoids a native npm dependency and works on the proposed Linux and macOS targets. Keep the database as coordination state. Rotation and cooldown remain atomically replaced JSON. Append a complete JSONL record under the same shared-state lock and recover only a visibly truncated final line. This serializes mutations among TS processes. It does not share the Python `flock` protocol, so use separate state directories during evaluation and stop the Python writer before a state handoff. Use local storage with supported file locking. [Node 24.22.3 SQLite API](https://github.com/nodejs/node/blob/v24.22.3/doc/api/sqlite.md), [SQLite transaction locking](https://www.sqlite.org/lang_transaction.html)

### File and exit contracts

| Artifact | Contract |
|---|---|
| `<out>/prompt.md`, `prompt.in` | Prepared prompt and, for tmux, its handoff input. Default output is `<state>/runs/<UTC-date-time>-<random>`. |
| `<out>/run.log`, `run.err`, `last.md` | Current attempt’s output. Append `EXIT=<cli-exit> (<cli>)` to `run.log` when a CLI exits. Remove stale `last.md` before each attempt. Codex writes the answer, Claude extracts it when streamed, and agy’s answer is in `run.log`. |
| `<out>/run.<n>.<alias>.log`, `.err`, `.last.md` | Snapshot every attempt’s available artifacts, including failed and missing attempts. Copy prior to next-attempt truncation. On reuse remove only the recognized launcher output patterns, plus stale `.end` and current result files. |
| `<out>/STATUS.md` | `# agent-run status`, then run, bot, task, repo, state, started, heartbeat, timeout and stall. Add running CLI/model/attempt, waiting reset, or terminal CLI/model/exit as applicable. Update atomically. |
| `<out>/.end` | `EXIT=<rc> CLI=<cli-or-> MODEL=<id-or->`, then `DONE`, `BLOCKED` or `STOP`, then optional one-line `reason=…` or `reset_at=…`. Publish atomically after terminal status and cleanup. |
| `<state>/runs.jsonl` | One row per classified attempt with `ts`, `bot`, `task`, `cli`, `alias`, `model`, `repo`, `run_id`, `attempt`, `exit_code`, `duration_s`, `result`. Results are `ok`, `limit`, `stall`, `timeout`, `error`, `missing`. For an attempt interrupted by the launcher, finish cleanup and use the existing `error` result with the observed child exit, while the run ends at `143`. |
| `<state>/limits.jsonl` | `ts`, `bot`, `task`, `cli`, `model`, `repo`, `run_id`, `exit_code`, `reset_at`, `reset_guess`, `matched_text`. The attempt row records the newly observed reset, and the cooldown retains the latest active reset. |
| `<state>/rotation.json`, `cooldown/<cli>.json` | Per-task counter and per-CLI reset with `model`, `run_id`, `set_at`. Treat expired or malformed cooldown data as absent, preserve diagnostics for storage failures, and validate malformed counters before using them. |

Exit codes are `0 DONE`, `1 STOP`, `2 STOP` for usage/config, `75 BLOCKED` for cooldown, `78 BLOCKED` for privacy, `124 STOP` for timeout, and `143 STOP` for launcher INT, TERM or HUP, including during reset wait. Child signal death becomes `128+signal`. An ordinary CLI exit passes through unless it collides with `2`, `75`, `78`, `124` or `143`, in which case the launcher returns `1` and writes `cli_exit=<n>`. A failure to write completion evidence reports a safe I/O diagnostic and exits nonzero. Leave any accessible evidence available for diagnosis. See `../spec/scripts/agent-run:706–1036`.

## 5. Package and install in two explicit steps

**Build.** Pin `esbuild@0.28.2` and `smol-toml@1.9.1` as exact dev dependencies. Use tsc for strict checking and declarations. Use esbuild to emit the Node ESM launcher API and executable CLI, inline the TOML parser and canonical routing assets, and embed the version from `package.json`. Verify emitted launcher imports resolve solely to its own bundle and Node built-ins. Exclude superseded unbundled launcher JS containing dev imports from the final `dist` tree. Preserve parser licensing in the bundle/package and include Node’s license in release artifacts. Keep the package’s runtime dependency list empty. [esbuild package](https://www.npmjs.com/package/esbuild/v/0.28.2), [esbuild build API](https://esbuild.github.io/api/), [smol-toml package](https://www.npmjs.com/package/smol-toml/v/1.9.1)

**Install the binary.** Publish a `.tar.gz` asset per target with the same built CLI, the official Node `24.22.3` executable for that target, the runtime assets and notices, and a POSIX entry wrapper that execs the bundled Node. Target Linux x86_64 and aarch64, and macOS x86_64 and aarch64. Verify the exact upstream Node archive digests, version and platform at build time. Qualify the minimum supported target OS in CI, including the Linux glibc prerequisite. System Node, npm, Python, and engine SDK packages are unnecessary for installed launcher execution. The route still needs its real CLI on PATH and an existing subscription login. Git, tmux and GNU timeout requirements depend on the options in use. [Official Node 24.22.3 artifacts and SHASUMS](https://nodejs.org/en/blog/release/v24.22.3)

**Opt in to profile and shim links.** Add `scripts/install-agent-run.sh` with `--dry-run` and `--set-codex-default`, also available in the release payload. The checkout form links to the built executable. The release form uses the installed release payload. Link the launcher, routing, agy shim, and `sol.config.toml`/`astra.config.toml` into the runtime home or `CODEX_HOME` as applicable. Dry run creates nothing, and repeating a successful run reports existing links as current. Resolve symlink targets before testing component-wise ownership. Preserve foreign symlinks and real files. A later installed release may retarget links under its own managed release directory. Users put the agy shim directory ahead of the real executable on PATH themselves.

For the opt-in Codex default change, replace only the exact top-level `model = "gpt-6.1-sol"` line with `model = "gpt-6.2-sol"`. Preserve multiline values, indented table bodies, unrelated bytes, file permissions, and symlink targets. Write the original to `config.toml.bak-agent-run` before an atomic replacement. Normal installation leaves Codex’s default, Claude’s settings and shell startup files alone. Evidence is `../spec/scripts/install-agent-run.sh:13–94`, `../spec/config/codex/*.toml`, and `../spec/tests/test_agent_run.py:1031–1111`.

### Minimal shared edits at `f64caeb`

| Base file and lines | Proposed edit |
|---|---|
| `package.json:2–4,55–65,66–73,78–84,107–126` | Keep `private: true`. Make `version` the sole release version and propose `0.1.0` for the first approved release. Add `./launcher` and `bin.agent-run`, run the launcher bundler from `build`, cap the test runner at four concurrent jobs, add exact dev pins, and include the launcher guide if linked from the packed README. The existing `dist` allowlist already covers the built bin and API. |
| `package-lock.json:2–11,11–30` | Regenerate the top-level and root-entry version and the two dev dependency graphs with npm `11.19.1`. |
| `scripts/verify-package.mjs:29–45,60–76,133–173,222–236` | Update the exact pack allowlist and export/bin assertions. Exercise the installed bin and launcher API without SDKs or the dev parser, extend the runtime and declaration isolation checks from the root, and verify rejected launcher deep imports. Use a separate launcher type consumer. |
| `.github/workflows/ci.yml:3–7,16–17,41–69,71–72,91–92` | Add `workflow_call` with a `package_only` input for the release caller. Reuse the existing Linux package gate. Skip unrelated lotel and Docker-backed jobs for that invocation and retain the existing PR/main/manual behavior. |
| `docs/architecture/boundaries.md:3–8,35–39,52–79,131–144` | Add the standalone CLI-launcher scope, a source ownership row, and the explicit line between the launcher's own local process ownership and the adapter’s host-supplied launch contract. |
| `docs/architecture/host-adapter-contract.md:3–5` | Replace the unqualified no-launcher wording with the precise contract boundary. Point to `./launcher` for standalone subscription dispatch and keep host-launch denial an adapter operation error. |
| `README.md:5–7,19–20,45–56,62–64,119–127,145–151` | Add the launcher purpose, export, and install entry. Distinguish offline launcher checks from live smoke, and the GitHub release artifact from npm publication. |
| `docs/reference.md:3–14,25–39,47–52` | Add the launcher API/bin, direct CLI ownership, and development/release links. Replace the embedded `0.0.0` status with the manifest-owned version. |
| `THIRD_PARTY_NOTICES.md:37–40` | Append the bundled parser notice. |

`src/index.ts` and `tsconfig.json:23–25` need no edit. The compiler already includes `src/**/*.ts`. The root/core, adapter code and fixtures, and the frontend and live-voice work are outside the implementation.

## 6. Release through GitHub assets

Add `.github/workflows/release.yml`, `distribution/build-launcher.mjs`, `distribution/manifest.mjs`, `distribution/install.sh`, and `docs/launcher-release.md`. Follow the Beans job order and its separation between a prerelease smoke and promotion. Use only the pieces needed for the Node launcher. [Pinned Beans release guide](https://github.com/operatorworks/beans/blob/c9bc865aca18f077205077b2c35120025403b43e/docs/release.md), [workflow](https://github.com/operatorworks/beans/blob/c9bc865aca18f077205077b2c35120025403b43e/.github/workflows/release.yml), [installer](https://github.com/operatorworks/beans/blob/c9bc865aca18f077205077b2c35120025403b43e/distribution/install.sh), [manifest writer](https://github.com/operatorworks/beans/blob/c9bc865aca18f077205077b2c35120025403b43e/distribution/manifest.py)

| Job | Gate |
|---|---|
| `validate` | Require a canonical annotated `vX.Y.Z` tag, its peeled commit on `origin/main`, matching `package.json` and both lockfile version fields, `private: true`, and a version above prior published stable releases. Reject an already published tag. Serialize tag workflows and check the immutable event revision throughout. |
| `ci` | Call the same revision’s `ci.yml` with `package_only: true`. Gate on `npm ci && npm run verify`. |
| `build` | Matrix of `ubuntu-24.04`, `ubuntu-24.04-arm`, `macos-15`, and `macos-15-intel`. Use Node `24.22.3` and npm `11.19.1`. Verify build/runtime pins and run the asset’s version, help, dry-run, and stub execution on the target. Include installer fixture tests and prove use of the bundled runtime with system Node absent from PATH. |
| `package` | Produce four `agent-run-<target>.tar.gz` files, `agent-run-manifest.json`, and `install.sh`. Verify membership and asset digests independently. Use schema `1`, top-level `schema`, `version`, `tag`, `assets`, `sha256`, two-space indentation, one key per line, final LF, exact target sets, exact `<base>/download/<tag>/<asset>` URLs and 64 lowercase SHA-256 hex characters. |
| `publish` | Create or recover only an unpublished draft, attach and verify all six assets, then publish as a prerelease with latest disabled. Write permission is limited to release mutation jobs. |
| `smoke` | On all four targets install the exact prerelease over the real GitHub download route, verify version and reinstall behavior, and run the offline launcher proof with stub CLIs. |
| `promote` | Recheck version ordering, mark the smoke-tested release latest, and install through the latest route with a bounded retry for redirect propagation. |

Pin new workflow actions to the existing checkout SHA `d23441a48e516b6c34aea4fa41551a30e30af803` and setup-node SHA `249970729cb0ef3589644e2896645e5dc5ba9c38`, plus upload-artifact `043fb46d1a93c77aae656e7c1c64a875d1fc6a0a` and download-artifact `9000827ccba6bdab643e8b6fd33ac0654aef8333`. Preserve `.node-version:1`, package engines `>=24.22.3 <25`, and the existing npm pin. Manual dispatch is a dry run of `ci → build → package`, deriving the version from the checked-out manifest.

The POSIX installer accepts `BASE_URL`, `INSTALL_DIR`, and `INSTALL_VERSION`. Default to the repository GitHub Releases base, the runtime home’s `.local/bin`, and latest. Support `file://` fixture origins and HTTPS for real downloads, with bounded curl, redirect protocol restrictions, manifest validation, and checksum verification before extraction. Reject malformed archive layouts, traversal, and special members. Stage beside the destination, verify the bundled executable’s `--version`, and atomically activate a link to the complete versioned payload. Preserve the prior payload and refuse a foreign public bin. For an access-controlled GitHub origin, support an explicit authenticated `gh release download` transport for the canonical repository, using the same manifest and digest checks. Keep credentials out of arguments, logs and alternate origins. [GitHub release asset download contract](https://docs.github.com/en/rest/releases/assets#get-a-release-asset)

## 7. Preserve parity and collect independent proof

Use `node:test` under `tests/launcher/*.test.mjs`. Keep one same-named TS test registration for every Python `test_*` method, preserving its substantive assertions and keeping TS additions in separate files. Use a small fixture helper that builds launcher entry points into each suite’s isolated temporary directory, since `tests/package.test.mjs:5–7` rebuilds and cleans root `dist` while the test runner is active. All subprocess fixtures use a unique scratch PATH, temporary home and state, stub CLIs and tmux, explicit deadlines, and recorded owned PIDs. The existing native SDK tripwire remains active.

| Proposed parity file | Python classes and count |
|---|---|
| `routing.parity.test.mjs` | RoutingFile 3, Commands 5, Rotation 2, Guards 9 |
| `failover.parity.test.mjs` | Failover 10, Parsing 4, LimitDetection 5 |
| `process.parity.test.mjs` | Watchdogs 5, Teardown 6, Progress 4 |
| `environment.parity.test.mjs` | Environment 4, Tmux 2 |
| `regressions.parity.test.mjs` | PassTwo 16 |
| `installer.parity.test.mjs` | Installer 6, AgyShim 3 |
| **Total** | **84** |

Compare the sorted parity names against `../spec/tests/test_agent_run.py` during implementation review. Require all 84 on Linux with GNU timeout, `/proc`, and a functioning child reaper. Use a real recorded descendant in teardown tests, including the second TERM during escalation. On macOS qualify the platform-supported behavior and report Linux-specific cases explicitly.

Explicit TS additions cover:

- Installed API types, bin execution, dependency and import isolation, and proof that root/core loads no launcher. Plan avoids spawn and state mutation. The API aborts one run without affecting another.
- Exact scrub sets, Codex’s added OAuth removal, agy usage scrub, all markers, and secret sentinels split across output chunks. Verify mandatory rules under an empty/custom footer and tmux re-entry.
- Invalid argv with explicit `--out`, dangerous task/alias/run identifiers and TOML keys, extra-flag model/auth bypass, inherited privacy narrowing, cwd resolution, and paths with spaces and quotes.
- Concurrent rotation and cooldown writes, concurrent JSONL integrity, busy output and tmux handoff, malformed old state, valid state from Python, cooldown max-wait boundaries, and timezone/DST cases.
- Every reserved exit collision, termination during setup or usage probe, failing setup or artifact writes with terminal evidence, and teardown that suppresses dispatch when owned leftovers cannot be confirmed gone.
- Distribution manifest shape and checksums, missing/mismatched assets, wrong platform and version, interrupted installation, foreign links, reinstall/rollback, and source versus packaged config-link behavior.

### Future proof commands

Run on the authorized aarch64 build machine with at most four jobs. The edit loop is `npm run lint && npm run check && npm test`. Before a branch push run `npm ci && npm run verify` and `git diff --check`. Run `shellcheck scripts/install-agent-run.sh src/launcher/assets/agy distribution/install.sh`. The launcher’s changes do not call for either Docker-backed native gate locally. Use the release workflow’s dry run after the release files land on `main`:

```sh
gh workflow run release.yml --ref main
```

Use a proof directory outside the checkout under `${XDG_STATE_HOME:-<runtime-home>/.local/state}/agent-run/proof/<implementation-sha>/`. The future test helper’s `AGENT_RUN_TEST_PROOF_DIR` writes only allowlisted output fields and synthetic fixtures. This command proves Codex-limit → Neon failover, the cooldown record, one row per attempt, and `.end` `DONE`:

```sh
proof="${XDG_STATE_HOME:-<runtime-home>/.local/state}/agent-run/proof/$(git rev-parse HEAD)"
mkdir -p "$proof/stub"
AGENT_RUN_TEST_PROOF_DIR="$proof/stub" \
  node --import ./tests/support/native-sdk-tripwire.mjs \
  --test --test-concurrency=4 \
  --test-name-pattern '^test_limit_hit_fails_over_logs_and_sets_cooldown$' \
  tests/launcher/failover.parity.test.mjs
```

After explicit live-inference authorization, run the candidate bin against the six pinned aliases in an isolated empty Git repo. Run with subscription logins already present. The shell gate is opt-in, and each invocation is bounded and fails fast on cooldown. Set `AGENT_RUN_ALLOW_LIVE=1` for this authorized invocation only.

```sh
(
  set -eu
  test "${AGENT_RUN_ALLOW_LIVE:-0}" = 1
  umask 077
  proof="${XDG_STATE_HOME:-<runtime-home>/.local/state}/agent-run/proof/$(git rev-parse HEAD)"
  mkdir -p "$proof"
  live=$(mktemp -d "$proof/live.XXXXXX")
  agent_run="$PWD/dist/launcher/cli.js"
  git init -q "$live/repo"
  printf '%s\n' \
    'Reply with exactly AGENT_RUN_LIVE_OK. Do not edit files or run tools.' \
    'Never use pkill or killall. Signal only owned PIDs or groups you started and recorded. No sudo. At most four jobs.' \
    > "$live/prompt.md"
  export AGENT_RUN_STATE_DIR="$live/state"
  live_run() {
    name=$1
    shift
    rc=0
    "$agent_run" "$@" --repo "$live/repo" --prompt-file "$live/prompt.md" \
      --out "$live/$name" --no-wait --timeout 90s --stall 60s || rc=$?
    printf '%s %s\n' "$name" "$rc" >> "$live/exits.txt"
  }
  live_run fable design --model fable
  live_run opus review --seat opus
  live_run sonnet test-gen --model sonnet
  live_run sol review --seat sol
  live_run astra research --model astra
  live_run neon review --seat agy
  test "$(wc -l < "$live/exits.txt" | tr -d ' ')" = 6
  for name in fable opus sonnet sol astra neon; do
    rg -q "^$name 0$" "$live/exits.txt"
    rg -q '^DONE$' "$live/$name/.end"
    answer="$live/$name/last.md"
    if [ "$name" = neon ]; then answer="$live/$name/run.log"; fi
    rg -q 'AGENT_RUN_LIVE_OK' "$answer"
  done
)
```

Compare each `.end` and attempt row with the requested CLI/model and retain sanitized version and evidence summaries. Exit `75` makes that live seat inconclusive. Preserve the reset and retry only in a later authorized window. The unresolved live questions are actual Codex and agy limit wording and exit status, agy streaming, and Claude’s live result shape. Synthetic limit fixtures establish deterministic failover without exhausting a subscription. The proposed agy default uses the tested PATH shim, so support for an agy settings-file default is unnecessary.

## 8. Review, rollout, and rollback

Treat the implementation as **large and risky** because it owns process groups, credential handling, concurrent state, and release activation. After implementation and offline gates, use the two-pass review-gauntlet structure from `../spec/pr-body.md:123–151`. Have an Opus planning seat size the panel, with Opus via Claude, Sol via Codex, and Neon via agy planned for both passes. Use an agy-capable runner or the launcher’s three fixed seats. The installed gauntlet’s documented default includes Grok, so its default command is incompatible with this proposal. Use explicit seats, existing subscription logins, and record an unavailable seat as incomplete. Each pass uses a fresh packet pinned to the reviewed SHA, carries the process-safety rule, and records before/after worktree state. Pass 1 covers correctness, privacy, credentials, concurrency, process teardown and release integrity. Pass 2 covers the revised branch, maintainability and regressions from pass 1. Verify findings independently, record dispositions, rerun local gates, and record the checkpoint SHA before any authorized push. A later implementation PR can use normal PR CI after its first local gate.

Roll out by installing a pinned candidate into a scratch `INSTALL_DIR`, running offline proof, then opting into config links where wanted. Compare old and new launchers with separate state directories. Existing rotation, cooldown and log files can be handed over after the Python writer is stopped. No data migration is required for a clean install. For a functional regression, select the previous pinned release or original executable and keep run artifacts and retained worktrees. For a source rollback, revert the launcher subtree, its assets, tests, distribution, release workflow, and the listed shared wiring as one coherent change. Root and adapter code need no restoration. A failed prerelease smoke leaves latest unchanged. A failure after promotion calls for an owner-authorized repair of the latest pointer or a newly verified patch release. Published tags are immutable.

A viable alternative is a Linux-only first release using the system `flock` protocol and a Node single executable. It would interoperate with Python’s live state locks and simplify installed layout. It would also narrow installer coverage, introduce executable injection and signing work, and require a different re-entry design for tmux. The proposed bundled archive and SQLite lock preserve the portable file contracts and the four target installs at the cost of a larger download and a separate lock protocol.

After the owner approves `0.1.0` and the tested merged SHA, and the release dry run and review gates are green, run this exact future tag command:

```sh
test -n "${APPROVED_RELEASE_SHA:-}" &&
  git fetch origin refs/heads/main:refs/remotes/origin/main &&
  test "$(git rev-parse origin/main)" = "$APPROVED_RELEASE_SHA" &&
  git tag -a v0.1.0 "$APPROVED_RELEASE_SHA" -m "agent-run v0.1.0" &&
  git push origin refs/tags/v0.1.0
```
