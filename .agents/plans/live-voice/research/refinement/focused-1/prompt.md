Final focused constructive review. Do not implement, use tools, delegate, invoke skills or edit files. Exact request, verified evidence and all numbered selected-plan files follow. Map requirements briefly, then check remaining material correctness/executability. Focus: topology, Realtime admission, concurrent ACKs, recovery-safe tools, atomic journal projection, opaque effects, caption/source identity, long-task delivery, browser build/ACK owner, consumer pins, Aura Speak wire spelling, timer/overflow/half-duplex policy. Prefer smaller corrections. Return blocking/improvement findings with location, evidence, failure mode and correction. Explicitly say whether blockers remain. Keep response <=1400 words. No earlier reviews or winning-provider identity supplied.

## Verbatim request
Run the $implementation-plan skill (installed in ~/.agents/skills/implementation-plan) for adding live voice chat support to this repo (switchboard).

Inputs (read first, all uncommitted reference files, do NOT commit them): .agents/research/live-voice.md (research doc, also its Sources section) and .agents/research/landr-live-voice-notes.md (reference design from the sibling Landr app).

Plan prerequisites, already answered by the owner (do not ask again): has_active_users=false, backward_compatibility_required=false, no feature flags. Breaking changes are fine. We own every consumer repo (operatorworks/openpane which pins switchboard adapter tarballs, operatorworks/crew, any others under operatorworks), so the plan must include named follow-up stacked work for the consumer updates in each of those repos rather than designing around compatibility. If any IaC were involved it must support both Terraform and Pulumi Go (likely not applicable).

The plan must cover: one provider-neutral VoiceSession interface supporting BOTH a cascaded pipeline (Deepgram STT + Aura TTS + any switchboard agent as the LLM) and speech-to-speech (OpenAI Realtime, gpt-realtime-2.1 family; GPT-Live evaluated as a later strategy); streaming TTS from partial LLM output; auto-reconnect/resume; echo and barge-in as a deliberate policy; played-audio acks so transcripts reflect what was heard; tool calls bridged to switchboard agents; AG-UI event mapping for openpane and crew; qualification/tests (deterministic synthetic-audio fixtures; no live credit-spending runs without explicit authorization); the owner open questions from the research doc turned into explicit assumptions or decision points.

Output: write the plan files under .agents/plans/live-voice/ only, per the skill's layout. You are on branch feat/live-voice (off origin/main). Commit ONLY .agents/plans/live-voice/ (never .agents/research/) with author and committer Matt Spurlin <mattsp1290@gmail.com> (use git -c user.name='Matt Spurlin' -c user.email=mattsp1290@gmail.com commit), then git push -u origin feat/live-voice. Do NOT open a PR. Do not implement anything and do not touch source code. Do not use fable or astra models. Never print secrets. Do not run model inference locally.

## Verified evidence (curated for focused follow-up)
Repository HEAD 55e04a1d255ce4d5acf6302a900f57e0bb718b70; source unchanged. Research input hashes and inventory remain in brief.md. No applicable repo/ancestor AGENTS instructions found. Source excerpts in first review packet were verified again, facts unchanged. This packet curates the same source facts to fit the 96KiB CLI bound; all numbered plan text remains complete.

package.json: private ESM, no mandatory runtime deps, Node>=24.22.3<25/npm11.19.1, exact optional native SDK/AG-UI1.0.4/OTel peers. npm test preloads tests/support/native-sdk-tripwire.mjs and discovers tests/**/*.test.mjs. verify:package runs scripts/verify-package.mjs, installed consumers and root import probes; verify:agui runs scripts/verify-agui-matrix.mjs. Root tsconfig includes src/**/*.ts, lib ES2022/types node. Browser DOM files need separate exclusion/project. .gitignore:4 ignores .agents/plans/. No live/native runs authorized.

HostAdapter (src/core/host-adapter.ts:202-209) serializes segments; no store/retry/approval authority. Dispatch (src/core/dispatch.ts) records intent before native entry; unknown recovery is lookup-only. Events (src/core/events.ts) imports node:events, no durability/audio bounds; observation close never cancels work. Native effect/delivery and interrupt acknowledgement are independent. SDK text wrappers have distinct start/prompt shapes and snapshot/delta observations. Codex-host index.ts:564-567 and OpenCode index.ts:587-588 emit deltas; OpenCode lacks tools/resume. Claude host discovery only. Cursor index.ts:524-546 is cumulative message chunks.

Pi-host contract.ts:45-56 defines text/tool-call/usage stream; runtime.ts:278-284 collects entire iterable; deliver:234 awaits load,240 collectEvents,251 emitAssistant. collectEvents:154-174 validates argument JSON, IDs,duplicates,answered IDs,count,names. Route remains final-array. Baseline index.ts:240-266 rejects shrinking snapshot and emits suffix only. AG-UI index.ts:18-36 encodes custom/state/messages snapshots; authoritative snapshot covers whole projected conversation. Existing host-consumer fixtures prove reconstruction, not crash-atomic host durability.

Connected org:operatorworks switchboard search confirms OpenPane739814af7147e6fb303003a593d72eecf0982fab Node-only packages/host and separate core/Pi/Claude tarball pins; Crew9d6aea13f42ec101a850b5037344e893c977b6c0 vendoring requires clean upstream,Node24.22.3. Extra consumers unproven. Private-overlay policy forbids new pairing/attestation. Target UI/client paths require execution inventory. No external handoff filed/accepted.

Official sources checked2026-12-11/12: https://developers.deepgram.com/reference/text-to-speech/speak-streaming now specifies wire Speak (supplied research Text spelling corrected), Flush/Clear and acknowledgements. Streaming guide verifies2000 chars/payload,2400/min,20Flush/60s,60min lifetime, no stated5s spacing. Flux migration recommends80ms mono/confirmed EndOfTurn. OpenAI realtime quickstart/model2.1/lifecycle and voice-webrtc/server-controls Realtime sections verify /v1/realtime/calls SDP,Location call ID and sideband?call_id. They do not prove lossless replay or exact playout. Truncate does not return exact heard words. GPT-Live is separate later session/delegation protocol. No live behavior measured. Landr reference buffered complete reply,had no reconnect,and used worklet ACKs plus problematic fixed400ms capture discard; these are motivation,not provider authority.

Skill context digest is SHA256 versioned NUL-separated fields,not JSON hashing. Unknown returned model identity must be disclosed,not automatically failed when explicit requested family is correct. Same user constraints/rubric/architecture remain; refinements specify execution contracts,not change scope.

## Plan file 00-overview.md
# Live voice chat for Switchboard

Status: Draft — independent refinement pending. Implementation has not occurred. This is a breaking library addition plus owned-consumer integration plan, grounded at `55e04a1d255ce4d5acf6302a900f57e0bb718b70` on `feat/live-voice`. Only this plan directory is in scope for the current commit/push; no source, reference input, consumer repo or PR changes.

## Application context

```json
{
  "application_context": {
    "has_active_users": false,
    "backward_compatibility_required": false,
    "feature_flags": "not-appropriate",
    "confirmation_digest": "2a0e5f8c8f74d8a4bb57132241e521c2eb91daf54cf81cbe58e0fffd3633e019",
    "confirmed_at": "2026-12-11T23:58:50Z"
  }
}
```

Digest contract: SHA-256 of UTF-8 `implementation-plan-application-context-v1` + NUL + `false` + NUL + `false` + NUL + `not-appropriate` + NUL + confirmed_at (no trailing NUL/newline), as required by the skill. Do not replace this with canonical JSON hashing.

The owner supplied these answers in the initiating request; confirmed_at records their capture in this planning run (first panel timestamp, UTC), not a new approval. No active users, no compatibility requirement, no feature flags. Update owned consumers directly. No IaC; any later IaC must deliver Terraform and Pulumi Go together.

## Outcome and selected design

One proposed `VoiceSession` coordinates both Deepgram STT → any Switchboard text agent → incremental Aura speech and OpenAI Realtime `gpt-realtime-2.1` family speech-to-speech with server-executed agent tools. Host owns admission, auth, durable journal, leases, budgets and tool authority; Switchboard owns reusable typed state machines, adapters, bounded scheduling and projection. Client renderer owns sample ACKs and immediate local stop.

Selected base: the host-owned session and minimal provider/agent boundaries. The [decision record](research/decision.md) scores proposals, distinguishes convergence from alternatives, and records adopted/rejected details. Transport alternatives include controlled relay and WebRTC/sideband. Prefer controlled WS relay initially for sample-rendered evidence, then deliver Realtime WebRTC with honest weaker evidence and retain relay for strict cutoff profiles. Native WebRTC is not falsely advertised as item-aligned playback.

```text
OpenPane capture/renderer ↔ host voice owner + journal + lease
                           ├─ Deepgram STT → AgentDriver → clauses → Aura
                           └─ Realtime speech ↔ run_agent → AgentDriver
                           ↓
                 voice facts + native segment facts
                           ↓
                   ordered durable AG-UI → UI

OpenPane via Crew: Crew is durable voice owner; OpenPane forwards capture/ACKs.
WebRTC: media directly to Realtime, server control/sideband retains tool authority.
```

## Findings and measurable completion

Pi-host currently buffers the injected model stream before public text delivery (`adapters/pi-host/src/runtime.ts`, eventsFromStream/load/collectEvents/emitAssistant). V3 removes this barrier without bypassing late tool validation. Existing text observations may be cumulative snapshots and Cursor is message-granular. A common driver cannot invent missing token delivery.

`src/core/events.ts` is ephemeral and count-bounded; voice needs byte/time queues and a host durable journal. `HostAdapter` serializes native segments and preserves uncertain dispatch/effect/delivery. `createRunBaseline` is per segment and rejects shrinking snapshots; voice revisions belong on a separate active orchestration projection using authoritative message snapshots.

Success means both strategies share control/media/evidence semantics; fake partial agent output reaches TTS/rendering before completion; old-epoch playback and duplicate library dispatch for an admitted operation are prevented under qualified host contracts, while external effect uncertainty remains explicit; reconnect reconciles ACKs, operations and cursors; transcript distinguishes heard/unknown/generated; and OpenPane local plus OpenPane-through-Crew journeys pass. Production acoustic/provider claims have separate authorization/evidence gates. No local inference or live credits are authorized.

## Scope, assumptions and gates

Initial surface: English OpenPane web/local host, then Crew. Conservative heard spans plus uncertain partials are acceptable assumptions. Speech interruption is separate from task cancellation. Native model history may retain unheard generation; exact words and heard-only native context are deferred. All ten owner research questions have explicit assumptions/resolution points in [01](01-readiness-and-decisions.md). They are not additional owner confirmations.

Non-goals: telephony/SIP, native/mobile delivery, speculative gateways/platforms, remote MCP facade, universal agent tool parity, automatic summary inference, mandatory database, compatibility shims or flags. GPT-Live is a later measured strategy evaluation, not a replacement for required Realtime or Aura.

Risks: unqualified Aura partial-output buffering/alignment; acoustic echo and device switching; provider schema churn; native history divergence; unknown effects and lost final ACKs; package browser/Node separation. Implementation can proceed with deterministic contracts once planning is Ready. Live production claims require source/schema/account verification, finite host limits, actual durable store tests and separately authorized device/provider measurements. Failed qualification remains visible and blocks the relevant claim.

## Reading order and work map

- [01 readiness](01-readiness-and-decisions.md): V1 evidence, owner assumptions and production configuration gates.
- [02 session/media/recovery](02-session-media-and-recovery.md): V2 typed state, host transactions, ACK ledger, echo/interruption and automatic recovery.
- [03 agents and streaming](03-agent-streaming-and-spoken-text.md): V3 any-agent drivers, Pi-host streaming and safe incremental speech.
- [04 cascade](04-deepgram-cascade.md): V4 Flux/Nova confirmed turns and bounded Aura scheduling.
- [05 Realtime/tools/AG-UI](05-realtime-tools-and-agui.md): V5a canonical projection and V5b WS/WebRTC plus agent tool bridge.
- [06 qualification](06-qualification-and-packaging.md): V6 synthetic fixtures, installed artifacts, browser build and evidence limits.
- [07 consumer stacks](07-consumer-stacks.md): V7 OpenPane and V8 Crew/OpenPane extension named dependent work.
- [08 execution handoff](08-execution-handoff.md): dependency order, commands, integration gates, rollback and V9 later evaluation.

## External handoffs and review coverage

Canonical proposed OP-VOICE and CREW-VOICE handoffs live in [07](07-consumer-stacks.md), owned by each repository maintainer with Matt as product decision owner. Both are demonstrated consumers at the supplied source revisions. They are required downstream adoption gates; library implementation does not require a nonexistent upstream voice artifact. No external request filed or accepted. Additional consumers are prospective pending V1 inventory and each discovery gets a named stack before shared breaks land.

Opus/Claude, Sol/Codex and Grok/Cursor completed independent proposals through subscription CLIs; no native-subagent replacements. Requested models and actual/unknown identities are in per-seat metadata. Selected-plan refinement and final reviewed-packet SHA-256: pending. No implementation tests or live qualification have run during planning.

## Plan file 01-readiness-and-decisions.md
# 01 — Readiness, assumptions and provider evidence

Work package V1. Prerequisite: Ready planning status and unchanged confirmed application context. Implementation has not occurred. All defaults below are planning assumptions, not additional owner confirmations. Matt Spurlin is the product decision owner; the implementing maintainer owns technical source verification. An owner override before coding changes the contract and requires revisiting dependent work packages.

## Research owner questions resolved for this plan

| Research question | Explicit planning assumption / decision point | Resolution and acceptance |
| --- | --- | --- |
| Q1 first surface / latency agent | Deliver OpenPane web with a local agent first, then OpenPane through Crew in a dependent stack. Use a fake incremental agent for hard streaming assertions; choose a fast real agent/model only at authorized qualification. | V7 local journey and V8 Crew journey are separate gates. Do not impose a coding-agent 1.5 s SLO. |
| Q2 exact heard words | Conservative completed speech spans plus visibly uncertain partials are acceptable for initial delivery. Exact words are not inferred from durations. | V2/V4 prove last confirmed sample and unknown tail. Owner must approve an exact-word requirement before alignment work is added. |
| Q3 interruption effects | Stop speech immediately; request cancellation of replaceable generation. Effectful tasks continue to recorded receipts unless a separate explicit task-cancel command is authorized. | V2/V5 tests distinguish speech stopped, interrupt acknowledged, task stopped and outcome unknown. |
| Q4 model context | Heard transcript and native agent task history are separate. Strict heard-only native history is deferred. Pass a factual heard/unheard note on the next turn. | V3 does not invent a generic assistant-history edit API. Owner must select adapters and reconstruction rules if strict history becomes mandatory. |
| Q5 languages/devices/accessibility | English web/headset first; speakers, Bluetooth, output-device changes and mobile have named qualification cases. Half-duplex with a visible mic-gated state and Interrupt button is acceptable when AEC is unqualified. | V6/V7 keyboard start/mute/interrupt/finish, text alternative and screen-reader state; no universal full-duplex claim. Expand languages through explicit provider capability evidence. |
| Q6 GPT-Live timing / default | Evaluate after both required strategies; cascade is the first configured default, Realtime is an ordinary explicit strategy selection. | V9 compares task quality, time to first rendered sample, barge-in, resume integrity and total stage cost; no automatic default switch or flag. |
| Q7 spoken selection | Host selects user-facing prose for speech; code, reasoning, arguments and redacted material remain silent. Show full agent output separately. No automatic second summarizing model call. | V3 source-to-spoken ranges and disclosure tests; summaries must be explicitly authored/selected by host policy and labelled. |
| Q8 time / retention / budgets | Proposed defaults: 30 s reconnect grace, backoff 250 ms doubling to 5 s with jitter, 5 min idle close, 45 min logical voice session, 180 s utterance cap, 500 ms capture ring, 2 s output hard cap. Raw audio not persisted; transcript evidence follows host conversation retention, while unresolved operation/effect receipts survive deletion until reconciliation and the host-approved audit retention gate. | Host must supply a finite currency/usage ceiling, journal byte cap and approved transcript retention policy before a production session opens. Reject missing limits. Last durable ACK is authoritative; missing final ACK displays uncertainty and never triggers automatic audio repeat. These are non-blocking implementation assumptions but production configuration gates. |
| Q9 endpoints / renderer | Initial web renderer is authoritative for sample-rendered ACKs. Telephony/SIP/native renderers are deferred. Headless Crew has no audible-output claim without an attached qualified sink. | V7 AudioWorklet receipt, V8 renderer lease propagation. Provider buffer-drained remains weaker evidence. |
| Q10 additional consumers | Only operatorworks/openpane and operatorworks/crew are demonstrated by current connected search. Search is not exhaustive. | V1 inventory all owned manifests, aliases, immutable tarballs and reducers; append each newly discovered repository as a named dependent stack in V8 before breaking shared contracts. |

All ten are non-blocking assumptions for coding the bounded design. New product requirements overriding them are decisions for Matt, not permission to silently enlarge implementation.

## Source and repository gates

Recheck HEAD, dirty references and relevant paths against [brief](research/brief.md) before implementing. Do not commit `.agents/research/`. Plan files are ignored by current `.gitignore`; intentional plan publication requires a path-specific force-add. Do not change ignore rules.

Provider source verification is a technical gate before implementing V4/V5. Capture retrieval date, exact event/schema generation, supported format, model/voice, quota and version in a proposed `docs/qualification/live-voice.md` under existing `docs/qualification/`. Use GA Realtime, explicitly the `gpt-realtime-2.1` family, never a GPT-Live event on the Realtime endpoint. Model availability must be checked for the target account without starting billable inference. Research list rates are not an execution budget.

Reviewed official sources: [Realtime quickstart](https://developers.openai.com/api/docs/guides/realtime), [Realtime 2.1](https://developers.openai.com/api/docs/models/gpt-realtime-2.1), [Realtime conversation lifecycle](https://developers.openai.com/api/docs/guides/realtime-conversations), [GPT-Live overview](https://developers.openai.com/api/docs/guides/live). These establish two separate voice APIs; GPT-Live does not replace the required Realtime deliverable.

For Aura, verify Speak, Flush/Flushed and Clear/Cleared independently of browser playback. Initial scheduler constraints from supplied research: 2,000 characters per Speak payload, 2,400 characters/minute, 20 Flush/60 s, active socket lifetime 60 min. Never inherit Landr's claimed five-second spacing without evidence. [Aura streaming](https://developers.deepgram.com/docs/streaming-text-to-speech), [Flush](https://developers.deepgram.com/docs/tts-ws-flush). Reverify counters and rolling-window rules at implementation; tests inject limits rather than hardcoding an unversioned assumption.

No provisioning or IaC is planned. If deployment work introduces IaC, split it into a separate owned work package delivering both Terraform and Pulumi Go before adoption. Do not add a gateway/TURN platform speculatively.

## Verification

Read-only source/consumer inventory, provider documentation retrieval and package-script review require no inference. Record exact discovered consumer revisions and canonical tracker conventions. Proposed provider protocol fixtures must carry source URLs/date and contain synthetic identifiers only. No live credit-spending or native-model qualification run is authorized by this plan. Missing provider access blocks live qualification, not deterministic implementation.

## Plan file 02-session-media-and-recovery.md
# 02 — Neutral session, media, playback and recovery

Work package V2. Prerequisites: V1 assumptions and inventory. This is the type/lifecycle foundation for V3–V8. All `Voice*`, `AgentDriver`, media and journal symbols below are proposed, not existing exports.

## Boundaries and change surface

Add proposed `src/voice/{contracts,session,media,playback,recovery,index}.ts` under existing `src/`. Expose `/voice` without provider SDKs, AG-UI, DOM or mandatory runtime dependencies. Existing `src/core/events.ts` remains ephemeral observation delivery; do not put PCM or replay storage into it. Reuse `src/core/dispatch.ts` uncertainty vocabulary and host boundaries from `src/core/host-adapter.ts`; voice persistence remains host-injected.

Freeze proposed internal `VoiceProviderConnection` port in V2: attach/close, submit negotiated capture, commit input when available, cancel/clear/truncate by qualified capability, and bounded observations. Provider implementations translate protocol only; they do not mutate the session reducer or decide host authorization. V3 emits clauses to a proposed `SpeechSink` with submitClause/finish/clear and pressure receipts; V4 supplies Aura sink, while native Realtime bypasses text synthesis. Ports use explicit discriminants/capabilities, not a plugin registry.

One `VoiceSession` owns orchestration for either strategy, independent of its provider sockets. It takes a discriminated strategy configuration (`cascade` with agent/STT/TTS; `speech-to-speech` with provider/tool bridge), explicit model/voice, media descriptor, interruption/content policy, finite budgets, clock/transport factories and journal hooks. Session opening validates them before creating provider connections. `/voice/deepgram` and `/voice/openai-realtime` provide implementations behind the same public session/control/observation contract. No generic plugin registry, mandatory database, server routes or compatibility layer.

Conceptual public operations: `open`, `attachMedia`, `command`, `observe`, `resume`, `close`. Commands cover mute, commit-input/end-turn, interrupt-speech, request-task-cancel, played ACK, tool outcome and finish. Each effectful control has host operation identity, current owner fence and the relevant resource version; returned receipt is accepted, rejected or outcome-unknown. Playback ACKs use their renderer/generation identity and monotonic merge, without a caller-supplied global revision. Capability-based unsupported controls reject before effects. Repeat speech is an explicit new output operation over saved text and never reruns an agent/tool.

Capabilities describe actual and qualified behavior: transports/formats, turn control, partial/final transcript, incremental text granularity, tool bridge, playback evidence, context truncation/restore and connection reattachment. Each has availability and evidence/qualification origin. Configuration and capability declarations are not feature flags. A final-only target can answer but cannot advertise incremental speech.

## Identities, state and durable host port

Keep distinct: logical voice session, host conversation/principal/scope, owner lease fence, media epoch, provider epoch per connection, capture stream/sequence/absolute sample range, confirmed input turn, host operation, native session/segment/run, provider response/item/content index/call, and output generation. Provider identifiers are scoped to provider epochs. They are never authorization credentials.

Connection state: opening → ready → reconnecting → ready, plus closing/closed/failed. `listening`, `speaking` and `backendWorking` are independent facts. Ready means current media/provider state, journal cursor, last ACK and pending operation reconciliation are consistent. Native task settlement is independent of provider/voice-session settlement.

Proposed host `VoiceJournal` port exposes bounded snapshot/replay after sequence, operation lookup, and a transaction that compares owner fence/revision then appends records and advances ACK/operation state atomically. Persist effective schema/settings, stable message identities, accepted turns, generation/item mapping, played high-water, operation intent/effect/delivery receipts, gaps and pending reconciliation. A new lease increments the fence; transactions from an older lease reject. Host owns lease acquisition/renewal/expiry, crash durability, compaction, retention and authorization. Do not claim an append-only callback alone prevents concurrent hosts.

Journal sequence is the durable replay cursor; resource versions are control preconditions, not that cursor. Look up a duplicate operation before rejecting a stale resource version. Proposed `mergePlayedAck` is a distinct idempotent journal operation, not an effectful command transaction coupled to a task receipt. Its failure cannot roll back a committed interrupt/task outcome, and an operation failure cannot advance heard evidence. A valid ACK atomically merges its maximum contiguous offset under the current lease/generation regardless of unrelated task/provider/transcript updates. Internal compare-and-set retries may repeat pure validation/storage merging only, never native dispatch or a provider write.

Use committed journal records as the canonical ordered source for deterministic projection. State/receipt mutation and its public observation record commit in the same transaction; there is no separate best-effort publication write. Native observations enter the same ordered journal before publication. Notify observers only after commit; a lost notification is recovered by cursor replay. Projection event IDs derive from journal sequence plus deterministic sub-index. Compaction creates an atomic full materialized snapshot with its cursor and retains unresolved receipts independently; replay begins strictly after that snapshot. Hosts test crash before commit, after commit/before notify, during native ingestion and during compaction. Do not project uncommitted state or treat native callback arrival as durable capture.

Use a single-writer reducer for local ordering plus host compare-and-set for multiple owners. Validate/deep-copy bounded inputs before journal writes. Journal failure blocks new dispatch and new speech admission; already-running task state becomes uncertain until reconciliation. ACK storage failure retains the prior durable high-water, surfaces uncertainty and stops claiming newer heard text. Stop client output when its lease/media attachment fails; an observer disconnect alone does not cancel accepted work.

Before native entry record intent through existing `createDispatchOperation` / `HostSegmentRequest.recordIntent` seams. Duplicate unchanged identity returns stored state; changed payload rejects. Intent-only or unknown outcomes require lookup/inspection or explicit human resolution; never automatically redispatch. No exactly-once external-effect guarantee is claimed. Exactly-once admission in a qualified host store and no blind resend are the enforceable invariants.

## Media and played evidence

Proposed browser-neutral media codec lives beneath `src/voice/`; proposed `/voice/browser` capture/renderer utilities have separate browser build configuration. Host adapts its own authenticated WS routes. Audio stays binary and off AG-UI. Versioned frame envelope includes direction/stream, owner/media fence, sequence, generation, rate, channel count, sample count and absolute capture range or output-item reference. Every sample range names its domain (device capture, resampled provider input, provider output item or renderer output). Store the monotonic resampling/rate mapping; compare overlaps and compute truncation only after mapping domains. Validate header length, PCM byte count, integer bounds and negotiated format before allocation. Define sequence wrap/reopen behavior; never let an old wrapped identifier collide with active state.

Cascade input: actual device rate resampled to mono PCM16 16 kHz, typically 20 ms capture frames aggregated for Flux's 80 ms write cadence. Output: mono PCM16 24 kHz. Realtime WS uses independently negotiated 24 kHz PCM or a verified alternative; native WebRTC uses SDP tracks without this PCM framing. Exact provider formats are verified in V1.

Use explicit byte AND duration bounds for capture ring (500 ms), server/provider sends, text waiting for synthesis, audio received, client network buffer and scheduled playout (target 200–500 ms, hard 2 s). Bounds cover aggregate buffered audio, not only each queue in isolation. Overload pauses admission/backpressures or emits a capture gap and discards an identified range; it never pretends dropped audio was recognized. Include socket `bufferedAmount` and reject queue growth when downstream cannot drain.

`PlayedAck` identifies renderer lease/media epoch, generation, provider item/content where available, highest contiguous rendered sample offset, actual render sample rate, playing/drained/stopped status and evidence quality. Generation-relative offsets are not socket bytes or wall time. Facts/ACKs carry monotonic timestamp and clock-domain identity. Host attach estimates renderer↔host offset and uncertainty using bounded ping/round-trip samples; provider receive times use host clock unless a verified mapping exists. Never subtract unsynchronized timestamps. Preserve offset uncertainty and report same-domain stage measurements when cross-domain accuracy is insufficient. Renderer emits roughly every 50–100 ms plus final stop/drain. Validate safe integers, nondecreasing offset, identity and offset ≤ issued samples. Duplicate ACK is idempotent. A lower offset never rolls back a high-water; conflicting status/identity rejects with diagnostics. Persist before projecting durable heard evidence.

Evidence kinds: sample-rendered, provider-buffer, estimated, unavailable. Sample-rendered means our sink consumed samples; it does not prove a human perceived sound, hardware was unmuted or a physical speaker was connected. Output resampling requires a monotonic mapping from renderer clock to source generation/item samples. Store that mapping; truncate in provider units, never by assuming the device is 24 kHz.

Keep generated text, eligible speech spans, TTS-submitted text, received audio, scheduled audio and rendered samples separately. Heard transcript includes confirmed final user input and fully attributable rendered assistant spans. Without qualified text↔audio alignment, a partially played span is unknown; if only whole-turn attribution is valid, show elapsed rendered audio and “exact words unconfirmed”, not a guessed prefix. Aura raw binary chunks are not word boundaries. Lost final ACK retains last durable offset and an uncertainty interval. Generated captions stay separately available.

## Echo and interruption policy

Request browser AEC/noise suppression/auto gain, inspect actual settings and qualify device profiles. Use one authoritative provider turn detector. Full-duplex speech-start interruption is enabled only for qualified capture/render profiles; do not use lexical similarity as a substitute for AEC or wait for a final utterance to stop audio. Unqualified profiles disable provider-managed interruption and submit no capture frames/mic track audio while output is scheduled, rather than merely hiding the mic indicator. They use visible half-duplex mic gating and an immediate Interrupt button. Do not copy Landr's fixed 400 ms discard tail. Button interruption unmutes/captures promptly and keeps a bounded first-syllable ring.

On speech-start or explicit interrupt: renderer stops and clears scheduled output immediately; host fences the generation; discard unsent clauses and queued audio; request provider cancellation/clear and await its bounded boundary. Delayed old frames are discarded. Stop does not wait on network round trip or task cancellation. Preserve final renderer ACK if available. Full-duplex capture continues; at most one next confirmed input turn waits while the prior native segment settles. A further confirmed turn is rejected from the execution queue with a visible overflow/gap/not-dispatched notice; do not grow a hidden queue. The user can explicitly submit it again after settlement. At the 180 s utterance cap stop capture and request bounded provider finalization; an uncertain prefix is not dispatched until host/user confirmation, matching manual-finalize timeout.

Ordinary barge-in requests cancellation only for positively qualified side-effect-free replaceable generation under V3. Opaque native-tool lanes are never auto-interrupted merely because no host tool has been observed. Any known effectful native operation continues to its receipt unless an explicit authorized task-cancel policy says otherwise. Native `interrupt`/abort acknowledgement is not proof a process/effect stopped. Keep listening, playback stopped, task cancelling/working and uncertain settlement separately visible. An acoustic event cannot grant native approval.

## Automatic recovery matrix

| Failure | Required behavior |
| --- | --- |
| Events only | Replay durable host cursor or snapshot if compacted; no provider/agent restart. |
| Media transport | Client stops output; owner increments media epoch. Retry with seeded jitterable 250 ms→5 s backoff within 30 s grace and 8 attempts. Reconcile cursor/lease/ACK/commands before ready; never replay unacknowledged output automatically. |
| STT socket | Replace STT epoch; preserve confirmed turns. Replay only bounded uncommitted tail with capture offsets and proven overlap dedup. Otherwise expose gap and ask repetition; text equality alone is not deduplication. |
| TTS socket | Preserve generated text/task; discard uncertain audio. Continue speech only under explicit repeat/remainder policy from a qualified boundary; no agent rerun. |
| Realtime sideband | Reattach same active call if supported; reconcile calls/results before tools resume. Media health does not prove control health. |
| Provider primary expired/lost | Replace provider epoch, reconstruct supported canonical heard history and factual pending-task summary. Provider item clocks reset; remap them. Do not blindly replay function calls/results as new work. |
| Host restart | Recover journal and ownership fence, inspect native work/checkpoints through supported adapter semantics. Pause unsupported/unknown restore safely. No fresh dispatch from an unresolved intent. |

Idle is absence of capture and playback, not absence of backend work. After 5 min idle, fence playout and close voice/provider sockets while preserving pending native tasks and receipts; never translate idle into task-cancel/interrupt. Resume within the 45 min logical-session cap reopens media and reconciles without redispatch. At the cap close the voice session with the same task-preservation rule; a newly admitted logical session may inspect existing task references but cannot resubmit them automatically. Explicit Finish also closes voice without cancelling a task unless the separate task-cancel control was requested.

Finish, revoked access, fatal auth/config errors or retry exhaustion stop retries. Display manual Resume after exhaustion. Refresh credentials without restarting accepted tasks; never put keys in resume handles, events or journal. Rotate provider sockets before verified lifetime at a quiet boundary; logical session limits and provider lifetime are separate. Close waits boundedly for receipts/cleanup and leaves uncertain effects durable. All timers/transport factories are injectable for tests.

## Acceptance and compatibility

V2 tests prove bounded queues, malformed envelopes/ACK rejection, renderer fence races, no stale playback, conservative heard snapshots, journal failure behavior, event-only recovery and unknown-operation lookup. V6 supplies exact integrated commands and installed consumers. New voice records are versioned; no existing voice schema requires migration. Breaking types may be replaced directly in owned consumers. Preserve existing non-voice dispatch/session certainty semantics and import isolation.

## Plan file 03-agent-streaming-and-spoken-text.md
# 03 — Any text agent, genuine streaming and spoken content

Work package V3. Prerequisite: V2 identities, bounded queues, journal/fence and content-policy contracts. Proposed new `src/voice/{agent-driver,speech}.ts` beneath `src/voice/` carries normalization/scheduling. Provider protocols remain V4/V5 concerns.

## Existing seams and driver contract

Existing text runtimes live at `adapters/{claude,codex,cursor,pi}/src/index.ts`; their start/prompt APIs differ. Existing host runtime contract is `HostAdapter` in `src/core/host-adapter.ts`; Codex/OpenCode live under `src/adapters/` and Pi-host under `adapters/pi-host/src/`. `adapters/claude-host/src/` is discovery only. Do not invent `/host/claude` execution or generic tool parity.

Proposed `AgentDriver` normalizes run input, host operation identity/intent callback, text observations with stable message IDs and snapshot/delta/revision/end modes, native segment settlement and best-effort interruption. Separate text-only result normalization from `HostSegmentResult` rather than requiring every SDK runtime to fabricate host tool continuation. Optional host-interaction capability carries pending calls/approvals and complete continuation batches only where actually supported. Preserve native error/effect/delivery certainty and session binding. Host chooses agent/model/account/scope explicitly.

V1 records adapter × consumer invocation path × text granularity × effect visibility with source locations, including OpenPane/Crew Pi route versus injected stream. The first deployed voice agent path must declare token/message incremental output with a real partial-message seam, not final-only. If its current route is final-array, select a known progressive driver (initial preference Codex-host delta path) or explicitly extend that route in V3; do not let the fake driver stand in for the deployed path.

Each driver declares `incrementalText: token | message | final`, support/evidence, interruption and restore capability, plus `effectVisibility: observed | opaque` and a qualified `speechInterruptSafety` declaration. Absence of an observed tool is not proof of a side-effect-free segment. Native built-ins must be disabled or fully covered by qualified effect observations before a driver may declare safe replaceability. Otherwise declare opaque and barge-in stops speech only; native work continues to receipt. An approval, tool start or possible external effect makes the current segment non-replaceable until settled. Explicit authorized task cancellation remains separate. Keep voice-specific capability records with the driver; do not require every non-voice `HostAdapter` to grow voice fields. If a native streaming contract genuinely changes, update its owned callers directly and include the break in OP1/CR1. All text runtimes must be covered by a fake adapter driver test; OpenCode can supply text without host tool/resume claims. Pi/Claude text tool restrictions and Cursor message granularity remain explicit.

Extending snapshots become suffixes once, keyed by message ID, then fan out to synthesis and caption projection. Do not concatenate accumulated snapshots or normalize twice downstream. Non-extending snapshots produce a revision/fence for already-submitted spans; do not feed shrinking text to append-only baseline. Preserve full task output and conservative heard transcript independently.

## Pi-host streaming prerequisite

Existing `adapters/pi-host/src/runtime.ts`: `eventsFromStream` collects the entire async iterable; `hostProvider.deliver` awaits `load`, validates `collectEvents`, then `emitAssistant` emits collected text. Replace this collection barrier for the injected stream path. Inspect existing `adapters/pi-host/src/contract.ts` (`PiHostModelEvent`, `PiHostModelStream`) and `adapters/pi-host/src/route.ts` transport declarations and runtime callers before changing signatures; the route path can remain final-array delivery with truthful final granularity.

Publish individually validated text events progressively as they arrive; do not wait for end-of-stream tool validation to release text. bound retained text/event/tool bytes and yield to cancellation. Retain tool declarations, argument schema, duplicate-ID, already-answered and pending-count checks from `collectEvents`. Incomplete/invalid tools do not dispatch; do not execute tool calls before the stream's required validation boundary. Preserve usage scope (most recent provider request) and one observed model boundary per actual request. A late bad event produces failure after partial text, closes opened streams, fences pending speech and keeps evidence of already rendered content. It cannot retroactively retract audio or claim successful settlement.

Acceptance: a gated injected iterable yields text while held open; Pi-host public observation and normalized driver both emit before the completion gate opens. Late malformed/duplicate tool events fail without executing tools, usage/model boundary counts stay truthful, interruption releases the iterable and retained memory remains bounded. Route/final-only paths stay usable without pretending they meet the streaming acceptance gate.

## Stable spoken text and scheduler

Host content policy selects eligible user-facing prose before synthesis. Proposed bounded incremental parser holds incomplete Markdown/fences/links, code, tables, raw tool JSON, reasoning, secrets/redacted ranges and ambiguous numeric/abbreviation boundaries. No automatic inference or summarizing model runs. Host may supply an explicit short spoken summary, separately labelled and source-associated; otherwise speak selected prose verbatim after deterministic formatting normalization. Do not invent success narration before a tool effect is confirmed.

Map eligible spoken spans back to original message/source ranges and revision. Commit safe clauses at punctuation or a qualified stable boundary; an injectable 150–250 ms timer is a tuning target, not proof of stability. Cap unterminated spans and parser state. When exhausted, emit a visible speech-omission/throttling reason and keep text; do not accumulate an unbounded answer or speak unsafe fragments. Short answer completion flushes the remaining safe span.

Feed Speak incrementally to Aura while the agent is still running. Speak writes and Flush are different operations. Enforce verified per-payload/rolling-character limits and rolling Flush budget in V4. No full-answer wait, socket churn to evade limits or fake streaming by splitting a finished response. Failure to synthesize a short clause before agent completion is a failed streaming qualification, not a reason to weaken the requirement.

Queued generation text, provider audio and client scheduled output all honor V2 fencing. Non-extending source revision stops the affected speech generation, reconciles heard uncertainty and selects the next safe generation; do not silently speak two contradictory versions. TTS failure leaves text and native task settlement intact, offers explicit repeat, and never resubmits agent input.

## Tests, risks and compatibility

Exercise the actual Pi-host runtime with injected model events and controlled stubs for SDK imports before native package loading; keep the native SDK tripwire active and assert zero native SDK loads/network calls. A test of the driver alone cannot qualify removal of runtime.ts buffering. Never run an actual model.

Use synthetic driver snapshots/deltas for all text runtime shapes, incomplete Markdown and code boundary fixtures, safe prose followed by revision/failure, final-only output and slow consumer cases. Prove first eligible TTS submission and fake rendered output occur while agent completion remains blocked. V6 defines installed artifact and regression gates. Real token cadence is provider-specific and must be qualified per adapter; the driver cannot manufacture it. Native history may retain unheard generated output; next-turn context reports that distinction without falsely asserting native history was edited. No feature flags or compatibility adapters.

## Plan file 04-deepgram-cascade.md
# 04 — Deepgram STT → Switchboard agent → Aura

Work package V4. Prerequisites: V2 lifecycle/ACKs and V3 driver/scheduler; V1 source gate for protocol details. Proposed new `src/voice/deepgram/{index,stt,aura,cascade}.ts` under proposed `src/voice/`, exported only through `/voice/deepgram`. Host supplies credential/transport factories; reject account keys in provider URLs/query strings and keep credentials only in the injected header factory (or separately source-verified auth mechanism). Never log credential-bearing URLs/subprotocols. no server routes or credential storage in Switchboard. Prefer injected transports so account keys never reach the browser and provider SDKs do not become mandatory dependencies. Do not assume Node global WebSocket supports arbitrary Authorization headers; validate transport needs before choosing an exact optional peer.

## STT and confirmed turns

Default conversational detector: explicitly configured Flux, confirmed `EndOfTurn` only; no eager dispatch. Correlate TurnInfo sequence/turn/audio windows to absolute capture samples across STT epochs. `Update` replaces interim draft state. `StartOfTurn` can request speech interruption under V2 policy without creating a final user turn. Aggregate capture frames for the documented model cadence, separately from renderer clocks.

Provide explicit Nova-3 mode for configured transcription/language needs within the same STT port: accumulate `is_final` segments; commit on verified `speech_final`/configured utterance boundary, not every final segment. Keep provider-specific detector events inside the adapter. Manual finalize waits boundedly; timeout surfaces confirmed text and finalization uncertainty, with explicit host/user confirmation before uncertain input dispatch. Flux/Nova boundary duplicates converge on one durable input-turn identity.

Transient STT failure reconnects automatically using V2 rules. Preserve confirmed turns and only a bounded uncommitted tail. Prove overlap dedup by capture windows or emit a gap; do not dedup legitimate repeated words merely because strings match. Rotate sockets at a quiet boundary according to verified lifetime. No multi-minute audio replay after reconnect.

## Aura incremental synthesis

The scheduler concept is `submitText`; the verified current Aura wire control is `Speak`, not the `Text` spelling in the supplied research. Encode according to the [current protocol reference](https://developers.deepgram.com/reference/text-to-speech/speak-streaming). Do not modify the reference input to conceal this correction.

Use explicit Aura model/voice and verified raw PCM16 24 kHz output on `/v1/speak`. Send stable clauses as Speak before agent completion. Track character budgets by provider-documented units, per-payload and rolling-window limits. Split only at safe text boundaries. Speak admission pauses with visible pressure when budget exhausted; pending spoken text has a hard byte/age ceiling and may become explicitly omitted rather than silently delaying minutes of speech.

Track Flush tokens over the verified rolling window, reserve turn-completion capacity and coalesce short clauses. A budgeted early Flush may start the first short clause; continuous Speak writes need not each Flush. When no completion slot is available, return explicit throttled/omitted speech status before the agent completes, rather than deferring all speech to a final Flush; never exceed the provider limit or open extra sockets to evade it. Default source constraints are in V1; no invented minimum five-second spacing. Preserve `Flushed` sequence correlation as provider processing evidence only.

On interrupt send Clear, discard local queues and await Cleared within a bound. Block new Speak until the boundary is safe. Because Aura binary audio may not label every generation, bind it to the current TTS epoch and outstanding synthesis boundary; ambiguity/timeout replaces the connection before new speech. Do not relabel late bytes as a new generation or Flush text selected for discard. Reconnect does not rerun the agent.

## Attributing audio to heard text

Do not assume a Speak write or network binary chunk defines an aligned speech span. Start with conservative provider-processing boundaries and a FIFO submitted-span ledger; only promote span attribution after fixture protocol invariants and later live qualification establish it. Serial Flush-delimited groups may provide coarser alignment within the rate budget; record group mapping only when verified. Otherwise the canonical transcript says rendered duration/unknown exact words, while generated captions stay visible. A sample ACK without text alignment still proves audio offset, not exact words.

## Acceptance and tests

Script fake Flux/Nova events to exercise interim replacement, confirmed-turn dedup, endpoint/finalize race, dropped-tail gaps and first-word preservation. Script Aura Speak/audio/Flushed/Cleared and delayed binary events; fake clock includes a held-open agent with exhausted Flush budget that emits visible omission/throttling before completion and never bundles the delayed answer into one post-completion Flush. It exercises sustained short turns, limit exhaustion, malformed frames, provider errors, idle rotation and cancellation timeout. Gate the agent stream after its first clause and prove audio reaches a fake renderer and ACKs before run completion.

V6 commands prove deterministic scheduling and import isolation. Explicitly authorized later real-Aura qualification must prove useful partial-output first audio at sustainable limits. If it fails, keep the required Aura implementation and record the blocked live capability; evaluate Flux TTS/other TTS only as separately approved scope. Do not silently substitute another backend for the required Aura strategy. Report stage-specific costs/usage separately from text-agent tokens. Raw provider content/credentials are absent from default telemetry.

## Plan file 05-realtime-tools-and-agui.md
# 05 — Realtime speech, agent tools and AG-UI

Work packages V5a (projection, after V2/V3) and V5b (Realtime/tool bridge, after V2/V3), together V5. Prerequisites: V2 session/lease/ACK/recovery contracts and V3 agent driver. Cascade and Realtime provider protocol work can proceed independently after those contracts; shared state has one owner. Proposed new `src/voice/openai-realtime/{index,protocol,session}.ts` and `src/voice/bridge.ts`. Proposed new `src/agui/voice.ts`, exported through existing `src/agui/index.ts` as `createVoiceProjection`. Keep `/voice` independent of the AG-UI peer.

## Realtime contract and transport

Use GA `/v1/realtime` with explicit `gpt-realtime-2.1` or `gpt-realtime-2.1-mini` configuration, current nested audio schema and source-verified tool/transcription/cancel events. No retired beta header, deprecated model alias or GPT-Live protocol. Pin tested model/schema evidence in V6 qualification docs; account availability is a production readiness gate, never inferred from the planning CLI login.

Initial release path is authenticated host WS relay with controlled browser renderer, giving both strategies the same sample ACK contract. Host supplies server-held provider credentials and custom-header-capable transport. WS requires base64 protocol audio, separately bounded decoded media. Relay cost/latency is a deliberate tradeoff for initial playback correctness.

Also implement the provider adapter's browser WebRTC + server-side control/sideband attachment path after the relay contract tests, without making exact playout a prerequisite for this transport. Initial WebRTC topology uses host-brokered SDP against the Realtime calls endpoint and server-side call-ID control; do not expose a reusable ephemeral session credential as a host lease. Browser data-channel tool events alone never dispatch. Ephemeral-secret brokerage is deferred as an alternative topology until separately justified; account keys stay server-side. Media tracks/data channel retain their native representation. Server-owned tools, authority and canonical journal do not move to the browser. Secrets can permit more than one connection/settings override; they are not single-use host authorization tokens. Reattach sideband only through documented call/session semantics; unsupported reattachment replaces the provider epoch with explicit gap/context restoration.

WebRTC initially advertises provider-buffer/estimated evidence, not sample-rendered. Observe provider-managed interruption/truncation and serialize explicit manual cancel/clear; do not issue competing truncations. On explicit stop, local UI mutes/detaches the remote sink immediately. Do not unmute merely because a new provider buffer-start event arrived: it does not prove an old jitter-buffer tail is gone. Reuse requires a qualified clear/drain boundary; if ambiguous, retire the old peer/track and establish a new provider/media epoch before audible output resumes. On primary reconnect always detach the old peer/track before new playout, so stale media cannot reappear. Provider-native spoken interruption retains its provider-evidence limitations; profiles requiring deterministic sample fencing use the relay. Qualify any receiver-worklet item↔sample mapping before upgrading evidence. Product profiles that require authoritative per-item sample cutoffs choose WS relay until that gate passes. Both transports implement the same VoiceSession commands and uncertainty vocabulary. Do not invent a WebRTC gateway for cascades.

Realtime admission uses host-controlled response creation: configure VAD with automatic `create_response` disabled and let the adapter serialize interruption commands (automatic interruption disabled where needed to prevent competing cancels). A provider committed input item establishes the input identity; host durably accepts it before journaling/sending `response.create`. ASR completion is not an admission precondition. Late/failed/missing transcription revises text evidence for that same item; show an audio-input/transcription-pending-or-failed marker rather than invented words. Manual commit follows the same item-acceptance boundary. Track accepted input, each provider response intent and optional agent operation as separate identities. Ordinary conversation without tools creates zero agent dispatches. Lost response-create acknowledgement is an unknown provider operation requiring reconciliation, never an automatic new response. Tool-result follow-up response intents correlate to the existing task/input without duplicating user turns.

One authoritative detector is configured per connection. Realtime server/semantic VAD and manual response controls are independent settings and must be tested in their actual GA schema. Input transcription is separate ASR evidence; reconcile by item/content/predecessor IDs, not arrival time. Output audio transcript is generated caption evidence, not heard text. Response/audio completion does not drain the browser speaker.

WS interrupt: stop/fence renderer first, cancel active response once, compute provider `audio_end_ms` from the mapped last durable rendered samples for the specific item/content, then send one serialized `conversation.item.truncate`. Provider acknowledgement and absent/late final ACK remain independent. Native truncation does not return an exact heard-word transcript. Replace an unrecoverable provider session with supported heard-history items plus factual pending-task summary; IDs/clocks restart under a new epoch.

## Narrow tool-to-agent bridge

Register an application function such as proposed `run_agent({requestRef, agentId, request, operationRef?})` with fixed host allowlisted targets. It lives outside the target agent, so every text runtime can serve as a delegated worker without claiming native application-tool support. Validate complete bounded JSON arguments, schema, authorized scope, current provider response/call status and host task identity before intent recording. Argument-done/output-item-done from a cancelled/incomplete response alone is insufficient execution authority. If protocol timing does not yet establish eligibility, hold the call until verified eligible response/call status; host policy cannot override that execution prerequisite. Cancelled/ambiguous/incomplete calls finish with no dispatch. Host may abandon a call or retry recorded result delivery, never authorize early execution.

Host issues an opaque delegation `requestRef` for a separately admitted authorized request and binds it to principal/scope, logical voice session, accepted input and permitted agent targets. First valid use binds a payload digest and stable host operation; unchanged reuse returns that operation, while changed payload rejects. Further independent delegations require a fresh host grant. `operationRef` selects inspect/resume of an existing host-issued operation; it does not grant a new dispatch. Missing/unknown/stale references reject without effects. On replacement-provider recovery, unresolved operations are exposed as inspectable references; a new call with no reference causes zero dispatches even if its text resembles a prior request. Do not match tasks by text. A separately accepted user request can explicitly authorize new work after the host surfaces any unresolved prior effect.

Correlate provider epoch/call ID → host operation → task/native session/segments → AG-UI run. Journal requested → intent-recorded → dispatched → accepted/unknown → result-recorded → delivered/unknown, preserving independent native effect/delivery certainty. Duplicate unchanged requests return prior receipt/result or inspect pending work; changed arguments reject. New provider epoch/call ID cannot authorize rerunning an unknown operation. Host must match task identity and payload or require an explicit new request.

Drive V3 agent driver, record native intent before entry, serialize segments on each native session and preserve complete pending continuation batches. Native host tools remain available only where implemented; Claude/Pi text restrictions and OpenCode host tool/resume gaps stay truthful. Native approvals/frontend tools keep their exact private targets and host policy. Barge-in is not approval and provider tool cancellation does not undo an effect.

For a fast task, return bounded factual result/error through `function_call_output`, then request provider response continuation when required. For long work, after an injectable bounded wait (initial 1 s), complete that provider call once with `{taskRef, status: accepted | working | unknown}` from the durable receipt. The task remains independent. Later final result is a new documented host-context conversation item referencing taskRef, not a second output for the completed function call. Serialize its optional response creation at a quiet boundary (no active user speech, committed input awaiting response or active response); queue/deduplicate until safe. Track initial acceptance and later final-result delivery by provider epoch. If the provider session is replaced, restore pending-task facts and deliver completion once in the new epoch after reconciliation. Realtime narrates factual task progress/results; it does not promise direct vocalization of each agent token. V1 verifies the specific supported context-item schema before V5b maps it. Store result delivery uncertainty separately; reconnect can redeliver recorded output after reconciling provider state without rerunning the agent. A result too large for speech returns a summary/reference selected by host policy and keeps complete task output in the host store; never expose private tool payloads as automatic narration. Long work emits factual progress while task completion remains independent of speech. No remote MCP facade is required.

## Voice-level AG-UI projection

Existing `createAguiProjection` accepts `AdvancedFact` custom/state and `MessagesFact` snapshots. Existing `createRunBaseline` handles real native segments and append-only text. Keep `RunObservation` unchanged; voice orchestration has a distinct source namespace/run and host correlation. Host journals all sources in one durable sequence for replay, but publishes multiplexed envelopes `{sequence, sourceKey, runId, event}`. Each source is independently valid canonical AG-UI; consumers demultiplex before applying per-run lifecycle validation, then combine materialized conversation state. Do not feed overlapping raw RUN events into a single-run validator. First V5a test opens orchestration plus native source concurrently and validates each against the pinned protocol and consumer-shaped demultiplexer; OP3/CR3 adopt this envelope explicitly. Never create a duplicate assistant message by projecting the same normalized text through two owners.

Proposed namespace `operatorworks.voice`, schema `1`. Stable voice message/turn/generation IDs appear in public metadata; provider credentials/session handles do not. Projection validates bounded JSON and source identity. An orchestration projection can outlive multiple native segments but closes all opened text/tool streams before its own terminal. Later resume creates a fresh active projection with stable message IDs and an authoritative snapshot; never append to a terminal source.

| Voice fact | AG-UI / consumer acceptance |
| --- | --- |
| Session/media/task state | CUSTOM `voice.session`, `voice.media`, `voice.task`; state snapshot/delta carries independent listening/speaking/working/reconnecting. Recoverable socket drop does not fabricate native RUN_ERROR. |
| Interim STT | CUSTOM `voice.transcript.partial` with replaceable revision/capture range. No durable user message or agent input yet. |
| Accepted final user turn | One stable user message via MESSAGES_SNAPSHOT on orchestration source, associated with one durable accepted-input record. Cascade records one agent-dispatch intent; Realtime records provider response intent and creates agent intent only if a tool requests it. |
| Actual native segment | Existing baseline RUN_STARTED/TEXT/TOOL/RUN_FINISHED or RUN_ERROR with correlated parent IDs. Pending calls do not mean the whole voice task finished. |
| Generated speech caption | Cascade native baseline alone owns assistant TEXT; emit CUSTOM `voice.speech` span/source-range references, never a second caption TEXT message. Realtime orchestration owns speech transcript TEXT; delegated agent TEXT remains under its child run/tool view. Normalize snapshots once and label generated versus heard. |
| Playback / drain | CUSTOM `voice.playback` with generation/item/sample/evidence and throttled state; speaking derives from actual playout, not run completion. |
| Interruption / heard revision | CUSTOM `voice.interrupted`, `voice.transcript.revised`, then full MESSAGES_SNAPSHOT replacing canonical heard content while preserving other conversation messages. Never append a shrinking prefix as TEXT content. |
| Provider agent invocation | TOOL_CALL_START/ARGS/END then observed TOOL_CALL_RESULT correlated to a distinct target native run. Argument completion is not effect completion. |
| Pending native approval/frontend call | Existing interaction/continuation identities and host UI policies. If current projection cannot represent the required native interaction, add a deliberate projection/consumer fixture within V5; do not silently mark it approved. |
| Gap / resume / uncertainty | CUSTOM `voice.gap`, `voice.resumed`, `voice.operation`; UI exposes missing ranges, task status and safe choices. |
| Stage usage | CUSTOM `voice.usage` with unit/scope/finality; actual token counts use canonical usage only when reported. Replace cumulative rows; do not sum STT seconds into tokens. |

The host journal materializer alone composes authoritative full-conversation snapshots; createVoiceProjection encodes the supplied complete snapshot rather than independently inventing a voice-only message list. Its lossy observe stream is not UI history; OP3/CR3 consume only the committed journal envelopes and materialized snapshots.

Because MESSAGES_SNAPSHOT is authoritative for the whole projected conversation, host supplies/materializes the complete current message set, including non-voice messages. A projector cannot overwrite unrelated messages with a voice-only array. Keep generated captions/task output in a separately identified view or explicitly distinct message identities; a later heard snapshot must not erase full task output. Reuse stable sourceKey identity mapping across revisions/replay. Consumer reducers verify matching replacement semantics.

## Tests and acceptance

Script WS and WebRTC control/sideband event fixtures independently; no real peer or provider needed for schema/order tests. Cover long tasks spanning several user turns and provider rotation, one function-output acceptance plus one eventual quiet-boundary completion, exact one top-level assistant text per strategy and independent per-source lifecycle validation. Cover cancelled/incomplete function calls, interleaved calls, partial args, changed duplicate payload, lost function result delivery, stale provider epoch, auth revocation and same-call sideband reattach versus replacement. Fixture 36,000 mapped 24 kHz item samples yields one 1,500 ms WS truncate, with no guessed word prefix. WebRTC test cannot claim exact offsets from media statistics.

AG-UI golden replay fixtures compare OpenPane-like and Crew-like reducers: same final state after duplicates/resume, only one durable user turn, no duplicate task text, partial STT omitted from history, interrupted heard content replaced after native terminal on orchestration source, stream closure before terminal, and pending approval certainty preserved. Validate through pinned `@ag-ui/core@1.0.4` and existing protocol matrix, not custom JSON alone. V6 supplies package/regression commands; real WebRTC acoustic/playout mapping remains a separately authorized qualification gate.

## Plan file 06-qualification-and-packaging.md
# 06 — Deterministic qualification, packaging and measured claims

Work package V6. Prerequisites: V2 contract/fake host, then V3–V5 as each component is introduced. Add tests with each behavior; this file defines the integrated gate. No tests, providers or native engines have been run as part of planning.

## Exact change surfaces

Proposed new `src/testkit/voice.ts` and voice fixture types beneath existing `src/testkit/`; export controlled scenarios from existing `src/testkit/index.ts` without loading providers/AG-UI. Proposed `tests/voice/*.test.mjs`, typed compile consumers in existing test directories, proposed `tests/qualification/voice.consumer.mjs` and synthetic fixtures under proposed `tests/voice/fixtures/`. Extend existing `scripts/verify-package.mjs` to copy/run installed voice consumers and root/browser import probes. Extend existing `tests/baseline/mapping.test.mjs` and AG-UI tests where correlation changes; retain non-voice behavior. Update `package.json`, existing `tsconfig.json`, adapter configs only where required, README/reference/boundaries and proposed `docs/qualification/live-voice.md`. Mark provider capabilities unqualified until evidence exists.

The current root tsconfig includes Node types and only ES2022 lib. Exclude proposed `src/voice/browser/**` from root tsconfig inclusion and add proposed root `tsconfig.browser.json` with ES2022 + DOM libs, `types: []`, dedicated output and explicit AudioWorklet global declarations if standard libs lack them. Wire browser check/build into package scripts and verify-package. Switchboard owns one framework-free worklet/capture/resampler/ACK implementation plus fake-message-port tests; OpenPane wires it into UI rather than writing another renderer. Browser runtime import isolation and browser-target type checking are separate requirements; Node-compiled declarations alone are insufficient. Prefer injected raw provider WebSocket transports to mandatory SDK dependencies. If an SDK proves necessary, exact-pin it as an optional peer behind its provider export and test missing-peer imports. Do not pull provider/AG-UI/browser modules into `src/index.ts` transitively.

## Fixtures and behavioral matrix

Generate deterministic mono PCM16 silence, impulse, ramp and two-tone signals with fixed sample rates/lengths and SHA-256 manifests. Add echo-shaped mixtures and timestamps to exercise routing/scheduling. They are synthetic signal fixtures, not speech recognized by an actual model. Pair them with scripted STT/TTS/Realtime frames and fixed text captions. Use fake monotonic time, seeded jitter and explicit callback release gates instead of wall-clock sleeps. Retain no real user audio or provider payloads.

| Case | Observable oracle |
| --- | --- |
| Partial generation | Agent fixture emits safe clause, then waits on a gate; fake Aura returns PCM and renderer ACKs before agent completion is released. Final-only drivers report final-only capability. |
| Text safety/revision | Snapshot `a`→`ab` contributes only suffix; non-extension triggers revision/fence. Incomplete Markdown/code/arguments/reasoning/redacted ranges never reach synthesis. Late model validation failure leaves already-played prose marked provisional/failed, never retroactively unplayed. |
| Provider pacing | Fake rolling windows enforce configured Speak/character/Flush limits, including many short replies; reserve end-turn flush capacity, bound waiting text and expose throttling. Clear does not consume a completion Flush. |
| Turn acceptance | Multiple final segments, duplicate confirmed boundary, manual finalization and timeout produce at most one durable input-turn intent; interim/eager text causes zero dispatch. |
| Playback ledger | Duplicate/out-of-order/over-issued/negative/fractional ACKs reject or deduplicate as specified; cumulative sample offset advances only within the issued generation. Scheduled/received/drained-at-provider audio never becomes sample-rendered evidence. |
| Interruption | Local sink stops immediately; stale audio after fencing is discarded; ambiguous Aura Clear forces new socket. Realtime truncation is based on the acknowledged offset/item, not total generated duration. |
| Heard transcript | Completed attributable spans appear once; unaligned/partial spans remain visibly uncertain; lost final ACK never expands the heard prefix or silently replays output. Generated output remains independently visible. |
| Audio bounds | Every queue, transport buffer and scheduled render queue stays within byte/duration limits under stalled consumer; overload emits a gap or stops admission rather than silently dropping speech. |
| Recovery | Event-only drop creates no provider/agent restart; media/provider drop changes appropriate epoch and reconciles before ready. Grace/attempt exhaustion terminates automatic retry. Explicit finish/revocation cancels pending retry timers. |
| Ownership/races | Two tabs, two hosts or reconnect callbacks contend on compare-and-set lease; only current fence dispatches or plays. Serialized host reconstruction after interruption does not redispatch unknown work. |
| Tool bridge | Partial/malformed arguments, cancelled response, unauthorized target and changed payload cause no dispatch. Lost result delivery retries delivery only; unchanged operation identity returns stored receipt/result. Native approvals retain exact pending targets and batch consumption. |
| AG-UI | Lifecycle closes streams before terminals, revisions use snapshots after segment settlement on an active orchestration source, replay yields identical reducer state, and STT seconds/TTS characters never become token usage. |
| Isolation | Packed root/testkit work without provider/AG-UI peers; browser entry loads without Node/native SDK; provider-specific import failure does not break unrelated entries. |

Record runner output listing new voice scenario files and counts for both npm test and installed-package verification; prove unsafe negative fixtures fail through the same discovered runner path. Add latency-summary fixtures respecting clock domains/uncertainty and a default telemetry redaction fixture that rejects transcript/audio/credential content. Add idle/logical-cap during a held-open task, one queued turn plus overflow, utterance-cap uncertainty, half-duplex zero provider capture with one manual interruption, explicit mapped capture/output domains, and independent ACK-store versus operation-store faults. Add an opaque-effect driver fixture that must receive zero native interrupt calls on spoken barge-in.

Add negative fixtures that treat transport send as hearing, resend unknown effects or relabel old-epoch audio. Each must fail the corresponding scenario, proving the assertions catch unsafe implementations. Host fixtures need serializable state and atomic-store fault injection. Interleave ACKs with unrelated provider/task revisions and require durable high-water progress without caller retry storms. Cover Realtime committed input with delayed/missing ASR and no tool, new provider call IDs missing recovery references, and every journal commit/notification/compaction crash boundary. Fake reconstruction proves contract behavior; consumer database crash/transaction correctness requires target-specific tests in OP2/CR2.

## Verification commands for future implementation

Run with Node `>=24.22.3 <25` and npm 11.19.1, after installing the existing lockfile dependencies in the implementation environment:

```sh
npm run check
npm run build
npm run lint
npm test
npm run verify:package
npm run verify:agui
```

These are current package scripts. `npm test` already discovers `tests/**/*.test.mjs`, so proposed `tests/voice/*.test.mjs` runs there under the native SDK tripwire. Explicitly extend `scripts/verify-package.mjs` to discover/copy/run `tests/qualification/voice.consumer.mjs` and controlled installed voice fixtures. Keep these tests out of native-isolated/live-baseline/codex-guarded paths. Wire new voice tests into those exact controlled paths; do not claim a command covers voice before the new tests are discovered by it. Existing `npm test` uses the native SDK tripwire. Keep provider/network fakes hermetic and reject accidental network access. Run a proposed dedicated controlled browser test command added in OP3 from that repository's actual framework; its name is not yet established. Do not run `test:native-isolated`, `test:live-baseline`, `test:codex-guarded`, or live voice probes without explicit authorization. Do not run any local model inference.

## Qualification and telemetry gates

Synthetic tests qualify ordering, limits, schemas and recovery logic. They cannot prove Aura's real first-audio buffering, acoustic AEC, exact word alignment, account model availability or physical human hearing. Production capability records distinguish documented, fixture-qualified, device-qualified and live-provider-qualified evidence.

Future live runs require explicit authorization naming provider/model, workload, budget and maximum duration. Before such a run, verify source schema/limits and stop controls, record authorization provenance, and isolate secrets from logs. No live run is implicitly approved by this plan or by a remote planning-panel subscription call.

Every span and voice.usage row carries logical session, input turn where applicable, generation where applicable, provider epoch, clock domain and evidence quality; omit inapplicable IDs explicitly rather than guessing.

Record monotonic spans: capture speech end, detector boundary, transcript final, intent/acceptance, first text, stable clause, TTS submit/first byte, first rendered sample, final played ACK. Report p50/p95 by strategy/model/agent/device/network, split startup from subsequent turns and provider work from delegated tasks. Count false interruptions, clipped first syllables, explicit gaps, repeated speech, retry exhaustion, queue pressure, uncertain effects and stage cost. Use metadata-only telemetry by default; retain STT seconds, TTS submitted characters and voice duration with their own unit/scope/finality. Never sum repeated cumulative usage snapshots.

Hard acceptance: no duplicate library dispatch for the same admitted operation under the qualified host contract and no blind retry of unknown outcomes, no old-generation playback, bounded memory, deterministic recovery, and actual partial-output speech path. Proposed device qualification target: p95 local interrupt-to-silence below 150 ms. Proposed fast-agent end-of-speech→first-render target around 1.5 s is aspirational until measured, never a guarantee for coding agents. A failed live Aura streaming gate blocks a live-qualified cascade claim; do not hide it by slicing a completed answer or silently replacing Aura.

## Plan file 07-consumer-stacks.md
# 07 — Named owned-consumer stacks

Work packages V7 (OpenPane local) and V8 (Crew and OpenPane Crew extension). Consumer work is required for end-to-end delivery. It is downstream of Switchboard library acceptance, so it does not block coding V1–V6 or constitute an unavailable upstream dependency. This planning session does not authorize external issues, PRs, consumer edits or publication of package artifacts.

## Proposed request map

Canonical handoff specifications are the anchors in this file until the target repository's current tracker is discovered. No external request has been filed or accepted. Requested by Matt Spurlin, planning date 2026-12-11 UTC. Decision owner: Matt Spurlin; execution owner: unassigned for each named repository; Matt is accountable for obtaining assignment and target-maintainer acceptance before consumer execution. Neither assignment nor acceptance has occurred. Priority: required dependent delivery stack. No new repository is proposed.

| Handoff | Owner / demonstrated consumer | Affected work | Blocking status and exact unblock evidence |
| --- | --- | --- | --- |
| [OP-VOICE](#op-voice--operatorworksopenpane) | operatorworks/openpane maintainer; demonstrated immutable Switchboard core/Pi/Claude pins | V7, V8 consuming extension | Downstream integration gate. Exact Switchboard source commit and tarball SHA-256 for every installed alias; passing installed-package and browser voice journey results; linked consumer commit. |
| [CREW-VOICE](#crew-voice--operatorworkscrew) | operatorworks/crew maintainer; demonstrated namespace imports/vendoring and native agent use | V8 | Downstream integration gate. Exact upstream source commit, tarball SHA-256, vendoring output, durable receipt/restart tests and client schema commit; linked OpenPane extension integration result. |
| DISCOVERED-CONSUMERS | Matt / implementing maintainer; additional consumers prospective until inventory proves use | V1 inventory, V8 follow-ups | Gate before shared breaking contract lands. Search owned manifests/lockfiles/aliases/tarballs and AG-UI reducers; record named repositories or an explicit bounded negative result. Add one named handoff per discovery with actual change points and acceptance. |

Read current instructions and tracker in each target before creating requests. Link target issue IDs back here at execution. Owner acceptance and implementation completion are distinct. No usable future voice artifact pin exists yet; create it from a tested clean implementation revision, not this plan commit.

## OP-VOICE — operatorworks/openpane

Observed source: `739814af7147e6fb303003a593d72eecf0982fab`. Demonstrated seams: [host integration](https://github.com/operatorworks/openpane/blob/739814af7147e6fb303003a593d72eecf0982fab/docs/architecture/switchboard-integration.md), [Pi alias](https://github.com/operatorworks/openpane/blob/739814af7147e6fb303003a593d72eecf0982fab/docs/integration/switchboard/pi.md), [Claude pin](https://github.com/operatorworks/openpane/blob/739814af7147e6fb303003a593d72eecf0982fab/docs/integration/switchboard/claude.md). Current source inspection is required before selecting new route/reducer filenames; these documents do not prove voice already exists.

Stack OP1 after V2/V6 contract artifact: repin `vendor/switchboard.json`, `vendor/switchboard-pi.json`, `vendor/switchboard-claude.json`, every other installed Switchboard adapter alias and lockfile together. Preserve exact source/artifact digests and Node-only `packages/host` boundary. Update host wrappers for intentional breaking changes. Do not publish compatibility adapters or dual protocol surfaces. Use the repository's actual vendoring/package verification commands after reading its package scripts; record those exact commands in the target implementation task before editing.

Stack OP2 cascade after V4 + V5a projection (Realtime routes follow V5b): add proposed host voice owner/routes under existing `packages/host` and the existing server route insertion points discovered during OP1. Host owns auth, provider keys/client-secret brokerage, finite admission/budget checks, journal transactions, ACK high-water storage, renderer lease, media/event attachment and selected-agent configuration. Existing private-overlay auth remains the deployment boundary; no device pairing or attestation. Persist schema version on new voice records. No old voice data migration is needed; incompatible experimental records may be explicitly reset after pending effects are reconciled.

Stack OP3 after OP2: extend current conversation contracts/reducers and `@openpane/host/agui` export seam with versioned voice state, generated captions, heard transcript snapshots, uncertainty, task receipts and ordered resume cursor. Deduplicate by host sequence; a later snapshot supersedes the heard view without erasing full generated task output. Wire the Switchboard `/voice/browser` capture/AudioWorklet renderer into the web package at current UI entry points; OP1 makes that vendored browser entry available outside the Node-only host package. Add UI integration with mic permission, Start/Mute/Interrupt/Finish, keyboard/text alternative, actual resampling, played ACKs and visible reconnect/half-duplex state. A failed mic permission leaves text chat usable and does not create a billable provider session. Stop local playback immediately on interrupt or disconnect.

OP acceptance also includes local-host process-restart reconstruction with a stored intent that produces zero second dispatches. The first local live profile uses the WS relay and Switchboard browser ACK producer; WebRTC has separate weaker-evidence acceptance and cannot satisfy the strict sample profile by relabelling estimates. OP acceptance: fake-provider browser journey confirms first audio before agent completion, 2 s queue ceiling, 500 ms capture ring, no old-epoch playback, exact renderer sample receipts, missing-ACK uncertainty, rejected stale-tab ownership, and automatic reconnect without duplicate agent dispatch. Reducers pass duplicate/out-of-order event and post-run transcript-revision fixtures. Real device/AEC journeys require separately authorized qualification and cannot be marked passed by fake PCM tests. Native/mobile entries remain unqualified until they supply a genuine sink/clock and pass the same evidence tests.

## CREW-VOICE — operatorworks/crew

Observed source: `9d6aea13f42ec101a850b5037344e893c977b6c0`. Demonstrated [vendoring script](https://github.com/operatorworks/crew/blob/9d6aea13f42ec101a850b5037344e893c977b6c0/scripts/vendor-switchboard-observability.mjs) and supplied research seams `src/service/codex.ts`, `src/service/pi-launch.ts`, `packages/client`, `docs/frontend-tools.md`. Reinspect implementation before relying on documented future frontend-tool behavior.

Stack CR1 after V6, independently of OpenPane pin edits: extend current vendoring/package inputs and repin `vendor/switchboard` artifacts/lockfiles from a clean tested upstream commit. The observed vendoring script requires exact Node 24.22.3 and a clean tracked upstream tree; use a separate clean checkout to pack rather than including uncommitted research. Replace obsolete host calls directly and compile all consumers.

Stack CR2 after CR1: integrate the proposed voice owner at existing service boundaries. Store voice-session/task/operation/provider-call correlation and independent effect/delivery receipts durably. Preserve current member authorization and worker isolation. Serialize native adapter segments, recover unknown operations by inspection, and publish streamed user-facing text without waiting for complete tasks. A media reconnect must neither launch a second worker nor replay a pending approval. Implement the same lease/epoch and journal compare-and-set rules as OpenPane, with Crew as the durable voice owner for the through-Crew journey; OpenPane is capture/renderer and authenticated forwarding client only. Local sessions use OpenPane as owner. At session creation the host fixes `authorityRepo`, owner-instance identity and conversation scope in the session descriptor; every media/control/ACK attachment binds that descriptor and current lease fence. OpenPane through-Crew forwarding performs no local turn admission or orchestration publication. Crew sends committed journal projections/task receipts back to OpenPane. A route change starts a new explicitly chosen logical session after reconciling the old one, rather than transferring authority implicitly. Never let both services dispatch the same turn.

Stack CR3 after CR2: extend `packages/client` contracts consumed by the separately owned OpenPane OP4 extension with voice projection/session/playback/task events, replay cursor and renderer lease. OpenPane owns capture/playout; Crew owns its authorized backend task execution and receipts. OP3 and CR3 both consume `operatorworks.voice@1` and the same multiplexed source envelope. Route ACKs to Crew for through-Crew sessions as the single durable voice owner and never claim a headless process heard sound. Reusing text-only agents through the provider tool bridge does not grant those agents native tool support.

Crew acceptance: process-restart fixture proves stored intent blocks redispatch, accepted work is reconciled, duplicate call IDs/changed arguments are rejected, undelivered results can be redelivered without rerunning effects, and task completion survives speech interruption/disconnect. Combined OpenPane→Crew fixture sends duplicate attachments/commands through both services and proves only Crew journals turn admission, ACK high-water and orchestration sequence. The fake-audio journey reproduces the local transcript and reconnect invariants and preserves pending native approval targets. Record actual target repo check/build/test commands from current manifests before implementation; do not run guessed or live engine scripts.

Stack OP4 (OpenPane maintainer, execution owner unassigned) after OP3 + CR3: integrate the OpenPane Crew extension and combined journey, pinning a Crew client built against the same tested Switchboard source/artifact set used by OpenPane. V1 verifies the actual Crew-client consumption path and host reachability; do not invent package aliases. OP4 owns all extension edits in openpane; Crew maintainer owns CR3 service/client schema. OP/CR configured incremental agent path must not be final-only at initial streaming delivery.

## Stack order, rollout and rollback

Order: V1 inventory → Switchboard V2–V6 contracts/providers/qualification → immutable implementation artifacts → OP1 and CR1 pin updates → OP2/OP3 local journey → CR2/CR3 → OP4 OpenPane Crew extension → combined acceptance. Contract-only artifacts may unblock consumer scaffolding earlier, but never count as adoption evidence. Final adoption pins the integrated source commit and artifact digests whose installed voice fixtures passed. Each newly discovered owner gets a named dependent stack before the breaking contract merges.

No feature flags. Configure one explicit strategy per session and terminate/reopen to change provider/model/voice. With no active users, deployment may stop sessions, reconcile pending effects, then move the owned pins together. Roll back source and all affected pins to a coherent prior artifact set; preserve operation receipts and uncertain outcomes. Never replay tasks or resurrect unacknowledged audio to make rollback appear seamless. Do not delete receipt data with a reset of experimental voice UI state.

## Plan file 08-execution-handoff.md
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
