# 08 — Execution handoff

Implementation is not authorized by this planning commit. Begin implementation in a separately scoped session after overview status is Ready. Keep the untracked `.agents/research/` inputs out of all commits. Recheck source/provider evidence and current consumer instructions before relying on this snapshot.

## Dependency order

| Work | Paths/interfaces changed | Prerequisite / verification |
| --- | --- | --- |
| V1 | Evidence record and consumer inventory; provider schema/model/limits | [01](01-readiness-and-decisions.md). Read-only inventory before breaking contracts. Append named handoffs for actual discoveries. |
| V2 | Proposed src/voice contracts/session/media/playback/recovery; host journal/lease port; initial testkit | [02](02-session-media-and-recovery.md). Typed neutral strategy contract first, then fault-injected fake host tests for admission/ACK/fencing/recovery. |
| V3 | Proposed driver/speech modules; existing adapters/pi-host/src/runtime.ts incremental stream path | After V2. [03](03-agent-streaming-and-spoken-text.md). Gated first-text-before-completion test plus late invalid tool/usage/cancellation tests. |
| V4 | Proposed src/voice/deepgram STT/Aura/cascade | After V2/V3 and source verification. [04](04-deepgram-cascade.md). Fake rolling-limit/finalization/Clear and partial-playout gates. |
| V5 | Proposed src/voice/openai-realtime, bridge; src/agui/voice.ts and existing index export | After V2/V3. [05](05-realtime-tools-and-agui.md). V5a projection is independent of providers; V5b relay first, then WebRTC/sideband; unknown-tool delivery and projection replay fixtures. |
| V6 | Proposed tests/voice, src/testkit/voice; package/build/browser configs; scripts/verify-package.mjs; qualification docs | Starts with V2 and gates V3–V5 as added. [06](06-qualification-and-packaging.md). Full controlled/installed-package suite. |
| V7 | operatorworks/openpane OP1→OP2→OP3 named stack | Tested immutable Switchboard contract/provider artifacts. [07 OP-VOICE](07-consumer-stacks.md#op-voice--operatorworksopenpane). Local-host/browser acceptance first. |
| V8 | operatorworks/crew CR1→CR2→CR3 and separately owned OpenPane OP4 Crew extension; all discovered consumers | V6 and shared schema with V7. [07 CREW-VOICE](07-consumer-stacks.md#crew-voice--operatorworkscrew). Combined restart/reconnect/ACK/approval journey. |
| V9 later | GPT-Live strategy evaluation record, no initial implementation requirement | Both required strategies pass. See below; explicit budget authorization before live comparison. |

V4 and V5 provider protocol modules can be implemented independently once V2/V3 boundaries settle. Shared lifecycle/driver/AG-UI changes must remain coherent; do not concurrently mutate the same reducer. Consumer scaffolding may use contract artifacts; final adoption must repin the tested integrated source revision. No flags or compatibility branches. Separate cohesive implementation PRs may be stacked later; no PR is opened by this planning task.

## Exact Switchboard integration gate

Use evidenced existing scripts with required Node/npm versions:

```sh
npm run check
npm run build
npm run lint
npm test
npm run verify:package
npm run verify:agui
```

These are proposed implementation checks, not planning results. Wire all new fixtures into controlled runners and preserve native SDK tripwires/network denial. Do not execute native/live qualification scripts without explicit authorization. Consumer commands must be read from current target package manifests and recorded in their execution tasks before edits; this plan does not invent commands for unseen consumers.

Definition of done: V1–V6 produce a typed and packed isolated VoiceSession API with both required strategies; partial-output Aura path is demonstrated with deterministic gates; playback/transcript/recovery/unknown-tool invariants pass fault injection; generated/task output stays separate from heard text; Realtime WS and WebRTC evidence levels are truthful; current non-voice regressions pass. V7/V8 then produce verified pinned consumer commits and local/via-Crew journey results for every inventoried owned consumer. Library fixture acceptance and consumer adoption are reported separately. Live-qualified latency/AEC/alignment is never inferred from fixtures.

Rollback: stop session admission, stop/fence playout, reconcile pending effects, then revert implementation and all affected owned artifact pins coherently. Retain operation receipts and last durable heard evidence. New experimental voice state may be reset explicitly without deleting unknown effects. No existing production voice data migration is expected. Version any new stored voice schema and avoid automatically reopening incompatible unfinished records.

## V9 — GPT-Live later evaluation

Use official GPT-Live client-delegation/session/caption/history documentation as a separate protocol. Build backend context from canonical transcript/task state; a delegation-created event may not contain a task utterance. Approximate timed captions, lack of Realtime final-turn/per-response audio-done semantics and short sideband replay must fit honest VoiceSession capabilities, not fabricated Realtime turns. Do not assume only a model string changes.

Compare the same synthetic task recordings and, only with explicit authorization, real providers on first-rendered latency, continued conversation during long tasks, interruption/resume correctness, task success and total voice+agent+transport cost. Matt selects cost/latency/quality thresholds before any preferred-default decision; no numeric superiority claim is justified yet. Adopt only if it preserves authority, evidence and recovery without complicating the required interfaces; otherwise document the limitation and keep it deferred. Flux TTS, Deepgram Voice Agent, WebRTC cascade gateways, telephony, native renderers and strict history rebuild are separate possible work, not silent additions to V1–V8.

## First implementation action

Execute V1's bounded consumer/schema recheck, then write V2 contract types and a serialized fake journal/renderer test fixture before provider-specific code. Stop if application context changed, a blocking owner override appears, or required current protocol cannot be verified. Preserve an explicit blocked claim rather than weakening partial-output or heard-evidence acceptance.

## Planning-only publication checklist

Current authorization covers this plan commit/push only. Never use fable/astra or local model inference. Recheck branch `feat/live-voice`, unchanged tracked source and both reference hashes. Verify all final review dispositions and packet SHA-256 before marking Ready. Stage only the ignored plan directory explicitly:

```sh
git add -f -- .agents/plans/live-voice/
git diff --cached --name-only
git diff --cached --check
git -c user.name='Matt Spurlin' -c user.email=mattsp1290@gmail.com commit -m 'Plan live voice chat support'
git show -s --format=fuller HEAD
git diff-tree --no-commit-id --name-only -r HEAD
git push -u origin feat/live-voice
git ls-remote origin refs/heads/feat/live-voice
```

Review staged content before committing. Both author and committer must be Matt Spurlin <mattsp1290@gmail.com>; no environment identity override may replace them. Confirm remote branch equals the plan commit, references remain untracked/unchanged and no PR exists from this action. These commands do not authorize implementation/package publication or external consumer changes.


## Standard bounded live qualification on the DGX Spark

The owner's 2026-12-12 follow-up authorizes the small Deepgram STT/Aura and OpenAI
Realtime check in `docs/qualification/live-voice.md`; it supersedes historical
planning-only authorization for this follow-up. Keep `.agents/research/` untracked.
No PR/merge, consumer changes, local inference, fable or astra are part of this step.

Use [06's Spark checklist](06-qualification-and-packaging.md#standard-bounded-live-qualification-on-the-dgx-spark)
and `tests/live/README.md` as the standard protocol-change/release handoff gate:
run offline gates sequentially, build, verify the default two skips, then run
`SWITCHBOARD_LIVE_VOICE=1 npm run test:live:voice` with explicit bounded live
authorization. Credentials come only from process environment; never read another
app's credential files or retain provider payloads/secrets. No automatic retries;
stop at the first repeated failure and recheck only the working provider.

Record exact models, client latency/chunks, tool acknowledgement, Clear evidence
level and pass/fail in the qualification document; scan diffs/new files and local
logs for secrets before publication. A blocked provider stays blocked in handoff.
2026-12-12: Deepgram passed (Nova final 57 ms, Aura first byte 69 ms, 11 chunks).
OpenAI's present key was rejected (HTTP 401); two Realtime attempts failed and
stopped, leaving model availability and real tool/audio/transcript qualification
pending. The schema recheck found a missing `conversation.item.added` tool-result
acknowledgement; it was fixed with an offline regression, not live-qualified.
The next authorized run needs usable
OpenAI process credentials. Device/browser/AEC/echo, WebRTC/sideband, SIP/telephony,
GPT-Live, acoustic interruption, multi-turn percentiles and OP/CREW deployment
qualification remain separate gates.
