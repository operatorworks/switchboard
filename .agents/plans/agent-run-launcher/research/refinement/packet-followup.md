# Focused constructive follow-up — revised agent-run plan

This is the ONE focused follow-up required after material corrections. Fresh session; read all revised numbered files and the shared request brief, verify each correction against source. No implementation/edits/builds or tags/PR. Do not read earlier seat reports/proposals/decision record or recursively delegate. Never use pkill, killall or pattern kills; signal only recorded owned PIDs/groups. No sudo, no secrets, at most4 jobs. No Grok CLI/opencode. Actual checkout main f64caeb3bad065e25ce322b64818c8499a8a93bd on plan/agent-run-launcher; Python spec ../spec; Beans reference /tmp/agent-run-beans-research at c9bc865aca18f077205077b2c35120025403b43e.

Selected architecture stays typed isolated launcher, dev-bundled parser, SQLite coordination and one system-Node ESM artifact. Changes below close concrete implementability gaps, not a new competition. Assess every R1–R17 correction as closed or still blocking with precise smallest correction/evidence. Pay special attention to new group anchor/status certainty, early-out leases, source-mode Node-free fixtures, embedded assets, tmux allowlist/self-entry/reservation, privacy rebinding, exact schemas and proof-required release admission. Preserve the user's84-test parity and hard constraints; note explicit extra safety/honesty cases. Confirm all18 requirement categories still have a location and acceptance. Avoid style-only findings. If no material issue remains say No material findings; otherwise distinguish a plan blocker from an implementation test gate. Never infer implementation success from the base gate.

## Consolidated corrections (no provider identities)

| ID | Evidence / source evidence | Accepted correction and verification location |
| --- | --- | --- |
|R1|independent evidence executable authority; source finding/source finding/source finding|02 rejects executable overrides in repo layers; trusted Git bootstrap; base/env only, forbidden resolved binaries; TS forbidden/executable subcases|
|R2|source finding privacy rebinding/Git ambiguity|02 retains layer-specific route ceilings, rejects reserved CLI aliases and ambiguous root failures; privacy regression subcases|
|R3|source finding group identity and probe deadline|04 private same-bundle anchor + independent auxiliary cancellation; STOP on unconfirmed cleanup; explicit nullable native status if anchor dies before IPC rather than inventing a code;102 count unchanged with subcases|
|R4|source finding/source finding/source finding ownership and finalization|01/03 all explicit-out writes acquire lease including parser failures; managed symlinks refuse; .end last, no false DONE|
|R5|source finding/source finding/source finding tmux|01/05 selfEntry exact Node/module, explicit env allowlist, hidden reservation60s, normal direct runId path, no token to models|
|R6|source finding live release admission; source finding tag|07 fingerprint-bound4-PASS proof enforced by release-check; tag explicit approvedSHA; docs separately names publication push|
|R7|source finding/source finding installer fixture|05/06 private fake checkout/private bundle; source linking pure POSIX with minimal PATH; real bin checked sequentially|
|R8|source finding assets and declarations|01/07 extension-bearing .sh/.txt assets, explicit text loaders,0755 shims, full license banner, remove orphan dev-import declarations|
|R9|source finding/source finding install invocation/paths|05 hidden asset-install mode; exact directory envs/source replacement flag; release wrapper records verifiedNode; portable temp directory with .mjs file; dangling symlink preserve|
|R10|source finding/source finding promote and activation|07 helper completion precedes bin activation; pins and private home in smoke/promote; fixed manifest grammar, exact duplicate counts; previous stable retained for owner recovery|
|R11|source finding metadata redaction|03 field-wise redaction only of free text/known long values, no global JSON rewrite; t/k/o fixtures retain metadata; long secret canaries|
|R12|source finding/source finding reset and wait|02 home snapshot/missing explicit routing failclosed;03 immediate impossible-maxwait refusal, invalid dates null, fixed offset and fold0/gap expectations|
|R13|source finding/source finding/source finding format/storage|03 exact waiting/reset-at spelling, logEXIT bytes, ordinary cli_exit reason, budget reasons, torn append preservation/refusal;01 DB filenames/private modes|
|R14|source finding/source finding types/runtime|01 runId/artifacts, SQLite timeout0 async retries, parser strict-type probe, generated negative typefixtures; correct exportanchor58–59|
|R15|source finding/source finding count/sequence/cap|06/10 incremental tests84 then additions when fixtures exist, final102 at09;09 shared semaphore prevents nested16 jobs; preserve Python timing bounds|
|R16|source finding/source finding live/gate|08 fixed explicit routing/noargs behavior, real marker asserted only in.end;09 private mount workaround rather than failed env-only recipe|
|R17|source finding other refinements|07 release-check fixtureable helper and distinct concurrency group;08 historical unrelated process question out-of-scope|


## Read these revised files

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

## Work hashes

- 01-types-and-boundaries.md: 9bfb0ecb73fce99d947a92008ecacc1e1b9437eaeea7980cdbd8378fc5ae972a
- 02-routing-and-commands.md: 71df5752030cf089c80588a33f931b7a52b96b78894f3d4198eee8135f55b811
- 03-state-limits-and-artifacts.md: 9088a5af995ddae90b08d564aaa935c0fe7da35379544f8f4d91d83260976854
- 04-process-supervision.md: de1202b919877a294683602012f15bcc610c4d91c8b9be7571dbb855e6d49367
- 05-cli-shims-and-installation.md: cabf83ff6e912ba9e002717497da7d2af6e189a0bcd530be344e190c51788dba
- 06-test-parity.md: bbb2f2e82a89f117a24b3f99551c374c32ad3d75d4b247976adede2a4f557825
- 07-release-and-distribution.md: 218764976512a80daf888f97bb4c57292abfc7977cc20a16687eaca68e222df5
- 08-documentation-and-live-proof.md: eb4aa2f1add17dcfaaf677d1a3b5f7d3e46b437fadf2f09934d5b813ed4af334
- 09-verification-and-review.md: b13193520ad7bca8ab7ef413a739c3072f8889ee7a7de255c75f1fb43f9abb32
- 10-execution-handoff.md: 6dac01e2c7d06bbcd24e1173adc9f156694127a3a404a7e30ea27acfbc4bb6c6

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
