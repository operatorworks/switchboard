# Implementation status

2026-12-15: implementation COMPLETE for01–07 and08 documentation. Live proof and two fresh gauntlet passes PENDING. Release/adoption remains blocked by the pending proof page and release admission. No PR, tag, release, main push or visibility change is part of this delivery.

Tested implementation commit: `a0e83a1dbdb63ac28a9ab527527d01132b26fb92`. The following status-only commit changes no launcher inputs. Input fingerprint: `779fadf266f93cf0cd0a4e6206cc0953b37bd6975101284e5a424fe33822db1f`. The existing research/refinement hashes continue to identify the original plan packets; they are not hashes or approval of implemented code.

Frozen Python source inventory:17/17 exact SHA256 matches. The checked-in ledger has84 unique named Python counterparts and18 additional TypeScript tests,102 default launcher registrations, no skips/placeholders. Node24.22.3, npm11.19.1, Linux aarch64. Git author and committer verified as Matt Spurlin <mattsp1290@gmail.com>.

## Commands and final results

The final gate and bundle smoke ran locally with four-CPU affinity, MAKEFLAGS=-j4, CARGO_BUILD_JOBS=4, CMAKE_BUILD_PARALLEL_LEVEL=4, GOMAXPROCS=4. One node:test file worker; only the explicit contention operations use four cooperating processes. The native SDK tripwire remains unchanged.

The gate used the plan's private preload mask, without sudo or a host change:

```sh
source "$HOME/op-ci/notrace.env"
bwrap --bind / / --dev-bind /dev /dev --proc /proc --ro-bind /dev/null /etc/ld.so.preload --die-with-parent env -u NODE_OPTIONS DD_INSTRUMENT_SERVICE_WITH_APM=false python3 /tmp/launcher-gate-driver.py
```

That private driver ran these exact child commands sequentially, stopping on any failure:

| Command | Result | Counts |
| --- | --- | --- |
| `npm ci` | PASS, exit0 | Clean pinned install; existing audit warnings observed |
| `npm run lint` | PASS, exit0 | No warnings/errors |
| `npm run check` | PASS, exit0 | Root and all existing adapter type checks |
| `npm test` | PASS, exit0 |938 passed,0 failed,0 skipped |
| `node --import ./tests/support/native-sdk-tripwire.mjs --test --test-concurrency=1 'tests/launcher/**/*.test.mjs'` | PASS, exit0 |102 passed:84 mapped+18 TS;0 failed/skipped |
| `npm run verify` | PASS, exit0 |938 passed,0 failed/skipped; build/package/guarded Codex/AG-UI/compiler all pass |
| `git diff --check` | PASS | No whitespace errors |

Verify's guarded Codex gate passed38/38 named tests,0 refusals,3 clean exits;20 inert controls behaved as expected. AG-UI verified31 events,98 definitions and219 pinned fixtures. Installed compiler/package controls passed; this does not claim live native compatibility or confinement. Installed launcher verification covers SDK/parser-free import, bin help/version/dry-run, actual stub API dispatch from unrelated argv through the sibling CLI, public declaration closure, strict positive types and rejected invalid CLI types. Existing installed consumer suites report165,26,4,39,11,16,3,11,16,3,19,11,12 passing tests respectively, with zero failures/skips; these nested checks are not added again to the938 root count.

The final full verify ran after the ownership/type/I/O completion corrections. Earlier editing failures were fixed: routing/command run7/8 (fixture prototype/default assumptions), process run13/15 (Git baseline timing and inherited fixture pipes), guard/regression run25/27 (privacy rejection expectation and relative preload re-entry), and focused API/distribution/tmux run8/9 (fixture incorrectly expected STUB_DIR to cross env -i). The final suite and full gate supersede those runs. Anchor-loss coverage now verifies a dead controller/anchor cannot release output while recorded group members remain live. Other checks include four-process state contention, torn-tail refusal, double signals, observer isolation, secret canaries and an executing tmux server-secret probe.

No Docker-backed native gate was needed: native/SDK/Codex fixtures and protected frontend/core/adapter sources are unchanged. No real model CLI was called. No Grok CLI or opencode was used. All helper/agent prompts restrict killing to recorded owned PIDs/groups; no pkill, killall or sudo command ran.

## Standalone bundle and installer smoke

```sh
node scripts/build-launcher.mjs --standalone
BASE_URL="file://$SMOKE_ORIGIN" node distribution/manifest.mjs release/agent-run.mjs "$SMOKE_ASSETS/agent-run-manifest.json"
BASE_URL="file://$SMOKE_ORIGIN" INSTALL_VERSION=v0.1.0 INSTALL_SCRIPT="$PWD/distribution/install.sh" node distribution/smoke.mjs
```

`SMOKE_ORIGIN` and `SMOKE_ASSETS` identify the private mkdtemp fixture's origin and download/v0.1.0 directory. The actual commands used explicit absolute temporary arguments, with the same four-job/preload environment as the gate. PASS, exit0: POSIX installer SHA256 verification, installed version/help, installed dry-run, fully stubbed codex-limit→agy-success failover, tampered checksum rejection preserving the prior working binary, and standalone/package CLI byte equality. No model/network call occurs in this file:// smoke. Native qualification is separate.

Artifact SHA256: `b9d26cf478d555d8043e60e86d365be379ae0e1020b15a1c8e875434fca8b78e`. Both public bundles embed the full parser license and expose only Node builtins externally. The generated release build directory was removed after copying its artifact to private smoke evidence; no binary is committed.

## Next session and exclusions

Run the required independent panel sizing and two full gauntlet passes with Opus/Claude, Sol/Codex and Neon/agy. Then rebuild final inputs and perform08's three real happy paths plus the fully stubbed proof, recording the strict fingerprint/version/artifact-bound proof JSON. Any fixes invalidate prior proof. Authentication/quota failures remain BLOCKED/NOT RUN, never PASS. No actual release workflow was dispatched; HTTPS publication/promotion and arm64 runner availability remain release qualification gates. Owner approval must bind the final merged SHA and version before any tag.

Still deferred as planned: macOS/Windows execution qualification, arbitrary Python regex compatibility, real quota exhaustion, remote execution, SDK launcher integration, telemetry forwarding, automatic updates and cleanup of unrelated/resumed or intentionally escaped sessions. Retain current private files, state/history and worktrees.
