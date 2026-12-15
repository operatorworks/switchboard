# 05 — Execution handoff

Implementation has not occurred. Execute the numbered work packages in order on a fresh implementation branch chosen by the owner after this planning session. This planning session stays on its current branch and must not push or open a PR.

## Dependency order and review checkpoints

1. **01: types and contracts.** Define time domains, event/command tags, the phase union, opaque authority types, guarded journal commits and current-state fenced writer context. Update src/testkit/voice.ts qualification and existing withFence wrappers; preserve its release-before-completion contract. Add negative type checks and define reducer/model abstractions before replacing runtime logic.
2. **02: reducer and queue.** Replace the distributed adapter writers with one reducer and queue plus passive effect shell. Prove no awaited user/provider work blocks the pump and no async callback writes state directly.
3. **03: interruption/recovery integration.** Capture plan membership durably after synchronous clear fencing, retire captured generations atomically, implement offline durable epoch invalidation/higher-fence takeover and replacement, stale-interrupt recovery and restart unknown; route grants/context and shared clock through the selected contracts.
4. **04: verification and regressions.** Add the full traceability manifest, deterministic fuzz and bounded statechart checks; retain existing source and installed consumer behavior. Add the isolated parenthesized-require gate fix and explicit live cascade interruption ID.
5. **Integration gate.** Run commands below sequentially, perform the small live workloads, inspect public declarations and qualification summaries, and request implementation review only after all observable acceptance checks pass.

Do not parallelize any npm command that writes `dist`. Test-only model design can be developed independently after 01 freezes the event alphabet, but its integration waits for 02–03. Keep a single owner for reducer changes. No cross-repository dependencies or external requests exist.

## Full serialized local gate

Run on the current execution machine. Never ssh elsewhere. Set `OP_CI_ENV` to the existing local `op-ci/notrace.env` supplied by the operator; it is a local path variable and must not be committed. This is the portable spelling of the user's requested source command. Source it before running each gate session. Stop on the first failing command, fix or classify it with evidence, then rerun the affected gate. Do not treat the known parallel race as a source defect or weaken publishing checks.

```sh
source "$OP_CI_ENV"
npm run lint
npm run check
npm exec --call 'node --import ./tests/support/native-sdk-tripwire.mjs --test --test-concurrency=1 "tests/**/*.test.mjs"'
npm run build
npm run verify:package
npm run test:codex-guarded
npm run verify:agui
npm run verify:compiler
```

The serial runner puts `--test-concurrency=1` before the glob and preserves npm's execution environment. Plain parallel `npm test` has a pre-existing shared `dist/` race between `tests/adapters/claude-host/sessions.test.mjs` and `tests/package.test.mjs`. Do not edit workflows, scripts/package publication configuration or secrets handling to hide it. Docker-backed native isolation/qualification is unnecessary unless implementation unexpectedly changes native/Codex fixture code; that would require a scope review first.

Fast iteration after each package: `npm run lint`, then `npm run check`, then `npm exec --call 'node --import ./tests/support/native-sdk-tripwire.mjs --test --test-concurrency=1 "tests/voice/*.test.mjs" tests/live/harness.test.mjs tests/worklet-package.test.mjs'`. Newly proposed tests do not exist until implementation.

## Small live gate

Use only the already configured tests/live provider credentials and process environment. The user authorized these bounded providers/workloads. Do not source another application's credentials, show values, save raw frames/audio/transcripts, or change secrets handling. Follow `tests/live/README.md`. Build first. Once per strategy, sequentially, run:

```sh
SWITCHBOARD_LIVE_VOICE=1 node --test --test-name-pattern=cascade tests/live/voice.mjs
SWITCHBOARD_LIVE_VOICE=1 node --test --test-name-pattern=realtime tests/live/voice.mjs
```

Cascade uses at most six seconds of synthetic Aura input and one Nova-3/cascade turn; require a confirmed transcript, actual audio, Clear, socket retirement and late-audio fencing. Realtime uses the configured existing model, at most 256 output tokens per response, one forced deterministic tool execution and one tool-result continuation. It requires both provider credentials and actual function-output receipt plus positive audio, captions and completed terminal for that exact accepted continuation. Each probe has a 60-second deadline. No retries or automatic model fallback. Account rejection, missing credentials, provider failure or skip is not a live pass; preserve only local failure codes/numeric metrics and leave implementation integration blocked pending owner/environment resolution. Sideband protocol behavior remains fixture-qualified, not live/acoustic-qualified by these relay tests.

## Definition of done and rollout

Every explicit request has a work package and a passing named acceptance check. All 13 round-4 source entries and earlier Realtime roots resolve to executed named cases at their appropriate test level. Redesigned adapter behavior runs in source and installed voice scenarios; worklet-gate and live-caller contract cases run in their existing host/package/harness gates, without publishing private scripts. Both CI-cheap fuzz and statechart checks pass, with zero timer/permit leaks on terminal traces. Every adapter input passes through the queue and every state transition comes from the pure reducer; source review confirms no direct callback writer remains. Current-process preparation and admission remain bounded; recovery never resumes or resends unknown work. Cross-domain timestamp assignments fail type checks. Deepgram, worklet and AG-UI contracts meet the enumerated compatibility checks. Full serialized gate and bounded live gates pass on implemented source, with secrets-free metadata evidence. Review the final diff to confirm no workflow, publishing or credential changes.

No active users, backward compatibility requirement or feature flag applies. Replace the adapter directly before PR 85 merges; reject experimental schema-1 provider state, authoritatively retire its conversation and start a fresh logical session rather than implement a storage migration. Preserve operation receipts, grants already consumed, task outcomes and heard evidence. Rollback is a reviewed revert of the cohesive redesign on the implementation branch; retire the affected provider conversation and create a fresh epoch before opening the reverted adapter. Never replay old pending creates or reinterpret new provider snapshots as old schema. No deploy, push, PR or rollback is authorized by this plan alone.

Defer durable preparation/creation resume, unbounded scheduling stress, TLA+ tooling, provider/API migrations, acoustic/device qualification and broader trusted persisted-clock redesign. Provider forward wall-clock jumps may conservatively produce unknown/reconcile; they must never corrupt host timestamps or extend scope authority. There are no unresolved product decisions; any newly discovered hard-contract impossibility stops implementation for an owner decision.
