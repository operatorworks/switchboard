# Standalone agent launcher

`agent-run` and `@operatorworks/switchboard/launcher` run local CLI tasks independently of Switchboard's SDK adapters. The root import never loads the launcher. There are no runtime npm dependencies, users to migrate, compatibility modes or feature flags. Live provider qualification and independent review remain pending; do not adopt or release until those gates pass.

Use Node >=24.22.3 <25 on Linux, Git, and coreutils `timeout`. Development pins Node 24.22.3/npm 11.19.1. Linux x86_64 and aarch64 are release smoke targets. Other platforms remain unqualified; Windows execution refuses. Install native CLIs and subscription logins separately.

Build and link a checkout:

```sh
npm ci
npm run build
sh distribution/install.sh --from-checkout "$PWD" --dry-run
sh distribution/install.sh --from-checkout "$PWD"
agent-run implement --repo "$PWD" --prompt-file task.md --dry-run
```

For verified release installation, pinning and rollback see [release.md](release.md). Installation never changes shell rc files, signs in, runs a model or enables tmux. Add the selected bin and agy shim directories to PATH yourself. Source installation links to the built checkout wrapper. Real files and foreign symlinks are preserved. `--set-codex-default` alone changes the first exact top-level `model = "gpt-6.1-sol"` line to `gpt-6.2-sol`, keeping a backup and preserving multiline strings/tables/symlinks. Profiles provide `codex -p sol` and `codex -p astra`. The independent agy shim inserts Neon before `-p`, respects an explicit model, and passes administrative subcommands through.

| Option | Behavior |
| --- | --- |
| positional task | Shipped or configured task name |
| `--repo` | Required working directory; root privacy still applies from subdirectories |
| `--prompt-file`, `--brief` | Prompt file, takes precedence over inline prompt |
| `--prompt` | Inline prompt |
| `--out` | Output directory; default is state/runs/generated-id |
| `--bot` | Metadata identity; default AGENT_BOT, then unknown |
| `--seat` | Required for review: opus, sol or agy |
| `--model` | Alias pin: disables rotation and failover; invalid for fixed seats |
| `--cli` | Filter to claude, codex or agy |
| `--writer` | Cross-review excludes every alias using the writer's CLI |
| `--timeout`, `--stall` | Positive seconds or decimal s/m/h/d durations |
| `--routing` | Explicit base routing file, fails closed if unreadable |
| `--wait`, `--no-wait` | Initial cooldown waiting; wait is default |
| `--max-wait` | Total initial wait budget, default 6h; inadmissible waits refuse immediately |
| `--worktree` | Detached checkout under out/worktree, retained for inspection; occupied path refuses |
| `--tmux` | Explicit detached launch; never lists, attaches to or kills any session |
| `--dry-run` | JSON plan, no output writes, rotation advance, provider or tmux |
| `--help`, `--version` | No-dispatch informational paths |

The hidden run-id and reservation options support same-entry tmux handoff. Run IDs must be safe filename components. The library does not call process.exit or install global signal listeners. The CLI holds SIGTERM/HUP/INT through cleanup and publishes STOP143 after draining.

```ts
import { runTask, planTask, loadRouting } from '@operatorworks/switchboard/launcher';
const controller = new AbortController();
const input = {
  task: 'fix', repo: process.cwd(),
  prompt: { kind: 'file' as const, path: 'task.md' }, model: 'sol',
};
const routing = await loadRouting({ repo: input.repo });
const plan = await planTask(input);
const result = await runTask(input, { signal: controller.signal });
```

`loadRouting` and `planTask` reject with `LauncherConfigError` (`code=invalid-config`) on invalid configuration. `runTask` resolves a terminal result, including configuration and I/O failures, with marker, exitCode, reason, optional cli/model/cliExit/resetAt, evidenceWritten and artifact references. It resolves after owned process cleanup and required evidence writes settle. A failed evidence write cannot yield DONE. An optional onEvent receives only metadata; exceptions and rejected promises are isolated, and one unsettled asynchronous observer suppresses further callbacks. A synchronously blocking callback can block Node's event loop and is the host's responsibility.

| Task | Order | Rotation | Timeout / stall |
| --- | --- | --- | --- |
| research | astra, fable, neon | none | 45m / 20m |
| cross-review | astra, fable, neon, excluding writer CLI | none | 45m / 20m |
| design | fable, astra, neon | none | 45m / 20m |
| implement | sol, neon, astra | sol, neon | 90m / 20m |
| fix | sol, neon, astra | sol, neon | 60m / 20m |
| test-gen | sonnet, sol, neon | none | 30m / 20m |
| bulk-audit | sol, neon, sonnet | none | 60m / 20m |
| write | neon, fable, astra | neon, fable | 45m / 20m |
| review | opus=opus, sol=sol, agy=neon | fixed seat, no fallback | 10m / 10m |

Families are mandatory even for unused aliases: fable=claude-fable-5-2, opus=opus and sonnet=sonnet use only claude; sol=gpt-6.2-sol and astra=gpt-6.2-astra use only codex; neon=gemini-4-neon-high uses only agy. Grok and opencode are refused in every launcher chain. Review seats require their primary model family as well as their CLI. Extra flags are narrowly allowlisted; model/profile/endpoint/auth/prompt/output-path overrides cannot bypass routing. Research/cross-review use Astra live web search and read-only Claude tools; high effort also applies to design, implement, fix and bulk-audit.

Configuration precedence: explicit routing path, AGENT_RUN_ROUTING, existing XDG_CONFIG_HOME/spark-agents/routing.toml, existing runtime-home .config/spark-agents/routing.toml, embedded routing. Root and requested-directory .agents/routing.toml apply once each, in that order. Keys/shapes are checked per layer and after merging. Alias fields and task fields merge individually; extra and seats merge per key. Incompatible rotation requires an explicit `rotate=[]`. ECMAScript regex syntax is the limit-pattern contract; arbitrary Python regex compatibility is excluded.

Privacy narrows by raw-token intersection. Root `["codex","agy"]` plus child `["codex","claude"]` permits only codex. `none` is sticky; empty intersections become none. An alias token retains its ancestor CLI/model binding, so a child cannot rebind an allowed alias to widen policy. Unknown tokens and reserved CLI alias names refuse. Git discovery removes inherited GIT_* overrides and ignores global/system configuration. This editable policy is not an OS security boundary: native agents retain host tools and can change files.

Only trusted base routing may contain executables: claude, codex, agy, git, tmux, timeout. AGENT_RUN_<NAME>_PATH overrides it, then the bare command is searched on PATH. Executables are absolute paths or plain names, resolved without a shell; forbidden basenames/symlink targets refuse. Runtime home derives from the environment snapshot's HOME, then os.homedir. State precedence is AGENT_RUN_STATE_DIR, XDG_STATE_HOME/agent-run, runtime-home .local/state/agent-run. Source/release install destinations use INSTALL_DIR, XDG_CONFIG_HOME, AGENT_RUN_SHIM_DIR, CODEX_HOME and AGENT_RUN_INSTALL_DATA_DIR; defaults are runtime-home .local/bin, .config, .local/shims, .codex and XDG_DATA_HOME-or-.local/share/agent-run/releases.

Every provider gets a private environment copy. Claude removes CLAUDE_CODE_OAUTH_TOKEN, ANTHROPIC_API_KEY, ANTHROPIC_AUTH_TOKEN, ANTHROPIC_BASE_URL, ANTHROPIC_CUSTOM_HEADERS, ANTHROPIC_MODEL, ANTHROPIC_DEFAULT_OPUS_MODEL, ANTHROPIC_DEFAULT_SONNET_MODEL, ANTHROPIC_DEFAULT_HAIKU_MODEL, CLAUDE_CODE_SUBAGENT_MODEL, CLAUDE_CODE_USE_BEDROCK, CLAUDE_CODE_USE_VERTEX, CLAUDE_CODE_USE_FOUNDRY and CLAUDECODE. Codex removes OPENAI_API_KEY, OPENAI_BASE_URL, CODEX_API_KEY, CODEX_THREAD_ID and CLAUDE_CODE_OAUTH_TOKEN; argv forces ChatGPT login. agy removes AGY_ADC_AUTH, GOOGLE_APPLICATION_CREDENTIALS, GOOGLE_GEMINI_BASE_URL, GOOGLE_VERTEX_BASE_URL and all GEMINI_, GOOGLE_API_, GOOGLE_CLOUD_, GOOGLE_GENAI_ variables. No broader Claude prefix scrub is implied. All get DD_INSTRUMENT_SERVICE_WITH_APM=false and AGENT_RUN=1, AGENT_RUN_ID, AGENT_RUN_EXPECTED_SECONDS (half-even rounded whole-run budget), AGENT_RUN_TASK, AGENT_RUN_CLI, AGENT_BOT, AGENT_RUN_TEST_TIMEOUT, AGENT_RUN_SHIM_WRAP and validated AGENT_RUN_TIMEOUT_PATH. Internal control values never reach providers.

There are no caps, proactive usage polls or quotas to allocate. Only nonzero specific limit messages cause a limit record and CLI-wide cooldown; Sol and Astra share codex cooldown. Exit zero wins even if output quotes a limit. Reset parsing checks future ISO timestamps, month/day and timezone clocks, relative durations and next clock occurrence. agy usage is queried only after a limit without a future reset, using exhausted Gemini windows; unknown resets use the 1h guess. Cooldown updates never shorten an active reset. Initial waits precede the task budget; mid-run exhaustion exits75. Limit/stall failover resends the prompt after possible partial changes; it is not exactly-once execution or an automatically safe retry.

Progress means output-size, native group CPU ticks, or Git fingerprint changes. Poll defaults are 2s and git 60s (AGENT_RUN_POLL_SECONDS/AGENT_RUN_GIT_POLL_SECONDS); heartbeat defaults to 30s. Git fingerprints use HEAD and status-path size/mtime, capped at 5000 entries, with rename handling and output excluded unless it contains the worktree. Timestamp-preserving same-size edits can be missed. Missing /proc disables CPU observation. The anchor's own CPU never counts as native progress. A monotonic whole-run deadline includes failovers and teardown; timeout takes precedence over stall.

Only authenticated live anchors signal their recorded own groups: TERM then bounded KILL escalation. Auxiliary probes use the same ownership mechanism. Descendants left by a successful CLI are also drained. Unconfirmed cleanup retains the output lease and suppresses success/failover; timeout124 and caller cancellation143 retain their codes with cleanup=unconfirmed. Deliberate setsid escapes and launcher SIGKILL are outside containment. No unrelated resumed process is owned or signalled. Every generated prompt says: Never use pkill, killall or pattern-based killing. Kill only PIDs/process groups you started and recorded.

Per-run shims always wrap godot/pytest/py.test, and conservatively scan cargo/go/npm/yarn/pnpm/bun for test/t/nextest/bench/miri or run/run-script test:* and test-*. Custom wrap_all commands are always wrapped. They exec `timeout --foreground -k 10` with validated test_timeout (default 900, minimum1). When timeout is absent they pass through: test bounding is degraded, so qualified Linux installs require coreutils. The footer is advisory; shims enforce only these command paths. Arbitrary commands or escaped sessions are not universally bounded.

Output is sensitive: prompt.md, run.log/run.err, optional last.md, STATUS.md, .end, numbered run.N.alias.log/.err/.last.md and shims. Claude's last string result event becomes last.md; codex writes it directly; agy need not produce one. Reused owned output clears stale managed artifacts, retaining unrelated files. Managed symlinks refuse. Directories default0700 and files0600; shims are0755. Never publish transcripts or prompts as safe telemetry. Known long secret values and token patterns are redacted from public/free-form metadata, not from schema keys. Arbitrary model content cannot be certified non-secret.

State has task-keyed rotation.json, whole-record runs.jsonl and limits.jsonl, cooldown/CLI.json and runs/. SQLite coordinates short local transactions and output ownership; JSON files remain authoritative. Do not share a state root with a live Python launcher or use network filesystems. Active ownership never expires by age; dead identity and recorded group quiescence are required. A torn JSONL tail refuses further append for owner repair, preserving evidence.

runs.jsonl fields: ts, bot, task, cli, alias, model, repo, run_id, attempt, exit_code, duration_s, result. Result is ok/limit/stall/timeout/error/missing. Native status is null only when forced teardown prevented observation, with optional termination_signal. limits.jsonl fields: ts, bot, task, cli, model, repo, run_id, exit_code, reset_at, reset_guess, matched_text. Cooldown fields: reset_at, model, run_id, set_at. Timestamps are UTC ISO seconds; durations round to two decimals. STATUS.md orders run/bot/task/repo/state/started/heartbeat/timeout/stall, then attempt facts. Waiting uses waiting-for-reset and reset at.

.end is published last and atomically:

```text
EXIT=0 CLI=codex MODEL=gpt-6.2-sol
DONE
```

The marker is DONE, BLOCKED or STOP. An optional third line is reset_at=<UTC> or reason=<single line>. Explicit output gets failure evidence when safely owned, including usage errors. A live contender cannot alter the owner's evidence.

| Exit | Meaning |
| --- | --- |
| 0 | DONE |
| 1 | STOP, exhausted stalls/missing, cleanup uncertainty or internal/I/O failure |
| 2 | STOP, usage/configuration |
| 75 | BLOCKED, cooldown; includes reset_at |
| 78 | BLOCKED, privacy |
| 124 | STOP, whole-run timeout |
| 143 | STOP, caller SIGTERM/HUP/INT or API abort |
| other nonzero | Ordinary child failure, or 128+signal |

Ordinary child exits2/75/78/124/143 collide and return1, retaining cli_exit in .end and the observed raw status in runs.jsonl. Child SIGKILL is137; child SIGTERM collides143→1. Launcher cancellation always means143.

Tmux uses one agentrun-repo-task-id session and re-enters the exact Node/CLI pair with an output reservation. `env -i` passes only explicit path/home/config/state/launcher settings, never arbitrary server credentials. The inner process alone finalizes after claiming. No tmux session management is inferred.

Rollback removes launcher wiring or restores a previously verified owned release link. Preserve state/history, caller configurations and retained worktrees. See [open questions](launcher-open-questions.md) for pending native evidence and [release gates](release.md).
