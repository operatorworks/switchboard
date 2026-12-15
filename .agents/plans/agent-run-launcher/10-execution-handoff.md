# 10 — Execution handoff

Current implementation status: Scoped implementation and local validation complete; live proof and two gauntlet passes pending. See [validation and handoff](implementation-status.md). The original execution requirements below remain historical planning evidence.

This is a plan, not authorization to implement during the planning task. Start future implementation from main after verifying the pinned source and plan evidence, in the branch authorized for that implementation session. Do not switch/touch other branches in the present session. Preserve has_active_users=false/backward_compatibility_required=false/feature_flags=not-appropriate and overview digest; do not re-ask.

## Dependency-ordered packages

| Order | Prerequisites | Change surface / goal | Verification and done signal |
| --- | --- | --- | --- |
|1 /01|main source/plan snapshot valid|types.ts,index.ts API skeleton; package bin/export and boundaries/doc carve-out; private/dev-only bundling setup|minimum help/version bin and bundle wiring land together, parser strict-type probe and public type fixture compile; root has no launcher edge; no SDK/core import; package export/bin assertions pass|
|2 /02|1|config/routing/commands/environment and embedded routing assets; exact schema, family and extra restrictions|routing/commands/environment mapped tests and TS forbidden/parser/executable subcases; dry-run launches no model or tmux|
|3 /03|1–2|SQLite coordination, atomic state/artifacts, reset/limit parsing and wait contracts|rotation/failover/parsing/limits tests;4-process contention/max-cooldown/whole JSONL/owner-crash tests|
|4 /04|1–3|process/activity/run modules with owned detached groups, monotonic budgets and idempotent drain|timeout/stall/CPU/git/TERM/HUP/INT/second-signal/leftover tests; no owned live group when API resolves|
|5 /05|1–4|CLI/bin, source install helper, test/agy shims and optional tmux|all installer/shim/tmux tests; real files/foreign links preserved; CLI aliases/flags stable|
|6 /06|incremental2–5|complete84 parity counterparts +18 new checks with private fixtures/temp bundles|84 parity cases plus available TS cases pass behind unchanged tripwire; sorted ledger has84 unique Python names; distribution/live-gate cases complete in7–8|
|7 /07|1–6|esbuild entries, package notices, standalone .mjs, manifest/POSIX installer and release workflow|installed tarball/API/bin and standalone smoke pass; file:// installer tamper/rollback tests; manifest exact bytes|
|8 /08|1–7|launcher/release/open-question docs and integration driver/proof|links/defaults/contracts agree; absent gate/CI causes no calls;3 real happy paths+stub failover PASS before adoption/release|
|9 /09|1–8|CI workflow_call and local/large-risk review evidence|all102 top-level launcher tests, npm ci && npm run verify; two complete fresh3-seat gauntlet passes with dispositions; release dry-run builds/packages|

Write tests alongside each unit, not after all behavior. Code generation, state/process ownership and bundle/public types are sequential shared boundaries; do not run tests while another agent is changing them. If future implementation uses parallel work, assign nonoverlapping documentation/fixture areas only after interface contracts settle; no parallel agents are required by this plan. Never share dist cleanup among test suites. Build/test only on the authorized machine, at most4 jobs, no sudo; record every spawned PID and never use pkill/killall. No native SDK or Codex fixture changes are needed.

## Readiness and regression gates

Before implementation: verify source-inventory against the supplied Python spec, base main and branch scope, exact tool pins, clean/owned worktree and public source anchors. If source material changes a hard constraint, rerun design selection/refinement as required by the planning skill. If the external spec is unavailable, obtain the frozen source rather than guessing assertions. No product decision is pending; native wording and actual API support remain explicit validation gates.

During implementation: each package passes its named targeted cases and `npm run lint && npm run check && npm test`. Before every branch push run `npm ci && npm run verify`, inspect git diff --check and staged path scope; commit as the configured owner, fast-forward push only to the authorized branch, and verify remote equals intended SHA. Current planning task prohibits opening a PR; a future implementation session may authorize its own normal PR workflow. Run Docker-backed gates only if native/Codex code is touched, which should trigger scope review rather than accidental expansion.

Before release: complete09's independent Opus sizing and two gauntlet passes (Opus/Claude, Sol/Codex, Neon/agy), all material dispositions,08's three real CLI tasks/stub failover proof, supported Linux install qualification and a main release dry-run. User/repository owner approves the concrete version and merged SHA before tag publication. Keep private:true and never publish npm. Do not create a tag in this planning session. A failure of live auth/quota is BLOCKED/NOT RUN with retry evidence, never a passing probe. Real limit exhaustion experiments are excluded.

## Definition of done for future implementation

One typed ./launcher API and agent-run bin use the same runner. All84 behavior methods and18 additional tests pass; no test loads a native SDK; all existing verify checks pass. Families, privacy, scrub and ownership are enforced before dispatch; no cooldown cap management exists. Every owned child group drains before terminal result and .end. All schemas/exit collisions match03, and intentional deviations are documented/tested. Launcher never imports adapters/core/root and those never import it; existing adapter contracts are unchanged. Standalone bundle runs without checkout/node_modules on supported Node. Release manifest is fixed-format schema1; POSIX install verifies digest/origin/version before atomic activation. Gated live proof and large/risky review are recorded without secrets/machine literals. Docs agree and rollback is an additive-subtree deletion plus exact shared-line reversions. No #85/live-voice work is touched.

Deferred: macOS/Windows qualification, arbitrary Python-regex compatibility, real quota exhaustion probes, Datadog forwarding, remote execution, SDK launcher integration, automatic updates, telemetry instrumentationScope version changes and cleanup of intentionally detached sessions. Retain known limitations and non-blocking question defaults08 rather than expanding scope.

After the owner approves the implemented0.1.0 version and tested main SHA, the plan ends with this future tag command (not executed now):

```sh
git tag -a v0.1.0 "$APPROVED_RELEASE_SHA" -m "agent-run v0.1.0"
```
