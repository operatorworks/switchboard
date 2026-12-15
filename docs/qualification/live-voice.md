# Live voice qualification

Implementation scope: Switchboard only, no active users, no compatibility shims or flags. OpenPane OP-VOICE and Crew CREW-VOICE remain downstream follow-ups in `.agents/plans/live-voice/07-consumer-stacks.md`. No consumer repositories are modified. The owner authorized the bounded live Deepgram/OpenAI checks recorded below on 2026-12-12. Credentials are used only from process environment; local model inference remains excluded.

## V1 evidence (2026-12-12)

Official documentation retrieved read-only:

- [Deepgram Aura protocol](https://developers.deepgram.com/reference/text-to-speech/speak-streaming): `/v1/speak`, Speak, Flush/Flushed, Clear/Cleared; raw linear16 24 kHz configured explicitly. These are processing boundaries, not renderer receipts or word alignment.
- [Aura limits](https://developers.deepgram.com/docs/streaming-text-to-speech), [Flush](https://developers.deepgram.com/docs/tts-ws-flush): documented 2,000 characters/payload, 2,400 characters/minute, 20 Flush/60 seconds, 60-minute connection. Limits are injectable and tested with fake time; no invented five-second spacing.
- [Flux quickstart](https://developers.deepgram.com/docs/flux/quickstart): `/v2/listen`, linear16 mono 16 kHz, 80 ms writes; only confirmed EndOfTurn admits input. The [Flux protocol](https://developers.deepgram.com/reference/speech-to-text/listen-flux) recheck also establishes ForceEndTurn for manual finalization; Nova Finalize is not sent to Flux. Nova-3 uses `/v1/listen`, final segments plus speech_final.
- [Realtime conversations](https://developers.openai.com/api/docs/guides/realtime-conversations): GA nested audio configuration, explicit `gpt-realtime-2.1` family, host-created responses, committed input identity separate from ASR. [Server controls](https://developers.openai.com/api/docs/guides/realtime-server-controls) describes sideband; GPT-Live is a separate API and remains deferred.

Consumer manifests fetched read-only from connected GitHub on this date: OpenPane `packages/host/package.json` blob `1e421bfe9e6d37ed838094b97b2223bf6d81106a` pins Switchboard `c9179737ec340dbbde284af4b11bcf2608756938` through root and three engine aliases. Its `extensions/crew/package.json` blob `4f1fb91980b40e732c30ba63357d919a7c30a0bf` pins `@birbcrew/client` revision `dfe1c288bc4f0e338011389e10ad35656d6e4154`. Crew root manifest blob `9d736293df09c056cb836ac901b8cc904abc272b` pins Switchboard `55e04a1d255ce4d5acf6302a900f57e0bb718b70` and a separate observability extraction. Its vendoring script blob `b5481b5f9e71334055b1d8ea26af40a2cc7f62ed` requires clean tracked source and Node 24.22.3. This bounded inventory is not an exhaustive organization-wide search. No additional consumer was demonstrated.

Adapter capabilities must follow the selected invocation path: Codex-host observes progressive text; Pi-host injected stream is progressive after V3, its route is final-array; Cursor is message-granular; Claude/Pi text runtimes restrict host tools; OpenCode has no generic host-tool/restore parity. Native built-ins imply opaque effect visibility unless separately qualified. Consumer maintainers must choose and verify the actual deployed progressive route in OP2/CR2.

## Bounded DGX Spark live qualification (2026-12-12)

Owner authorization: this follow-up explicitly permits a handful of short paid
Deepgram STT/Aura and OpenAI Realtime turns, deterministic agent/tool execution,
no load tests or automatic retry loops, and stopping on the first repeated
failure. Both `DEEPGRAM_API_KEY` and `OPENAI_API_KEY` were present in the process
environment. No credential files were accessed. No provider payloads, recordings,
headers, ephemeral secrets or tokenized URLs were retained.

Harness: [tests/live/README.md](../../tests/live/README.md),
`SWITCHBOARD_LIVE_VOICE=1 npm run test:live:voice`, after `npm run build`.
Without opt-in, both tests skip. The `.mjs` filename is deliberately outside the
`npm test` discovery glob; offline CI and installed-package voice fixtures remain
unchanged. `ws` is a direct, exact-pinned development dependency for authenticated
WebSocket connections. No native engines, extra agent credentials, local models,
fable or astra were used.

| Strategy / models | Result | Measured client latency | Audio / control evidence |
| --- | --- | --- | --- |
| Cascade: `aura-2-thalia-en` → `nova-3` → deterministic streaming Switchboard agent → `aura-2-thalia-en` | PASS (final Deepgram-only recheck) | 2,760 ms input speech; STT confirmed final **57 ms** after capture ended; first Aura reply byte **69 ms** after first agent text delta | **11** reply chunks / **21,120** PCM bytes while agent remained active; Clear sent; local socket retired; late audio fenced; Cleared not observed |
| Realtime WS relay: requested `gpt-realtime-2.1`, `marin`, 256 output-token cap | BLOCKED / live test FAIL: supplied OpenAI key rejected | First audio, transcript and tool round trip **not measured** | First connection closed before setup completed; second produced an error during session update. Separate authenticated `/v1/models` availability check returned **HTTP 401**. No successful model availability, tool, audio or transcript claim. |

Four short cascade turns were run, with no workload loop. The first passed with
2,560 ms input, 109 ms STT final latency, 153 ms first reply byte and one chunk
(1,920 bytes), interrupted immediately after audio arrived. The second passed
with 2,800 ms input, 107 ms STT final latency, 145 ms first byte and 12 chunks
(23,040 bytes), allowing 200 ms before Clear. The third reached 2,480 ms input,
55 ms STT final latency, 107 ms first byte and 12 chunks, but **failed the harness**:
its new second text delta ended with a period and was conservatively held until
agent completion; Clear intentionally omitted that pending clause, which the
strict gap assertion rejected. The final harness uses an unambiguous exclamation
boundary for both deltas, emitting the second only after actual first audio,
and passed with the table's numbers. This corrects the probe rather than ignoring
gap events or changing library speech safety. Cleared was not observed in any
run. These are single observations, not a latency distribution.

There were **two** unsuccessful Realtime connection attempts and one non-inference
model-list check; OpenAI calls stopped at the repeated failure. No model fallback
or repeated key attempts followed.
`OPENAI_API_KEY` is present but rejected; no provider key is missing. Whether this
account supports `gpt-realtime-2.1` or `gpt-realtime-2.1-mini` remains unknown.

The Realtime test is implemented through the actual Switchboard relay connection,
host-issued grant and deterministic `createVoiceToolBridge`. It uses a fixed text
request plus a real 200 ms PCM-silence commit, forces exactly one initial tool call,
requires the real function-output acknowledgement, then requires completed audio
and transcript output with tools disabled. Its post-authentication path remains
**unexecuted against the provider** because of the rejected key; rerun once usable
process credentials are supplied and live authorization applies. This probe does
not qualify Realtime input speech recognition.

Provider observations: Aura accepted explicit raw linear16 24 kHz configuration,
Speak/Flush and Flushed boundaries; Nova accepted paced mono linear16 16 kHz,
Finalize and a confirmed final transcript of the fixed nonsensitive request.
Audio is generated and resampled entirely in memory. No schema/rate-limit or
format mismatch was observed on Deepgram. Aura Clear retires the socket immediately
in this adapter, so the run proves local retirement/fencing and Clear submission,
**not** Cleared acknowledgement, acoustic silence or provider late-byte isolation.
OpenAI error payloads were suppressed; HTTP 401 is the definitive credential
rejection evidence rather than an assumed model/schema defect. The protocol recheck exposed a separate acknowledgement bug: the adapter only
handled `conversation.item.created`, while the current
[client event reference](https://developers.openai.com/api/reference/cli/resources/realtime)
specifies `conversation.item.added` after a client item create. The adapter now
handles both documented events. An offline regression failed before the fix
(one response instead of two), then passed, and proves duplicate acknowledgements
start exactly one continuation. This is schema/offline evidence, not a successful
live OpenAI observation.

Timing uses one client monotonic clock: STT from last paced input sample, Aura
from first normalized agent text delta. These single observations exclude device
rendering and are neither p50/p95 nor a human-heard latency claim. The fake agent
waits for actual provider audio before completing; it does not slice a completed
answer into artificial deltas.

Follow-up offline validation: `npm run check`, `npm run build`, `npm run lint`,
`npm test` (**949/949**, including the new acknowledgement regression), `npm run verify:package` (including
**113/113** installed voice scenarios), `npm run verify:agui` (**31** event types,
**98** definitions, **219** pinned fixtures), and `git diff --check` passed on Node
24.22.3 / npm 11.19.1. Default live invocation skips both tests without network.
An initial overlapping check/test/package run failed a package type probe while
`dist` was being rebuilt and a one-second subprocess deadline; subsequent runs
passed unchanged. Run these gates sequentially to avoid build-output races.
The acknowledgement fix is covered in both source and installed-package voice tests.

## Realtime rerun with a replacement OpenAI key (2026-12-11, Eastern time)

Rerun on the DGX Spark on Friday 2026-12-11 between 10:48 PM and 10:53 PM ET
(03:48-03:53 UTC on 2026-12-12), after the owner supplied a replacement OpenAI
key in the Spark login environment under the name `SWITCHBOARD_OPENAI_API_KEY`.
The harness reads `OPENAI_API_KEY`, so a local wrapper outside the repository
mapped that value into `OPENAI_API_KEY` and loaded `DEEPGRAM_API_KEY` from the
previously approved env file. No key value was printed, logged or committed.
A non-inference `GET /v1/models` check with the replacement key returned
**HTTP 200**, as did `GET /v1/models/gpt-realtime-2.1`.

| Strategy / models | Result | Measured client latency | Audio / control evidence |
| --- | --- | --- | --- |
| Realtime WS relay: `gpt-realtime-2.1`, `marin`, 256 output-token cap, one forced `run_agent` call | **PASS** (second and third attempts; first attempt failed on a harness input defect, below) | Tool round trip, eligible call receipt to provider function-output acknowledgement: **79 ms** (78 ms on the prior pass); tool execution plus output send **2 ms**; first audio **4,683 ms** and first transcript **4,526 ms** after paced input streaming began | Input committed by server VAD; exactly **1** tool execution; function-output acknowledgement arrived as **`conversation.item.added`**; two completed responses; **2** reply audio chunks plus transcript deltas; no further tools |
| Cascade: `aura-2-thalia-en` -> `nova-3` -> deterministic streaming Switchboard agent -> `aura-2-thalia-en` | **PASS** | 2,960 ms input speech; STT confirmed final **54 ms** after capture ended; first Aura reply byte **69 ms** after first agent text delta | **17** reply chunks / **32,640** PCM bytes; Clear sent; local socket retired; late audio fenced; Cleared not observed |

**Harness defect found and fixed.** The first Realtime attempt with the valid key
failed at `tool-and-audio` with provider error `input_audio_buffer_commit_empty`
("buffer too small ... buffer only has 0.00ms of audio"). Small raw-protocol
diagnostics (four short connections, no responses requested) showed the cause:
the adapter configures `server_vad`, and with VAD enabled the provider does not
retain silence and rejects a manual `input_audio_buffer.commit` once the buffer
is empty. Manual commit does succeed mid-utterance while speech is buffered, and
with `turn_detection: null` a silence commit succeeds. Speech streamed under
server VAD is committed automatically after `speech_stopped`. The probe
previously appended 200 ms of PCM silence and committed manually, which can
never succeed under the adapter's VAD configuration. This also exposed a
capability mismatch: the adapter now advertises manual commit as unavailable
with server VAD. The probe now synthesizes the
fixed request with Deepgram Aura in memory (one short TTS request), streams it
plus 1.5 s trailing silence through `capture` in 100 ms blocks, and lets server
VAD commit the turn. The Realtime probe therefore now also needs
`DEEPGRAM_API_KEY` for input speech.

**bbf0584 confirmed live.** The provider acknowledged the function-call output
with `conversation.item.added` in both passing runs, and the adapter continued
to the second response with audio and transcript. Before bbf0584 the adapter
ignored that event, so the continuation would not have started.

Timing note: Realtime first audio/transcript are measured from the start of
paced input streaming, so they include about 4.3 s of streamed input audio
(speech plus trailing silence) and the VAD silence window; they are not
end-of-speech latency. All values are single observations, not p50/p95.

Live call count for this rerun: three Realtime harness attempts (one fail, two
pass), four diagnostic Realtime connections, three Deepgram Aura TTS requests
for diagnostics plus one per passing Realtime run, one cascade turn, and two
model-list checks. No retries looped automatically and no model fallback was used.

Offline gates after the probe change, run sequentially on the Spark (Node
24.22.3 / npm 11.19.1): `check`, `build`, `lint`, `test` (**949/949**),
`verify:package` (**113/113** installed voice scenarios), `verify:agui` and
`git diff --check` passed. Without opt-in, both live tests still skip.

## Pending live qualification — Matt

Remaining items need applicable explicit provider/model/workload authorization. The bounded owner-approved Spark check above completes only the listed protocol observations:

- ~~OpenAI credential replacement~~ Done 2026-12-11 ET: the replacement key was accepted, `gpt-realtime-2.1` is available to the account, and the Realtime tool/audio/transcript run passed (see rerun above). Deepgram Nova-3/Aura voice availability and basic schemas ran above; broader quotas/source limits remain pending.
- Aura useful first audio while agent remains active **ran/passed above**. Sustainable multi-turn Speak/Flush pacing, Clear/Cleared late-byte isolation and text/audio attribution remain pending. A failed gate blocks a live-qualified cascade claim.
- Nova actual Finalize/confirmed final **ran/passed above**. Flux actual finalization/end-of-turn, first syllable preservation, reconnect overlap and socket rotation remain pending.
- Realtime 2.1 WS relay: real nested settings/events and the tool round trip **ran/passed above**; input rejection/deletion acknowledgement, cancellation/truncation, delegated-call eligibility, context grant delivery, result redelivery and primary recovery remain pending.
- Realtime WebRTC SDP brokerage, call-ID sideband attachment/reattachment, cancellation/clear, old track retirement, and honest provider-buffer evidence. Exact per-item sample mapping remains unqualified.
- Real renderer/device/headset AEC, speakers/Bluetooth/device changes, output resampling, mute/track gating, microphone permissions, keyboard/text/screen-reader flows and interrupt-to-silence p95 target below 150 ms.
- Physical-device startup/subsequent-turn p50/p95 by strategy/model/agent/network; aspirational fast-agent 1.5 s end-of-speech to first-render target, false interruptions, gaps, retries and stage costs.
- Actual host durable-store crash/CAS/lease/retention/budget enforcement and 45-minute workload in OP2/CR2; local-host and via-Crew browser journeys and immutable artifact repins in OP1/CR1/OP4.

Synthetic fixtures establish software ordering and bounds only. Sample-rendered evidence means sink consumption, never proof of physical hearing. Live latency/account evidence is limited to the bounded Spark observations above; acoustic quality and exact-word alignment remain unqualified. GPT-Live comparison (V9), Flux TTS, Voice Agent, telephony, native renderers and strict heard-only native history remain deferred.

## Controlled library evidence

V1 records the bounded consumer/protocol recheck above. V2 supplies the isolated VoiceSession/journal/media/playback/recovery contracts and serialized fault store. V3 supplies normalized drivers, explicit spoken selection, source ranges and progressive Pi-host injected delivery with late-tool validation. V4 supplies Flux/Nova confirmed-turn handling, bounded Aura Speak/Flush pacing and socket retirement/replacement. V5 supplies GA Realtime relay/sideband protocol controls, durable delegation grants/task receipts and multiplexed AG-UI projection. V6 supplies the separate DOM build, standalone worklet, capture resampling/gating, controlled fixtures and installed-package checks. These library components require the documented host authority/store/transport integration; they do not implement the excluded consumer UI/service stacks.

Controlled gates on Node 24.22.3 and npm 11.19.1: `npm run check`, `npm run build`, `npm run lint`, `npm test` (948 passed, including 112 voice scenarios), `npm run verify:package` (all 112 voice scenarios repeated against installed JavaScript), `npm run verify:agui` (31 event types, 98 definitions, 219 pinned fixtures), and `git diff --check` passed. The package checks also compile browser declarations with DOM and `types: []`, reject invalid model/control consumers, load voice/provider/browser entries without optional peers, and verify the standalone worklet is shipped without imports. Voice source scenarios deny network access and retain the native SDK tripwire; Pi-host runtime uses controlled SDK stubs.

Fixtures include fixed signal hashes, partial agent→Aura→synthetic render receipts before completion, ACK/store/lease races, compaction during an open source, a 45-minute synthetic ACK workload, a faster-than-realtime 30-second audio pacing case, revoked/stale delegation attempts, WS item cutoff mapping and weaker WebRTC evidence. All timings use synthetic time. Host loops supply tick/retry scheduling and actual durable-store transaction/materializer/lease implementations; consumer-specific crash, authorization and acoustic qualification remain pending above.


The host's atomic ACK implementation uses `applyVoicePlayedAck`; public compaction snapshots expose only the cursor, public materialization and playback evidence, while operation/grant ledgers stay on internal `read`. `advancePlayback` records newly issued sample ranges incrementally. Media-loss callbacks carry the originating provider epoch. Automatic reconnect preserves its deadline and attempt count, while explicit `resume('manual')` may open a new recovery window within the unchanged logical cap; automatic Resume cannot undo Finish. The monotonic/UTC anchor prevents clock rollback from extending deadlines.

Cascade speech takes a distinct generation ID and an awaited host `admitClause` callback. That callback commits eligible speech/source ranges under the current fence before Aura writes; a storage failure fences speech while preserving native task settlement. Aura sinks bind an immutable epoch/group, coalesce clauses, await a bounded final processing boundary, and retain rolling quotas across socket replacement. Processing attribution remains coarse and never establishes exact words. Browser `beginGeneration` changes output within one media attachment, and bounded retired identities forward late terminal ACKs.

Realtime waiting input, response intent/acknowledgement, cancellation state and deletion barriers are durable. Pre-response delegation grants bind to the response-intent reference; the actual provider response ID is associated when observed. Tool-result and completion responses grant no new input or task authority. Reconciliation of unknown provider effects is explicit and never dispatches a previous unknown operation. The integrated Pi-host/Aura/worklet test observes zero played samples before sink consumption, then commits the renderer ACK while agent completion remains gated.

The host journal additionally implements non-retrying `withFence`: check the live lease and invoke the writer atomically with ownership acquisition, releasing the journal lane before asynchronous completion. A host writer that delays its physical write must check that fence at actual entry. Fixture coverage proves entry fencing, not cancellation of already-entered external effects. Capture requires explicit 16/24 kHz negotiation and originating attachment identity. Controls use a separate `controlVersion`; operation keys are namespaced independently of delegated authority.

Blocked recovery retires provider/media epochs before replacement, including when close fails. Attach and provider write waits are bounded. Realtime hosts explicitly call `replaceRealtimeEpoch` only after authoritative old-conversation retirement and restoration of waiting input context; unresolved old effects remain unknown. Interruption bars promotion until required truncation evidence is observed and `finishInterrupt(interruptionId)` succeeds. Missing acknowledgements require host reconciliation, never blind replay. Delegation requires explicit completed/pending/failed outcomes; only completed effects produce the completion outbox, and later native settlement uses `settleTask`.

STT constructors require an absolute `captureStartSample` and prior `confirmedRanges` from the host journal; retain `onTurn` ranges and restore them across socket replacement. Overlap yields an explicit gap rather than a fresh dispatch. Nova finalization timeout surfaces the confirmed prefix as uncertain for host confirmation. Realtime eligibility facts are durable; reconstruction without continuous eligibility observation completes an addressable call as unknown without dispatch.

The maintained session and ACK paths share one playback/listening derivation. Automatic retries retain the original grace window and use the same jittered policy as the public delay helper. STT serializes PCM and finalization through one bounded writer; Nova candidate text carries its observed sample range. A durable call disposition arbitrates delayed native admission against no-execution settlement. Function-output acknowledgement enables its recorded continuation, and pending user input takes priority over task follow-ups. Aura group settlement retains accepted/omitted pressure through Clear races.


The second review's controlled regressions cover late truncation recovery retiring
playback before promotion, independent next-turn failure reporting, and an
acknowledgement arriving during the wait with no remaining manual timers. Response
preparation carries an expiring scope through grant transactions and provider
context writes; provider creation gets its own acknowledgement window. UTC-domain
deletion deadlines advance with monotonic elapsed time across wall-clock steps.
Browser overflow ranges include muted and suppressed attached input quanta at the
device rate; delivered capture offsets remain admitted PCM at the configured input
rate. The standalone worklet gate parses JavaScript module syntax and require calls,
including optional calls, template substitutions and regex literals.

The live harness now matches the outgoing continuation's `metadata.input_ref` to
the acknowledged function call. Only positive PCM byte and caption character counts delivered by the adapter callbacks for
that provider response ID and its completed terminal satisfy qualification; raw
frames from a rejected response cannot satisfy it. Input speech HTTP status,
invalid PCM and timeout failures retain local redacted reason codes. These are
offline regression results, not an additional paid provider qualification run.

Round-three controlled regressions bound durable preparation recovery and start
creation acknowledgement grace at fenced transport admission. Preparation uses
monotonic elapsed time; provider deadline estimates do not advance shared host
timestamps after wall-clock correction. Interruption clear and completion are
ordered by the interrupt command operationId; completion requires every captured
playback item’s truncate acknowledgement. A pending clear returns a preparing
turn to the waiting lane. Transports admit writes synchronously, with promises
reporting completion only; they cannot defer scope or lease admission. Expiry
before transport admission records no provider effect and emits no ambiguous-write
gap. Cleanup failure preserves an already observed TTS HTTP status. These results
are controlled regressions, without another live provider qualification run.

## Realtime redesign integration gate (2026-12-14)

The reducer and ordered-queue implementation passed the full serialized local
gate on Node 24.22.3 and npm 11.19.1: lint, type checks, 1,177 source tests,
build, package verification, guarded Codex tests, AG-UI verification and compiler
controls. Package verification repeated 332 installed voice scenarios. There were
no failed or skipped offline tests. The guarded run passed 38 named tests and
20 inert controls. Compiler controls do not establish native compatibility or
confinement.

Source and installed voice runs each passed seeds 1–64 with 128 choices per seed
(8,192 choices), 72 boundary permutations, and the independent statechart's
86,112 states and 343,640 edges. Its fair-success analysis found no stranded
interrupt; all four mutations produced counterexamples. The regression manifest
covers 174 source obligations through 242 bindings to 183 named scenarios.

Both bounded live workloads were invoked once, sequentially, using the configured
login shell and operator CI environment. Cascade skipped because
`DEEPGRAM_API_KEY` was absent. Realtime skipped because `OPENAI_API_KEY` and
`DEEPGRAM_API_KEY` were absent. Neither made a provider request. Exit zero with a
skip is not a live pass: final redesign integration remains blocked pending
provider credentials in that authorized environment and successful bounded live
runs. Earlier live observations above do not qualify the redesigned adapter.

Sideband delivery, physical rendering and acoustic timing remain outside these
relay workloads. No raw audio, transcripts, frames or credential values are
retained as qualification evidence.


## Redesign correctness review C1

Offline regressions now cover FIFO retry across clear and terminal ingress,
monotonic physical invocation evidence, stale-generation plan confirmation,
refused clear rollback, and exact late sideband buffer ownership. Superseding
session controls reuse frozen truncate receipts. Providers without the Realtime
finish protocol retain session-fenced, bounded clear/truncate invocation.

Request expiry while waiting for journal progress is epoch-fatal and emits
`realtime-request-timeout-replace-epoch`. An expired queued or pending command
cannot become a later provider effect. Overflow persists unknown response state;
a matching terminal resolves it. Completion narration requires successful result
context transmission and a boundary without an active interrupt. Preparation
context writes retain the original scope deadline while parked; completed
preparation proofs last until invocation within their process and epoch.

The traceability map includes all 39 C1 finding IDs, merged into 19 roots. Seeded
receipt/clear/terminal schedules and the independent statechart include late
response creation during an interruption. These are offline ordering proofs;
they do not add live provider or acoustic qualification.

Round-2 correctness recovery coverage adds pipelined terminal/overflow read-back,
newer safety ingress between commit and read-back, parked-context cancellation,
per-request policy settlement (including duplicate item IDs and admission refusal),
input-commit identity, preparation failure promotion, cancel intent through unknown
creation, authoritative active deadline retirement, unrelated cancel errors, invalid
JavaScript reconciliation proofs, refused-write retries and public operation replay.
The C2 regressions exercise the real reducer and adapters. The seeded generator
adds 16 read-back/backlog schedules; a separate bounded recovery statechart checks
response identity, cancel intent and deadline ownership and detects four mutations.
These are offline software checks, with no new provider or acoustic qualification.

A `voice.operation` public event carries `{id, status: 'intent' | 'observed'}`;
operation payloads and detailed receipts stay on internal journal reads. Refused
pre-invocation provider operations may be retried with a new correlation label,
including delete, cancel, buffer clear, frozen truncate and completion context.
A fresh clear ID retries owed cancel/buffer writes; replay of an old ID remains a
lookup. Unknown invoked effects cannot be resent. Successful completion-context
replay preserves the sent receipt and does not enqueue another narration.
Finish success requires committed evidence; storage, lease and deadline failures
reject. Mute and media retirement revoke capture at queued physical writer entry
in both Realtime and Deepgram, including Deepgram's unsent finalization tail.

C2 local gates passed lint, type checks and all 381 voice tests, including the
regression inventory and both statecharts. The required full serialized test
suite remains unrun because the designated remote runner was unreachable.
This is an incomplete integration gate; the lead must run that suite and the
full verification gate before treating these fixes as qualified for merge.

## Final correctness round C3 (2026-12-15)

All 16 findings reproduced against the reviewed source and merge into 13 fixed
critical or high roots. C3 covers ingress generations through journal retries,
renderer credit retirement, physical Deepgram fencing (including takeover and
half-duplex playback), direct-provider plans, first-command replay hydration,
finish evidence, policy/deletion promotion barriers, observed reconciliation
identity, context validation/retry/cancellation, rejected transcription cleanup,
and correlated completion errors and unknown-effect replay.

The executable inventory binds every C3 source ID without GAP rows. The original
64 seeds by 128 choices still pass; 16 additional schedules permute queued audio,
cancel ingress, terminal events, ticks and tool receipts while input policy is
pending. The renderer chart and its four mutation checks still pass. The recovery
chart adds conflicting-proof checks; five small admission charts explore 42 states
and 88 edges and detect 12 deliberately broken admission/evidence transitions.
These remain offline software checks.

C3 ran directly in the checkout: lint, all type checks, 404 voice tests, and the
full serialized suite (1,249 tests) passed with no failures, cancellations or
skips. This completes the serialized suite left unrun by the C2 report above.
The full `npm run verify` gate remains assigned to the lead.
