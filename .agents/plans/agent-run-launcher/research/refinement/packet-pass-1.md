# Constructive refinement packet — agent-run TypeScript launcher

Improve the selected design while preserving the complete requested outcome and fixed constraints. This is a fresh refinement session, not another competition. Use the actual checkout and spec, read every numbered plan file, and verify claims. Return findings without implementing or editing any repository file. Do not read proposals, decision record, other reviews or previous reports. Do not invoke another panel or delegate recursively. Never use pkill, killall or pattern-based killing; signal only PIDs/groups you started and recorded. Never touch unrelated tmux sessions, use sudo, print secrets or use more than4 build/test jobs. Grok CLI and opencode are prohibited; you are the assigned independent seat.

Read request/constraints and source evidence in research/brief.md relative to .agents/plans/agent-run-launcher. The user's supplied Python source is ../spec (all named files and84 tests). Base main f64caeb3bad065e25ce322b64818c8499a8a93bd on plan/agent-run-launcher; no source changes. User explicitly wants a PLAN only, committed/pushed on that branch, no PR, no code/tag. Context false/false/not-appropriate. Beans pinned release reference is /tmp/agent-run-beans-research at c9bc865aca18f077205077b2c35120025403b43e. Read its four release files as needed.

Selected rationale (provider identities intentionally omitted): typed isolated runner, dev-bundled full TOML parser and lazy Node SQLite coordination avoid handwritten parser/stale-lock state. Single ESM artifact requires supported system Node; API and CLI share bundles, existing compiler config unchanged. New runtime under src/launcher and new bin; exact shared anchors in01. Current full local gate passed with private mount isolation from system Datadog injection; no tests of future code exist. See research/validation.md.

Map EVERY explicit requirement to a plan location AND observable acceptance, then report concrete blocking/improvement findings with priority, location, source evidence/gap, implementer failure mode and smallest coherent correction. Check all18 categories: CLI/API; routing/aliases/TOML/overrides/privacy; rotation/writer/seats/cli; limits/reset/wait; artifacts/exit collisions; timeout/stall/process/signal; shims; env markers; tmux; exact scrub; source install; all84 node:test mappings and102 total; release/bundle/version/manifest/install; docs/questions/defaults; gated exact live commands/proof; CI pins/minimal edits; large-risk gauntlet/PID safety; risks/rollback/#85-live-voice avoidance. Distinguish nonblocking live wording gaps from design blockers. Verify internal consistency and do not invent runtime code. No style-only preferences. If no material findings, state No material findings after the coverage map.

Numbered plan files in reading order (relative to checkout):
- .agents/plans/agent-run-launcher/00-overview.md
- .agents/plans/agent-run-launcher/01-types-and-boundaries.md
- .agents/plans/agent-run-launcher/02-routing-and-commands.md
- .agents/plans/agent-run-launcher/03-state-limits-and-artifacts.md
- .agents/plans/agent-run-launcher/04-process-supervision.md
- .agents/plans/agent-run-launcher/05-cli-shims-and-installation.md
- .agents/plans/agent-run-launcher/06-test-parity.md
- .agents/plans/agent-run-launcher/07-release-and-distribution.md
- .agents/plans/agent-run-launcher/08-documentation-and-live-proof.md
- .agents/plans/agent-run-launcher/09-verification-and-review.md
- .agents/plans/agent-run-launcher/10-execution-handoff.md

## Work-file snapshot hashes

- 01-types-and-boundaries.md: 6dc5ff5668ad752cb075ee8c5ba8e4033c26919747a60e12af1db417c353b60a
- 02-routing-and-commands.md: 92e8b9f56b322d96416afd387a210a4afae6284d806cb10e06333405b70af213
- 03-state-limits-and-artifacts.md: ac725e510232723d1216be1728da8287d71260ad7a5bb4b98c8c73c850808dfe
- 04-process-supervision.md: f0ec6ca43fd7020c003861168f90371e562705bb70193168158da5d605cc9452
- 05-cli-shims-and-installation.md: bcbc56ab0140a1e714ffc8339be156033c281c4f24279181ae2b9693c50525f5
- 06-test-parity.md: 4172ca370211ec80bd65e10e34c4b34410a1922df4d5e95e49075c927ff97e3e
- 07-release-and-distribution.md: bab189c28a0fb5435fbf7c0c4108f20781e32016d064727731fe0de1ed68a49a
- 08-documentation-and-live-proof.md: a62d1bda676faf77d00975e310c4d71dfcf3dbe492a2c48152e2dd9277923274
- 09-verification-and-review.md: 93933e2fb27918c98def1c5dc7141a93a13ac4c3a1665189563325e24ed5dd6c
- 10-execution-handoff.md: f193ceb8d0cbb4871a96c30d31c3f599c3e76f1808af48e7b82777ae1036b082

## Complete shared request brief

# Planning brief

Planning only. Base: operatorworks/switchboard origin/main f64caeb; branch plan/agent-run-launcher. The initial worktree is clean; author and committer are configured as requested. All new implementation symbols below are proposed.

## Request and fixed constraints
Port the entire Python agent-run launcher into this private TypeScript package. Read every file in ../spec: scripts/agent-run, tests/test_agent_run.py (84 test methods), config/spark-agents/routing.toml, config/shims/agy, scripts/install-agent-run.sh, README-dotfiles.md, design.md, audit.md, pr-body.md; also config/codex profiles. Python implementation wins over older design prose. Preserve 84 tests one-to-one using node:test under tests/launcher/*.test.mjs, plus explicit TS additions.

Application context supplied by user: has_active_users=false, backward_compatibility_required=false, feature_flags=not-appropriate. No question needed.

Keep launcher in NEW src/launcher tree, own ./launcher export and agent-run bin, never imported by root/core; no adapter imports or engine SDK dependencies. Change existing no-launcher boundary explicitly in boundaries, host-adapter-contract, README, reference. Name exact base lines for minimal shared file edits. Do not touch #85/frontend-restore or feat/live-voice, inspect or merge those branches, or implement source. New launcher tests, distribution files and docs may be proposed. Reuse bounded streams/diagnostics only if justified.

CLI families: Fable/Opus/Sonnet ONLY claude, Sol/Astra ONLY codex, Neon ONLY agy. Reject grok and opencode at config load (including overrides), despite existing host/opencode adapter. No caps: only limit logs, cooldown and failover. Unset CLAUDE_CODE_OAUTH_TOKEN for both claude and codex (explicit user strengthening of Python), otherwise scrub exactly per Python. No secrets printed. No committed hostnames, IPs, usernames, or home paths; refer to runtime homedir/XDG/env. Every generated prompt/reviewer/helper packet must forbid pkill and killall and permit killing only recorded owned PIDs/groups. Never run either prohibited command; no sudo. This is the authorized aarch64 build machine; jobs <=4.

Cover CLI flags/API types first; strict routing, nested overrides and privacy narrowing; Sol/Neon task rotation; failover/writer/seats/cli; limits/reset timezone parsing/agy usage/cooldown waiting/no-wait 75/max-wait; all logs/status/end formats/exit collisions; timeout/stall log+group CPU+git digest/group TERM->KILL/leftovers/signals; test timeout shims/global options/wrap_all/name validation and agy PATH shim; all AGENT_RUN markers and APM false; opt-in tmux isolated names; installer link/codex profile/opt-in default behavior; release pipeline and installation; docs/open questions/defaults; exact gated live CLI commands plus stub failover and proof path; CI pins; large/risky review-gauntlet; risks and subtree rollback.

Release research: fresh clone of github.com/operatorworks/beans in /tmp/agent-run-beans-research at c9bc865aca18f077205077b2c35120025403b43e. Read docs/release.md, .github/workflows/release.yml, distribution/install.sh, distribution/manifest.py there. Model validate -> ci -> build -> package -> publish -> smoke -> promote, annotated vX.Y.Z on main, matching version, GitHub assets/schema1 fixed-format SHA256 manifest, POSIX installer with BASE_URL/INSTALL_DIR/INSTALL_VERSION, bundled Node artifact Node >=24.22.3. Decide pinned bundler and TOML parser (zero runtime deps), version ownership with private=true and no npm publication. No tag now; plan ends with exact future tag command. No PR now.

## Repository map/evidence
package.json:2-4 private/version; exports:10-61; files:66-73; engines/packageManager:74-77; scripts:78-106; devDependencies:107-126. npm test line83 uses tests/support/native-sdk-tripwire.mjs and tests/**/*.test.mjs. verify line84 runs lint/check/test/build/package/codex/agui/compiler. tsconfig.json includes src/**/*.ts, strict NodeNext ES2022, declarations. .node-version already24.22.3. .github/workflows/ci.yml already pins Node24.22.3/npm11.19.1; triggers PR/main/manual but lacks workflow_call. scripts/verify-package.mjs validates export map, dependencies, package content. Existing tests use node:test with .mjs. Root src/index.ts must remain untouched. Native/AG-UI/frontend-restore adapters and fixtures are out of scope.

Read actual files before claims; brief is orientation, not a source substitute. Return one complete proposal without editing anything. Never read other proposal reports; never recursively invoke panel. Do not run implementation or builds for this planning task. NO pkill or killall; only signal PIDs/process groups you started and recorded. Return evidence, proposed interfaces/state ownership/flow, ordered work, tests, migration/errors, tradeoffs and a viable alternative. Keep portable paths in response.
