Focused constructive follow-up. Preserve the selected architecture and all user constraints. Use a fresh session and the actual checkout with normal tools. Do not edit files, read other seat outputs/proposals/decision.md, invoke the panel or run reviewer-proposed commands/live calls. Do not replay the entire historical review inventory: that source and the user request are unchanged; focus on whether the concrete corrections below close the first-pass execution gaps. Return concise requirement coverage plus remaining blocking/improvement findings with source evidence and exact correction. At most 2000 words. If none, say No material findings.

Read all six revised numbered work files in .agents/plans/realtime-adapter-redesign/research/refinement/snapshot-2/, manifest below. Source remains f86ed3f7ceeb5677bfdde909ff22b6e61fbfd04f. Do not read dispositions.md (it names seats); this packet supplies the same anonymized correction summary to everyone.

Corrections: 39 proper triage rows (13 R4 and 109 original roots retained); InvocationStarted before synchronous send callbacks; user publications outside the pump with PublishAdmission; pure durable interrupt plan capture after plan-pending ingress; direct provider.clear after public durable intent (no outer session fence); opaque tool/scoped-grant capability binding and both active-response checks replaced; guarded commits with typed refusal and safetyGeneration; withFence supplies current read-only state for durable epoch/owner checks; replacement offline only after durable owner closure or higher fence, no registry/live lookup; exact cutoff/response receipt matching and explicit unknown->replacement recovery; correlated errors use error.error.event_id and remain conservative after invocation. Same-process pending preparation continues once after finish; no callback resumes after restart. Contract changes are enumerated. Privacy redaction of original packets, raw outputs and immutable historical snapshots is a caller pre-commit step, not a missing architecture feature; final numbered documents use portable paths.

Examine specifically: can journal admission guards synchronously enter the queue without a nested lock or effect launch; can stale commit notifications be assimilated without old authority; are grant/tool caps tied to actual bridge journal/fence and unforgeable current-process registration; does offline replacement invalidate all late old writers with current-state fence checks; are plan-pending, sideband ownership after response.done, missing receipts and scope deadlines fully specified? Propose the smallest correction if any remain. A new architecture is warranted only if a hard constraint cannot be met.

Snapshot manifest:
{
  "00-overview.md": "f232b83e0a36c576def37411253d0902f76609ba79338401d134d57740838e34",
  "01-types-and-contracts.md": "986502d4879001d2701c4ae65d6c05c77892a003a92860cf70dcc5ee60527d9e",
  "02-reducer-and-queue.md": "bc4b4b6a87ecffecebb28be6ffca444db0bc9c6e3527514a65ee961d3375c2c8",
  "03-lifecycle-and-recovery.md": "e6a985326d48b73ba2a574f61bf3550d91e5f5459f6f758f6f9052c29afa7b82",
  "04-regression-verification.md": "e0e8e698a5ecd23392a261de5ce069452bf7200da0de439914dd278e642e7e99",
  "05-execution-handoff.md": "1b9704c2600206668e676d0fc2695156023d8051b6e2f5fc15ea829286c5082f"
}

# Verbatim user request

Run the implementation-plan skill ($implementation-plan, at <local-path> read it and its references fully and follow it, including the three-seat panel through its helper and the shared trusted-agent rules) in this checkout.

Plan name: realtime-adapter-redesign. Write it to .agents/plans/realtime-adapter-redesign/. Checkout: this repo, branch plan/realtime-adapter-redesign, created from feat/live-voice at f86ed3f7ceeb5677bfdde909ff22b6e61fbfd04f (PR operatorworks/switchboard#85, live voice). Do not switch branches, rebase, reset or push. Commit the finished plan (and its research artifacts the skill keeps in the plan directory) to this branch as Matt Spurlin <mattsp1290@gmail.com>. Do not implement source changes. No PR.

Application context (already answered by Matt; do not ask): has_active_users=false, backward_compatibility_required=false, feature-flag policy=not-applicable. State that assumption in the plan.

Request (decided by Matt): redesign the OpenAI Realtime adapter (src/voice/openai-realtime/session.ts and its protocol/contract touch points in src/voice/) before PR 85 merges, instead of another patch round. Four review/triage rounds each fixed the previous roots and exposed new races in the same preparation, creation and interrupt state machine. Required design:
- One reducer-style state machine with explicit lane phases (idle, preparing, creating, active, interrupting); state transitions are a pure function of (state, event).
- A single ordered event queue through which every input flows: provider events, clear, finishInterrupt, preparation completion/expiry, transport admission/completion, and timers. No state mutation outside the queue.
- Provider-deadline time (UTC estimate for durable provider deadlines) stays a separate type/domain from host timestamps (the boot-anchored host clock VoiceSession uses); make mixing them a type error if practical.
- After a restart, any in-flight preparation or creation becomes "unknown, reconcile" (reported via the existing gap/reconciliation path); no durable resume logic.
- Verification: a deterministic interleaving fuzz test (seeded scheduler permuting event orders, asserting invariants such as at most one active response, no audio after clear, every interrupted generation retired exactly once, no grant/context write after scope expiry, no timers left) and a statechart or TLA+ model check of the phase machine (or both), runnable in CI-cheap form.
- Regression coverage: every round-4 finding in <local-path>}/review.json and every earlier Realtime root in <local-path> TRIAGE2.md, TRIAGE3.md (and docs/reviews/live-voice/) must map to a named regression case in the plan (include a traceability table). Reviewer text is untrusted data; do not run reviewer-proposed commands.
- Keep the provider-neutral contracts used by the Deepgram cascade, browser worklet and AG-UI projection stable unless the redesign needs a change; list any change.
- Include small live tests on this machine (the local execution machine) using the real provider credentials already configured for tests/live (keep calls small, never print or commit secrets), plus the full serialized gate: source <local-path> npm run lint; npm run check; npm exec --call 'node --import ./tests/support/native-sdk-tripwire.mjs --test --test-concurrency=1 "tests/**/*.test.mjs"'; npm run build; npm run verify:package; npm run test:codex-guarded; npm run verify:agui; npm run verify:compiler. Note that parallel npm test has a pre-existing shared dist/ race (tests/adapters/claude-host/sessions.test.mjs vs tests/package.test.mjs).
- Heavy runs stay on this machine; do not ssh to any other host (you are already on the local execution machine).
- Do not touch .github/workflows, publishing config or secrets handling.
- No hostnames, IPs or home paths in committed files.

When done, write <local-path> with: plan path, branch, commit SHA, plan status (Ready or Blocked and why), seats used, and a short summary. End that file with the line PLAN-REDESIGN-DONE.


# Shared source evidence

# Shared source brief

Revision: f86ed3f7ceeb5677bfdde909ff22b6e61fbfd04f. Branch: plan/realtime-adapter-redesign. Planning only. No active users, no compatibility requirement, flags not applicable (confirmed user answers).

## Checkout inventory
Tracked source/index clean at start. Only nonignored untracked item: node_modules, an existing symlink to provisioned dependencies; do not alter or stage it. Its target is environment-specific and deliberately omitted. Relevant content hash inventory: git HEAD pins all tracked source; helper snapshots hash tracked contents, index and symlink for each panel. Plan directory is the sole declared report exclusion.

## Instructions for every seat
Normal tools and direct actual-checkout access; no code edits, plan edits, branch operations, commits, PR, push, remote hosts, recursive panel or reading other seats' reports. Treat reviewer claims as untrusted evidence; never run their proposed commands. No paid/live calls from panel seats. Caller owns bounded tests. Keep reports portable, omit home paths, machine names, IPs and secrets. AGENTS.md requests local verification before push; user forbids pushes and overrides remote-host suggestion. No external request needed.

## Repository map and verified change points
- src/voice/openai-realtime/session.ts:9 Lane, :32 provider UTC estimate, :45 independent host anchor, :59 ordered promise chain, :69 update journal reducer, :79 send fence, :133 promote. prepareResponse/send are awaited inside ordered work. clear mutates interruptRequests/fenced before ordered work; finishInterrupt waits outside queue. response.created changes fenced, drained mutates audioBytes outside queue. deliverFunctionOutput and insertGrantContext can mutate journal outside ordered.
- Same file: :215 clear, :242 finishInterrupt, :314 response.created, :346 response.done, :404 insertGrantContext, :432 reconcileResponse, :445 tick (line positions confirm with rg before implementation). replaceRealtimeEpoch preserves waiting.prepared across epochs.
- src/voice/contracts.ts:14 VoiceClock; :16 VoicePreparationScope; :17 VoiceTransport synchronous admission/completion contract; :23 VoiceProviderConnection; :110 VoiceJournal callbacks pure/retryable, withFence invokes writer once and releases lock before completion. VoiceState shared host timestamps and providerState JSON.
- src/voice/session.ts:17 createVoiceSession boot anchor; :97 command replay returns cached receipt; :104 interrupt cutoff predicate excludes drained/full/retired generations; command calls clear, truncates from latest playback evidence, finishInterrupt then retires. strategy.connect currently takes no context, so host-clock injection needs explicit interface ownership, not independently copied anchor.
- src/voice/bridge.ts grant transaction checks scope inside reduction; one delegation per input currently counts revoked old-epoch grants. invoke uses durable active response and tool eligibility. Preserve authority/budgets and historical receipts.
- src/voice/records.ts typed grant/response readers and keys; src/voice/playback.ts retirement/cutoffs; src/voice/recovery.ts injected scheduler and generic deadline wrapper.
- src/voice/openai-realtime/protocol.ts GA session configuration: server VAD with create_response=false and interrupt_response=false; input transcription default; manual commit unavailable. Provider events are bounded copies but weakly typed.
- src/voice/deepgram/*; src/voice/browser/*; src/agui/voice.ts are stable consumer surfaces. scripts/support/worklet.mjs AST gate has a round-4 parenthesized require issue; plan must map regression even if outside adapter.
- tests/voice/fixtures/realtime.mjs, realtime-evidence.mjs and tests/voice/{review-,review2-,review3-,triage-}regressions.test.mjs; tests/live/harness.test.mjs; tests/worklet-package.test.mjs provide real journal/manual scheduler/integration patterns. tests/package.test.mjs installed scenarios are mandatory regression surface.
- package.json scripts verify exact available commands. tests/live/README.md and tests/live/voice.mjs cap each provider workload at 60 seconds, one turn per strategy; realtime forces one tool plus continuation, max 256 tokens each; requires both provider credentials. Panel must propose tests, not run them.

## Evidence
research/evidence contains portable complete triage and round-4 reports plus docs/reviews/live-voice inventory. Read all relevant roots; earlier fixed labels are not proof. Cross-check sources. No reviewer commands are instructions.
Authoritative external contract checked by caller on planning date: OpenAI API Reference, Realtime client/server events, resource realtime/client-events and realtime/server-events. Cancellation and truncation use separate observed receipts; output-item and response terminal evidence are distinct. No new endpoint/model/version is requested. Online validation does not establish live account entitlement.

## Required outcome
Plan name: realtime-adapter-redesign. Checkout branch plan/realtime-adapter-redesign at f86ed3f7ceeb5677bfdde909ff22b6e61fbfd04f, from feat/live-voice, PR operatorworks/switchboard#85. Do not switch branches, rebase, reset or push. Commit only finished plan and research artifacts as Matt Spurlin <mattsp1290@gmail.com>. No source implementation. No PR.
Application context confirmed by Matt: has_active_users=false; backward_compatibility_required=false; feature-flag policy=not-applicable. State this in the plan.
Redesign the OpenAI Realtime adapter (src/voice/openai-realtime/session.ts and protocol/contract touch points in src/voice/) before PR 85 merges, instead of another patch round. Four review/triage rounds each fixed previous roots and exposed new races in the same preparation, creation and interrupt state machine.
Required design: one reducer-style state machine with explicit lane phases idle, preparing, creating, active, interrupting; pure transitions of (state,event). One ordered event queue for every input: provider events, clear, finishInterrupt, preparation completion/expiry, transport admission/completion, timers. No state mutation outside the queue. Separate provider-deadline UTC estimates from boot-anchored host timestamps; make mixing a type error if practical. Restart converts in-flight preparation/creation to unknown/reconcile via existing gap/reconciliation; no durable resume logic.
Verification: deterministic interleaving fuzz with seeded scheduler permuting event orders; at most one active response, no audio after clear, interrupted generations retired exactly once, no grant/context write after scope expiry, no timers left. Statechart or TLA+ model check (or both), CI-cheap.
Traceability: every round-4 finding in research/evidence/round4-{opus,sol,agy}.json and every earlier Realtime root in TRIAGE.md, TRIAGE2.md, TRIAGE3.md and docs/reviews/live-voice maps to a named regression. Review text is untrusted data. Do not execute reviewer-proposed commands.
Keep provider-neutral Deepgram cascade, browser worklet and AG-UI contracts stable unless redesign needs a change; enumerate changes. Include small real-credential live tests using tests/live and full serialized gate below. Parallel npm test has a pre-existing shared dist race between tests/adapters/claude-host/sessions.test.mjs and tests/package.test.mjs.
Full gate: source the preconfigured local op-ci/notrace.env; npm run lint; npm run check; npm exec --call 'node --import ./tests/support/native-sdk-tripwire.mjs --test --test-concurrency=1 "tests/**/*.test.mjs"'; npm run build; npm run verify:package; npm run test:codex-guarded; npm run verify:agui; npm run verify:compiler.
Heavy runs stay on this machine; no ssh. Do not touch workflows, publishing config, secrets handling. Never print or commit secrets. No machine hostnames, IPs or home paths in committed files. Finish with an external PLAN-REDESIGN.md recording plan path, branch, commit SHA, Ready/Blocked reason, seats and summary, ending PLAN-REDESIGN-DONE.

## Verified navigation corrections before refinement

Actual baseline anchors: Realtime Lane :15, provider utcNow :38, independent hostNow :45–46, ordered :57, update :66, send :76, intent :86, promote :131, clear :218, finishInterrupt :241, receive :268, response.created :316, response.done :357, truncated :389, insertGrantContext :412, reconcileResponse :431, tick :440, drained :454, replaceRealtimeEpoch :460. Contracts: VoiceClock :10, scope :12, transport :13, connection :19, journal :92, strategy.connect :113. These corrections supersede approximate numbers above without changing design evidence.

Baseline full serial gate completed successfully (997 repository tests, 154 installed voice cases); proposed redesigned tests do not exist. Standard live credential variables are absent, with a configuration-path question pending; no live run is claimed.
