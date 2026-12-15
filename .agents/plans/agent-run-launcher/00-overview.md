# agent-run launcher implementation plan

**Current status: scoped implementation COMPLETE.** Units01–07 and the documentation from08 are implemented and locally validated. Live provider proof and both gauntlet passes are PENDING for the next session; adoption/release remains blocked. No tag, release, PR, main push or visibility change occurred. See [implementation status](implementation-status.md).

The planning narrative below is historical; its original authorization, review packets and hashes describe the plan, not an implementation review.

Original planning status: Ready — implementation plan complete; implementation had not occurred at plan delivery. This commit series contains planning documents only. Target is operatorworks/switchboard at origin/main f64caeb3bad065e25ce322b64818c8499a8a93bd; planning branch plan/agent-run-launcher. Repository-inferred change type: new executable subsystem, new public subpath, deliberate package-boundary expansion and release infrastructure, with behavior/security/process risks classed large/risky.

## Application context

```json
{
  "application_context": {
    "has_active_users": false,
    "backward_compatibility_required": false,
    "feature_flags": "not-appropriate",
    "confirmation_digest": "ada608cfc92ad226068258019e6abc921d8815c526da5327739e1d1848910f0c",
    "confirmed_at": "2026-12-15T03:40:00Z"
  }
}
```

These values were supplied directly in this invocation and recorded at intake; they are assumptions for implementation, not questions to reopen. No active-user migration, compatibility shim or feature flags are required. The84 Python tests still define behavioral acceptance. Preserve routing/state/artifact schemas, with explicit documented strictness/safety additions.

## Outcome and measurable acceptance

Port Python agent-run to TypeScript **inside this package**, with `agent-run` bin and typed `./launcher` API (`runTask`, `loadRouting`, `planTask`). Every one of84 Python methods has a named node:test counterpart in [06](06-test-parity.md); add18 explicit TS checks for102 default launcher tests. Keep existing npm test/native-SDK tripwire and npm run verify integration. Record three real CLI happy paths plus one fully stubbed forced-failover proof before release/adoption. A single bundled Node artifact installs from GitHub Releases after SHA256 verification, with tagged package version and no npm publication.

Hard gates: Fable/Opus/Sonnet only claude; Sol/Astra only codex; Neon only agy; grok/opencode config refused. Review seats never cross family. No caps, only observed limit/cooldown/failover. Scrub exactly Python plus requested Codex OAuth removal. Never print secrets or commit host-specific IPs, hostnames, usernames or home paths. Every generated/reviewer/helper prompt forbids pkill and killall and allows killing only recorded owned PIDs/groups. All new runtime code/templates live in new src/launcher/, with new bin; tests/distribution/docs/build helpers are isolated additive infrastructure. Only01's exact existing-line edits are permitted.

## Repository-grounded findings and selected design

Python scripts/agent-run is1118 lines; tests/test_agent_run.py is1147 lines,15 classes/84 methods. Full external source hashes are in [source-inventory](research/source-inventory.json); portable evidence/source pointers are in [brief](research/brief.md). Read the Python scripts, all tests, routing, agy shim, installer, Codex profiles, README-dotfiles/design/audit/pr-body in full. Python code wins over older prose: opt-in tmux, wait only before attempts, task-local rotation, CLI-wide cooldowns, and reserved child exit collisions.

Current package is private0.0.0, has no runtime dependencies or bin, already pins Node24.22.3/npm11.19.1, and includes src/**/*.ts. Test glob already covers nested .test.mjs behind a native-SDK tripwire. Package verification asserts exact exports/files and rebuilds dist during npm test, so launcher tests need private temporary bundles. No tsconfig edit is necessary. HostAdapter's documented no-launcher and host ownership statements need a precise separate-subsystem carve-out; contracts and adapter code remain unchanged.

Select Sol's typed isolated runner, bundled parser, short SQLite coordination transactions and private group anchor, simplified to a single ESM release artifact requiring system Node. [Decision record](research/decision.md) scores all three independent proposals, rejected alternatives and adopted ideas. esbuild0.28.2/smol-toml1.9.1 are exact dev pins; both launcher API and CLI bundle parser/assets and expose only Node builtins at runtime. Core streams/diagnostics were evaluated and provide no fitting contract here; no core import is introduced. Node SQLite is built-in coordination, not a runtime package. No remote-host executor, workspace split, SDK abstraction, telemetry forwarding, quota manager or auto-updater.

```text
CLI argv / typed runTask
  -> validated routing + root/subdir privacy + family/extra restrictions
  -> candidate selection + task rotation + CLI cooldown wait
  -> owned detached supervisor group containing the CLI, scrubbed env, bounded test shims
  -> activity/deadline supervision -> TERM/KILL/reap
  -> classify -> append/atomic artifacts -> fail over or terminal .end

root/core/adapters   (no import edge to or from launcher)
launcher -> own modules + bundled TOML + node builtins
release tag -> validate -> ci -> build -> package -> prerelease -> smoke -> promote
```

The library root and adapters cannot start this subsystem by import. Launcher failover may repeat a task after partial file effects; it is not an exactly-once workflow engine. Its process-group guarantee covers only groups it started, not intentionally escaped sessions or launcher SIGKILL.

## Coverage, gates and assumptions

Opus/Claude CLI, Sol/Codex CLI and Neon/agy each completed an independent proposal, with unchanged tracked/nonignored repository state. No Grok/opencode ran and no usage-limit/native-agent fallback was needed. Requested models were opus, gpt-6.2-sol and gemini-4-neon-high; only Claude returned an independently reported identity (claude-opus-5-5). Refinement coverage and final reviewed packet SHA256 are recorded below after the shared review. Raw CLI traces/state snapshots remain outside the checkout; portable full responses/provenance are under research/. Later local corrections must be explicitly distinguished from reviewed snapshots.

Current proposal stage has no unresolved product decision. Implementation gates are102 default tests, full local verify, installed boundary checks, release bundle/installer fixture smoke, two-pass large/risky review-gauntlet and08's live proof before release. Limit wording for codex/agy remains unverified (non-blocking for code; first natural hit supplies evidence). SQLite cross-process behavior, timezone/DST handling, signal races and installer rollback need implementation tests; the planning-only SQLite smoke is not that proof. Node supports >=24.22.3 <25; Linux x86_64/aarch64 are first release qualification targets. Other OS execution remains unqualified. No external requests or new repository dependencies exist; Beans is only pinned research evidence.

Planning validation is in [validation](research/validation.md). If a required provider review, full gate or material design correction remains unresolved, retain Blocked status with exact recovery; do not infer successful execution from prose. The current task authorizes a plan-only commit/push to this planning branch, never a PR, implementation or tag.

## Work files

| File | Purpose |
| --- | --- |
| [01](01-types-and-boundaries.md) | Types first, state/build ownership, source boundary and exact shared edits |
| [02](02-routing-and-commands.md) | Routing/strict validation/task choices/commands/env scrub |
| [03](03-state-limits-and-artifacts.md) | Rotation/cooldown/wait/reset/log/end/exit contracts |
| [04](04-process-supervision.md) | Owned process lifecycle, watchdogs, signals, cleanup |
| [05](05-cli-shims-and-installation.md) | Bin flags, optional tmux, test and agy shims, source installer |
| [06](06-test-parity.md) | All84 mappings,18 additions, fixture/test strategy |
| [07](07-release-and-distribution.md) | Bundling/version/manifest/POSIX installer/release jobs |
| [08](08-documentation-and-live-proof.md) | Documentation defaults/open questions/exact live commands |
| [09](09-verification-and-review.md) | Local/CI gates, future large/risky gauntlet, risks/rollback |
| [10](10-execution-handoff.md) | Dependency order, stop/go gates and final definition of done |

## Conflict avoidance and rollback

Work only from main's pinned checkout. Do not inspect, merge, cherry-pick or modify origin/feat/live-voice or PR#85/frontend-restore. Do not touch frontend-restore implementations, tests or architecture doc, existing adapter/core sources or their SDK fixtures. New src/launcher/ plus a new bin supplies a separate subsystem;01 limits shared package/docs/CI edits to exact base-line insertions. Refresh anchors against main at implementation time and preserve concurrent additions rather than broad rewrites. Rollback is deleting the new launcher/bin/tests/distribution/helpers/docs/release workflow and reverting only those shared edits; user state, native history, retained worktrees and foreign install/config files survive. Published tags are immutable and no tag is created now.

## Reviewed packet

Constructive refinement pass1 packet SHA256: `69f794e6c889144b4ed83ef5a1e7b56480ddad81cd9d4672036f6d6af6d33604`. Snapshot paths and work-file hashes are in [packet](research/refinement/packet-pass-1.md). This records the reviewed selection, not implemented code.

Focused follow-up packet SHA256: `5bbe53bcf11a5e22bcde86bd35893c06a71cb3f5722b94abd68ac12d8f4af98d`. This revised snapshot incorporates the material pass1 corrections; [dispositions](research/refinement/dispositions-pass-1.md) list them. All3 focused results completed. Subsequent lead contract corrections are explicitly recorded in dispositions-followup.md.

## Final review and delivery status

All3 seats completed proposals, constructive refinement and the focused follow-up through their assigned CLIs. No usage-limit replacement was needed. The final reviewed packet is5bbe53bcf11a5e22bcde86bd35893c06a71cb3f5722b94abd68ac12d8f4af98d; [focused dispositions](research/refinement/dispositions-followup.md) distinguish later lead corrections from those reviewed bytes. They settle the remaining ownership/proof/format contracts; providers did not review the final local edits. [Final work-file hashes](research/refinement/final-plan-files.json) identify this delivered plan. No design blocker or product decision is left unresolved; runtime qualification gates remain explicit.

Delivery consists of9 numbered work files plus this overview and10 handoff,84 exact parity mappings and18 additional named TS tests. Proposed bin is agent-run; bundling uses esbuild0.28.2 with smol-toml1.9.1 dev-bundled into API/CLI, zero runtime packages. First future implementation action is01's types/minimum bundle and strict parser type gate. No implementation, tag or PR occurred.
