# Refinement review: agent-run TypeScript launcher plan

I checked this against the plan on `plan/agent-run-launcher` at base `f64caeb`. All ten work-file SHA-256 hashes match the packet. I read the brief, `research/validation.md`, every numbered plan file, all named `../spec` files, both Codex profiles and the four Beans release files at `c9bc865`. I did not read the proposals, the decision record or the refinement folder, and I edited nothing.

Things I checked directly:
- **Test ledger:** an AST pass over `tests/test_agent_run.py` finds 84 unique methods. The 84 rows in 06 match them exactly, with no missing, extra or renamed entries. There are 18 explicit additions, for 102 launcher tests.
- **Shared-edit anchors:** I spot-checked them in `package.json`, `scripts/verify-package.mjs`, `ci.yml`, `boundaries.md`, `host-adapter-contract.md`, `README.md`, `reference.md`, `THIRD_PARTY_NOTICES.md` and `src/observability/types.ts:106`.
- **Package test deletes `dist`:** `tests/package.test.mjs:6` imports `scripts/verify-package.mjs`, which runs `npm run build` at line 20. That build starts with `clean`, which deletes `dist`.
- **Node on a minimal PATH:** with `env -i PATH=/usr/bin:/bin`, `node` is not found on this machine. Node here is only an nvm lazy-load shell function. `timeout`, `tmux` and `sha256sum` are in `/usr/bin`.
- **Built-in SQLite:** `node:sqlite` on v24.22.3 printed no experimental warning.
- **Dependency pins:** `esbuild@0.28.2` and `smol-toml@1.9.1` exist on the registry (smol-toml is BSD-3-Clause and ships its own types).
- **Repo and CI:** the repo is public, so release downloads need no auth. On `f64caeb`, CI's "Linux package checks" job took about 2.5 minutes against a 10-minute limit.

## Coverage map

| # | Requirement category | Plan location | Observable acceptance | Status |
|---|---|---|---|---|
| 1 | CLI flags and API types first | 01 §API table; 05 §CLI surface; 10 row 1 | strict type fixture in the installed consumer; `TS.api_abort_and_observer_isolation`; CLI parity tests | Covered; **F3** (no `runId` in the input type) |
| 2 | Routing, aliases, TOML, overrides, privacy | 02 §Configuration, §Shipped table, §Extra flags | RoutingFile, Commands, Guards, PassTwo tests; `TS.toml_conformance`; `TS.forbidden_cli_config_refusal` | Covered; **F1** (blocker) |
| 3 | Rotation, writer, seats, `--cli` | 02 ¶ starting "A pinned `--model`"; 03 §State | Rotation and Failover tests; `test_rejected_and_pinned_runs…`; `TS.concurrent_rotation` | Covered |
| 4 | Limits, reset parsing, agy usage, wait, no-wait 75, max-wait | 03 §Detection | Parsing and LimitDetection tests; `test_wait_flag…`; `TS.regex_contract` | Covered; **F6**, **F8** |
| 5 | Logs, STATUS.md, `.end`, exit collisions | 03 §Durable records, exit table | collision tests; `TS.sigint_and_exit_collisions` | Covered; **F5**, **F12** |
| 6 | Timeout, stall, process groups, signals | 04 (all) | Watchdogs, Teardown, Progress tests; second-SIGTERM test; SIGINT and abort | Covered |
| 7 | Test shims, global options, `wrap_all`, names, agy PATH shim | 05 §Test shims | Guards shim tests; AgyShim tests | Covered |
| 8 | `AGENT_RUN*` markers, APM false | 02 §Environment | `test_markers_scrub_and_apm_flag`; expected-seconds test | Covered |
| 9 | Opt-in tmux, isolated names | 05 §Optional tmux | Tmux tests; `test_tmux_checks_arguments…`; stale `.end` test | Covered; **F3**, **F4** |
| 10 | Exact scrub plus OAuth token unset for codex | 02 scrub table | `test_cli_environment_overrides…`; `TS.codex_oauth_scrub` | Covered |
| 11 | Source installer (links, codex profile, opt-in default) | 05 §Source/local installation | six Installer tests | Covered; **F2** (blocker) |
| 12 | All 84 tests mapped, 102 total | 06 | ledger verified exact; count assertion in test support | Covered; **F7** |
| 13 | Release pipeline, bundle, version, manifest, install | 07; 01 build decisions | `TS.bundle_smoke`, manifest, installer and rollback tests; release dry run | Covered; **F4**, **F9**, **F10** |
| 14 | Docs, open questions, defaults | 08 §Docs, §Open questions; 01 doc edits | links resolve; docs agree | Covered; **F13** (wording only) |
| 15 | Exact gated live commands and proof | 08 §Live commands | four PASS lines; `TS.live_gate_never_runs_in_ci`; proof doc | Covered |
| 16 | CI pins and minimal shared edits | 01 table; 09 §CI | `workflow_call` is the only CI edit; `verify` unchanged | Covered; **F10**, **F12** |
| 17 | Large/risky review gauntlet, PID safety | 09 §Gauntlet; 04 ¶ starting "Never call pkill"; 06 fixture rules | two passes with three seats; mandatory clause; `TS.secret_canary_and_safe_prompts` | Covered |
| 18 | Risks, subtree rollback, avoiding #85/live-voice | 00 §Conflict; 09 §Risks; 07 rollback | rollback by deleting the new subtree and reverting 01's edits; no branch reads | Covered |

## Findings

### F1 — Blocker: a repo override can redirect which binary runs, including opencode or grok
**Where:** 02 line 17 (the `[executables]` extension), read with 02 line 9, which merges every layer including the repo's `.agents/routing.toml`.

**Evidence:**
- The Python key allowlist (`KNOWN_KEYS`, `scripts/agent-run:46-54`) has no executable override, so this is new attack surface.
- 02 says the selected command is checked against routing semantics and must "never infer authorization from its filename". But family checks only look at model IDs, which a binary path never matches.
- The brief requires refusing grok and opencode at config load, including in overrides.

**How it fails:** a repo override with `[executables] codex = "opencode"` (or `"./tools/x"`, or `git = …` / `timeout = …`) passes validation. The Sol/Astra route then launches opencode, or a binary supplied by the repo, under codex argv and a codex-scrubbed environment. The repo-supplied binary runs before any agent starts, and the hard rule is defeated without a single forbidden alias appearing.

**Fix:**
- Accept `[executables]` only in the base routing layer (explicit `--routing`, `AGENT_RUN_ROUTING`, or the user/XDG file) and in `AGENT_RUN_*_PATH`.
- Reject it in either repo override layer, with an error that names the file.
- Require an absolute path or a bare name with no slash.
- Refuse any value whose basename or resolved basename is `grok*` or `opencode*`.
- Add these cases to `TS.forbidden_cli_config_refusal` and `TS.portable_executables_and_xdg`.

### F2 — Blocker: the six Installer parity tests can't pass as specified
**Where:** 05 lines 27 and 29; 06 line 98.

**Evidence:**
- Source mode "requires built output, invokes the launcher installation helper" (Node) and links to `<checkout>/bin/agent-run`, which points into `dist/launcher/cli.js`.
- 06 itself forbids depending on `dist` during `npm test`, because `package.test.mjs` runs a build that starts by deleting `dist`. In `verify`, `npm test` also runs before `npm run build`, so a fresh `npm ci` has no `dist/launcher/cli.js` at test time.
- The Python Installer tests set `PATH=/usr/bin:/bin`. Node is not on that PATH on this machine.

**How it fails:** the tests either race with the dist cleanup or fail outright with "built output missing" or "node not found".

**Fix:**
- Make source mode pure POSIX sh, as Python's installer is: plain `link`, plus the `--set-codex-default` awk ported verbatim. Use the Node helper only in release mode, where assets are embedded.
- Have the tests build a temporary fake checkout root: `bin/agent-run`, `distribution/install.sh`, `src/launcher/assets/*`, and the suite's private bundle placed at `dist/launcher/cli.js`. Run `sh install.sh --from-checkout <tmp>` and assert `readlink` equals `<tmp>/bin/agent-run`.
- If Node is still needed anywhere, pass it explicitly (for example `AGENT_RUN_NODE=process.execPath`) rather than widening PATH.

### F3 — Important: the run ID and the tmux reservation handoff have no defined interface
**Where:** 01 line 18 (`RunTaskInput` has no `runId`); 01 line 39 and 05 line 13 (the reservation is "keyed to runToken", but how the inner run receives it is never stated); 10's definition of done ("API and bin use the same runner").

**Evidence:** `Tmux.test_the_inner_run_inside_tmux_exports_the_same_run_id` runs `--run-id fixed-id-1` directly, with no tmux and no reservation.

**How it fails:** if the inner run requires a reservation, that parity test breaks. If the token is optional and has no stated transport, an implementer will invent one. Either way, the shared runner can't take a run ID through the documented public type.

**Fix:**
- Add `runId?: string` (validated by 03's safe-ID rule) to the runner input, or declare a private `RunRequest = RunTaskInput & { runId?, reservationToken? }` that both the CLI and `runTask` use.
- Pass the token as a hidden, non-secret `--reservation <token>` flag in the inner command.
- No token: take the normal lease. Matching token: claim it. Expired or mismatched token: refuse with STOP and leave the artifacts untouched.
- Add assertion sub-cases to the tmux tests.

### F4 — Important: how Node is found at runtime and install time is unspecified
**Where:** 05 line 13 (the inner command lists arguments but not the executable); 07 lines 19–21 (the installer symlinks `INSTALL_DIR/agent-run` to a `.mjs` with an `env node` shebang).

**Evidence:**
- Python's tmux inner command uses `sys.executable` (`scripts/agent-run:1047`).
- On this machine `node` exists only through a lazy nvm shell function. `env -i PATH=/usr/bin:/bin` finds no node.

**How it fails:** bots, cron, a tmux server with an old PATH, or `curl … | sh` all hit `env: node: not found`. The tmux inner run could also pick up a different Node.

**Fix:**
- Build the tmux inner argv as `[process.execPath, realpath(running CLI entry), …]` and assert both are in the tmux command.
- Have the installer check Node through `AGENT_RUN_NODE` or `PATH`.
- Then either install an owned wrapper, `exec "${AGENT_RUN_NODE:-<verified absolute node>}" <artifact> "$@"` (written at runtime, nothing committed), or document the PATH requirement for non-interactive callers.
- Add a `TS.bundle_smoke` sub-case where `node` is not on PATH.

### F5 — Important: a config error can overwrite a live run's `.end`
**Where:** 03 line 49 vs 03 line 7 and 01 line 39.

**Evidence:** 03 line 49 writes `.end` on explicit-`--out` config errors after parsing raw argv. 03 line 7 says shared `--out` runs must not alter a live owner's artifacts. Python's `main` (lines 1105–1113) writes `.end` unconditionally.

**How it fails:** a second invocation with a typo against an active `--out` writes STOP. A lead polling that `.end` stops waiting while the agent is still working.

**Fix:** make the preflight `.end` writer try the same out-lease without blocking. If another owner is live, write nothing, print to stderr and exit 2. Add this case to `TS.concurrent_jsonl_and_owner_recovery`.

### F6 — Important: the `--max-wait` rule is ambiguous, and no test would catch a 6-hour sleep
**Where:** 03 line 31.

**Evidence:** Python (`scripts/agent-run:946`) exits 75 before sleeping when elapsed wait plus time to the earliest reset exceeds `--max-wait`. The plan's wording, "exceeding max-wait exits75", could mean sleeping until the budget runs out. None of the 84 tests covers this: the only far-cooldown test uses `--no-wait`.

**How it fails:** with the default `--wait` and a reset 7 hours out, the TS launcher sleeps 6 hours and then returns 75. Python returns 75 immediately.

**Fix:** state the rule explicitly: if elapsed + (earliest reset − now) > max-wait, exit 75 at once. Add an assertion sub-case using the default wait, a short max-wait and a far cooldown.

### F7 — Minor: the timing-assertion instructions contradict each other
**Where:** 06 line 3 says to preserve every assertion; 06 line 98 says not to use brittle elapsed timing.

**Evidence:** the Python tests assert `took < 3.5`, `took > 3.5`, `< 20`, `< 30` and `> 0.9`.

**Fix:** keep Python's bounds verbatim as the only timing assertions, and add no tighter ones.

### F8 — Minor: daylight-saving gap and overlap behavior is untestable as written
**Where:** 03 line 27 requires DST gap and overlap tests but gives no expected values.

**Fix:** match Python `zoneinfo` with `fold=0`:
- An ambiguous wall time uses the first occurrence.
- A time that doesn't exist uses the offset in effect before the change.
- A clock-only reset rolls forward by one wall-clock day, as Python's aware-datetime `+ timedelta(days=1)` does.

### F9 — Minor: tag and version validation can't be unit-tested as planned
**Where:** 07 job table; 06 `TS.manifest_format_and_version`.

**Evidence:** that test promises checks for annotated vs lightweight tags and main ancestry. But 07's new files only include `manifest.mjs`, and validation would live as inline YAML (the Beans model does it in inline bash).

**Fix:** move validation into `distribution/release-check.mjs` (or a `validate` mode of `manifest.mjs`). Call it from `release.yml` and from the test, using fixture git repos.

### F10 — Minor: reusing `ci.yml` can deadlock on its concurrency group
**Where:** 07 line 27; `ci.yml:12-14`.

**Evidence:** when `ci.yml` is called as a reusable workflow, its `github.*` context refers to the caller. Its group therefore evaluates to `<release workflow name>-<tag ref>`.

**How it fails:** if `release.yml` uses the same `${{ github.workflow }}-${{ github.ref }}` pattern, GitHub cancels the run as a deadlock.

**Fix:** give `release.yml` a literal group, `release` for tag pushes, as Beans does, and state that it must differ from what `ci.yml` computes when called.

### F11 — Minor, not blocking: the future tag command lacks a commit and a push step
**Where:** 07 line 48 and 10 line 38.

**Evidence:** Beans' `docs/release.md:130-131` tags "on that commit" and then documents `git push origin vX.Y.Z`. As written, `git tag -a v0.1.0` tags whatever is checked out.

**Fix:** use `git tag -a v0.1.0 <approved-main-sha> -m "agent-run v0.1.0"`. Have `docs/release.md` list `git push origin v0.1.0` as the separately approved publish step.

### F12 — Minor: format and anchor details
- **STATUS.md key:** Python writes `- reset at:` (`write_status` turns `_` into a space). 03 line 39 says `reset-at`.
- **Budget-exhausted reason:** Python writes `reason=run timeout budget used` (`scripts/agent-run:967`), separate from `reason=timeout`. 03's exit table shows only the latter.
- **`package.json` anchor:** 01 cites lines 59–61, but lines 60–61 are the unrelated `imports` block. The insertion belongs after line 58, before `}` on line 59.

### F13 — Wording only: one design question is missing from the open-questions ledger
**Where:** 08's open-questions ledger.

**Evidence:** `design.md:130` asks who owns the four 29-day `claude --resume` processes. The ledger leaves it out.

**Fix:** add a row marking it out of scope: the launcher never signals processes it didn't start.

## Summary

There are two design blockers:
- **F1:** a repo override can choose the binary that runs.
- **F2:** the Installer tests can't pass with the source-install design.

F3 through F6 are important contract gaps that would cause wrong behavior or parity failures. F7 through F12 are small corrections, and F13 is a wording gap. The rest of the plan holds against the Python source: argv, scrub, markers, collisions, reset parsing, process-group teardown, the 84-name ledger, the Beans-modeled release chain, and the gate and gauntlet steps.
