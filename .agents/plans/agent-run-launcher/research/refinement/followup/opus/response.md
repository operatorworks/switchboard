**Verdict: not clean yet.** There are four small plan blockers, and each one is a sentence or a paragraph to fix. The architecture holds, and none of the four touches the 84-test parity. Of R1–R17, 13 are closed, R3 and R6 are still blocking, and R5 and R13 have one gap each.

I checked the inputs before reviewing:
- **Checkout:** HEAD is `f64caeb3…` and the tree is clean.
- **Hashes:** all ten work-file hashes match the brief.
- **Sources read:** the 11 plan files, the Python launcher, its tests, the shipped routing, the agy shim, the installer, the Beans manifest writer and installer (at `c9bc865`), and the repo's `package.json`, `ci.yml`, `tsconfig.json`, `verify-package.mjs` and doc anchors.
- **Probes run:** two only. `node:sqlite` with `timeout:0` and `BEGIN IMMEDIATE` works on Node 24.22.3 with no ExperimentalWarning. The bubblewrap mount that masks `/etc/ld.so.preload` runs without privileges.
- **Not run:** no builds, gates or tests. Nothing here implies the implementation works.

## Plan blockers

**B1 (R3, file 04): the supervisor's own CPU counts as progress.** The progress check sums CPU for every process in the recorded group, and by design that group now includes the Node supervisor.
- **Why it matters here:** this host injects Datadog tracing into Node processes twice over: `/etc/ld.so.preload` and a `NODE_OPTIONS` that loads dd-trace. An injected supervisor can keep using a little CPU, which resets the stall timer, so stalls may never fire.
- **Why the tests won't catch it:** the recorded gate runs inside the mount that masks the preload file and unsets `NODE_OPTIONS`, so it would pass while real stall detection is broken.
- **Fix:** leave the recorded supervisor PID out of the CPU sum. Add a subcase to the existing stall test where the supervisor is deliberately busy.

**B2 (R5, file 01): the API path has no defined re-entry file.** `selfEntry` is defined as the running CLI module, but `runTask` runs from the `index.js` bundle, and importing that bundle has no side effects, so it can't host supervisor mode.
- **Risk:** an implementer reaching for `process.argv[1]` would re-launch the host application with `--internal-supervise`.
- **Fix:** the API resolves the sibling `cli.js` from its own module URL (realpath), never from argv. Use `process.execPath` only when it is a real Node binary (not an Electron or single-executable host). Otherwise refuse with a config error before anything is spawned.
- **Test:** run `runTask` from an installed-consumer script whose own argv is unrelated, inside the existing API abort test.

**B3 (R3/R13, files 03 and 04): two status rules contradict each other.**
- 04 says an unconfirmed cleanup returns STOP 1 (`reason=cleanup-unconfirmed`).
- 03 says a launcher signal always returns 143 and a timeout always returns 124.
- Nothing says which wins when both happen, or what `run.log` gets on its `EXIT=` line when the native status is null.
- **Fix:** cleanup-unconfirmed replaces only DONE, ordinary failures and failover. 124 and 143 keep their codes and add `cleanup-unconfirmed` to the reason line. `run.log` writes a fixed `EXIT=- (<cli>)` when the status was never observed.

**B4 (R6, files 07 and 08): the live proof binds to sources, not to the bundle it ran.** Release admission compares a fingerprint of source files, but the live driver runs whatever `dist/launcher/cli.js` is on disk. A stale build could produce a PASS that admits newer sources.
- **Fix:** `build-launcher` embeds that fingerprint in the bundle. The driver refuses unless the embedded value equals a fresh fingerprint of a clean tree, then records it.
- **Related ordering note (not a blocker):** run the live proof after the second review-gauntlet pass. Fixes from that pass will otherwise make the proof stale, which `release-check` does catch.

## Implementation test gates (no plan change needed)
- **Git root detection (R2):** "positively identified non-Git" still needs a concrete rule. Suggested: no `.git` entry at the repo or any ancestor, no `GIT_DIR`/`GIT_WORK_TREE` set, and git run with `LC_ALL=C`. A dubious-ownership exit 128 must be config error 2 and never treated as "not a repo".
- **Clock-only resets (R12):** in a repeated (fold) hour, Python's clock-only path keeps the fold of `now.astimezone(tz)`, so "always fold 0" is slightly off there. Pin this with a test fixture.
- **Bubblewrap gate (R16):** the mount works. The recipe calls a private Python driver, but it can wrap `npm ci && npm run verify` directly.

## R1–R17 status

| ID | Status | Evidence |
|---|---|---|
| R1 | Closed | Executables only in the base/env layer; forbidden names checked at both the named and resolved target. |
| R2 | Closed (gate above) | Python lets a repo layer replace the base privacy allowlist (`merge_config`, around line 231 of the Python script), so the new ceilings are a real tightening. The shipped routing sets no privacy, so no test conflicts. |
| R3 | **Blocking: B1, B3** | No Python test checks `exit_code` on a forced-kill path (only the ok and limit cases, tests :285/:307), so a nullable status is parity-safe. |
| R4 | Closed | Python's reused-out test checks specific files, not a directory listing (:973), so the lease DB file is safe. |
| R5 | Closed for CLI/tmux; **B2** for the API | Python passes all `AGENT_RUN_*` variables to tmux (:1059). Tests only check `STATE_DIR` and `ROUTING` (:539/:863/:962), so the narrower allowlist is fine. List it as an explicit deviation in docs. |
| R6 | **Blocking: B4** | Explicit-SHA tag command and a separate publication push are both present. |
| R7 | Closed | Python installer tests use `PATH=/usr/bin:/bin` (:1035), consistent with a Node-free source mode. |
| R8 | Closed | `verify-package.mjs:34` only allows `.js`/`.d.ts` from dist; `:169` rejects every non-exported dist subpath, which is consistent with exporting only `./launcher`. |
| R9 | Closed | |
| R10 | Closed | |
| R11 | Closed | The only matched-text assertion is "usage limit" in `matched_text` (:311). |
| R12 | Closed | Python already refuses an over-budget max-wait immediately (:946). |
| R13 | Closed except the null-status token (B3) | Python's `EXIT=` log line, reason strings, signal reason and waiting status lines (:799/:993/:967/:1027/:950) all match. |
| R14 | Closed | `package.json` export anchors 58–59 are correct; `node:sqlite` probe passed. |
| R15 | Closed | Per-class counts match exactly (3+5+2+10+5+4+2+4+6+4+5+9+16+6+3 = 84); 84 + 18 = 102. |
| R16 | Closed | Bubblewrap probe ran; live pins use any alias (`candidates()` accepts any `--model`). |
| R17 | Closed | `ci.yml:12–14` uses the workflow/ref group; the release workflow's literal group avoids it. |

## The 18 requirement categories
Every category has a home file and an acceptance gate:

| Category | Plan file | Acceptance gate |
|---|---|---|
| CLI flags and API types | 01, 05 | API isolation test |
| Strict routing, overrides and privacy | 02 | Routing, guard and regression tests |
| Rotation | 02, 03 | Rotation tests, concurrent-rotation test |
| Failover, writer, seats, `--cli` | 02 | Failover tests |
| Limits, reset times and waiting | 03 | Parsing and limit tests |
| Logs, `.end` and exit codes | 03 | Exit-collision tests |
| Watchdogs and teardown | 04 | Watchdog, teardown and progress tests |
| Test and agy shims | 05 | Shim and agy-shim tests |
| `AGENT_RUN` markers and APM flag | 02 | Environment tests |
| tmux | 05 | tmux tests |
| Installer | 05 | Installer tests |
| Release pipeline | 07 | Distribution tests |
| Docs and open questions | 08 | Docs agree, links resolve |
| Live proof | 08 | Four PASS lines, live-gate test |
| CI pins | 01, 07, 09 | Existing CI jobs unchanged |
| Review gauntlet | 09 | Two passes with dispositions |
| Risks and rollback | 00, 09 | Rollback gates |
| Boundary, scrub and no-pkill rules | 01–04 | Isolation and secret-canary tests |

## Hard constraints and deliberate deviations
The 84-test parity and all hard constraints are preserved: Codex OAuth scrub, grok/opencode refusal, no caps, pkill/killall wording in every prompt, Node ≥24.22.3, at most 4 jobs.

These deviations are deliberate safety or honesty additions, and none breaks any of the 84 Python assertions I checked:
- extra-flag allowlist and reserved alias names
- privacy ceilings and fail-closed Git probing
- nullable `exit_code` plus a separate termination signal
- cleanup-unconfirmed STOP
- output leases and refusing foreign symlinks
- field-wise redaction and the JavaScript regex contract
- narrower tmux environment, `.end` written last, and `.end` on argument-parse errors
