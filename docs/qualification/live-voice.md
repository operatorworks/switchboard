# Live voice qualification

Implementation scope: Switchboard only, no active users, no compatibility shims or flags. OpenPane OP-VOICE and Crew CREW-VOICE remain downstream follow-ups in `.agents/plans/live-voice/07-consumer-stacks.md`. No consumer repositories are modified. No live provider requests, API keys, or local model inference are authorized or used.

## V1 evidence (2026-12-12)

Official documentation retrieved read-only:

- [Deepgram Aura protocol](https://developers.deepgram.com/reference/text-to-speech/speak-streaming): `/v1/speak`, Speak, Flush/Flushed, Clear/Cleared; raw linear16 24 kHz configured explicitly. These are processing boundaries, not renderer receipts or word alignment.
- [Aura limits](https://developers.deepgram.com/docs/streaming-text-to-speech), [Flush](https://developers.deepgram.com/docs/tts-ws-flush): documented 2,000 characters/payload, 2,400 characters/minute, 20 Flush/60 seconds, 60-minute connection. Limits are injectable and tested with fake time; no invented five-second spacing.
- [Flux quickstart](https://developers.deepgram.com/docs/flux/quickstart): `/v2/listen`, linear16 mono 16 kHz, 80 ms writes; only confirmed EndOfTurn admits input. The [Flux protocol](https://developers.deepgram.com/reference/speech-to-text/listen-flux) recheck also establishes ForceEndTurn for manual finalization; Nova Finalize is not sent to Flux. Nova-3 uses `/v1/listen`, final segments plus speech_final.
- [Realtime conversations](https://developers.openai.com/api/docs/guides/realtime-conversations): GA nested audio configuration, explicit `gpt-realtime-2.1` family, host-created responses, committed input identity separate from ASR. [Server controls](https://developers.openai.com/api/docs/guides/realtime-server-controls) describes sideband; GPT-Live is a separate API and remains deferred.

Consumer manifests fetched read-only from connected GitHub on this date: OpenPane `packages/host/package.json` blob `1e421bfe9e6d37ed838094b97b2223bf6d81106a` pins Switchboard `c9179737ec340dbbde284af4b11bcf2608756938` through root and three engine aliases. Its `extensions/crew/package.json` blob `4f1fb91980b40e732c30ba63357d919a7c30a0bf` pins `@birbcrew/client` revision `dfe1c288bc4f0e338011389e10ad35656d6e4154`. Crew root manifest blob `9d736293df09c056cb836ac901b8cc904abc272b` pins Switchboard `55e04a1d255ce4d5acf6302a900f57e0bb718b70` and a separate observability extraction. Its vendoring script blob `b5481b5f9e71334055b1d8ea26af40a2cc7f62ed` requires clean tracked source and Node 24.22.3. This bounded inventory is not an exhaustive organization-wide search. No additional consumer was demonstrated.

Adapter capabilities must follow the selected invocation path: Codex-host observes progressive text; Pi-host injected stream is progressive after V3, its route is final-array; Cursor is message-granular; Claude/Pi text runtimes restrict host tools; OpenCode has no generic host-tool/restore parity. Native built-ins imply opaque effect visibility unless separately qualified. Consumer maintainers must choose and verify the actual deployed progressive route in OP2/CR2.

## Pending live qualification — Matt

All items below are pending and require explicit provider/model/workload/budget/duration authorization before execution:

- Non-inference target-account model/voice availability, quotas, current schemas and source-limit recheck.
- Aura useful first audio while agent remains active; sustainable short-turn Speak/Flush pacing; Clear/Cleared late-byte isolation; any text/audio attribution. A failed gate blocks a live-qualified cascade claim.
- Flux/Nova actual finalization, end-of-turn timing, first syllable preservation, reconnect overlap and socket rotation.
- Realtime 2.1 WS relay: real nested settings/events, input rejection/deletion acknowledgement, cancellation/truncation, delegated-call eligibility, context grant delivery, result redelivery and primary recovery.
- Realtime WebRTC SDP brokerage, call-ID sideband attachment/reattachment, cancellation/clear, old track retirement, and honest provider-buffer evidence. Exact per-item sample mapping remains unqualified.
- Real renderer/device/headset AEC, speakers/Bluetooth/device changes, output resampling, mute/track gating, microphone permissions, keyboard/text/screen-reader flows and interrupt-to-silence p95 target below 150 ms.
- Physical-device startup/subsequent-turn p50/p95 by strategy/model/agent/network; aspirational fast-agent 1.5 s end-of-speech to first-render target, false interruptions, gaps, retries and stage costs.
- Actual host durable-store crash/CAS/lease/retention/budget enforcement and 45-minute workload in OP2/CR2; local-host and via-Crew browser journeys and immutable artifact repins in OP1/CR1/OP4.

Synthetic fixtures establish software ordering and bounds only. Sample-rendered evidence means sink consumption, never proof of physical hearing. No live latency, acoustic quality, account availability or exact-word alignment claim is made. GPT-Live comparison (V9), Flux TTS, Voice Agent, telephony, native renderers and strict heard-only native history remain deferred.

## Controlled library evidence

V1 records the bounded consumer/protocol recheck above. V2 supplies the isolated VoiceSession/journal/media/playback/recovery contracts and serialized fault store. V3 supplies normalized drivers, explicit spoken selection, source ranges and progressive Pi-host injected delivery with late-tool validation. V4 supplies Flux/Nova confirmed-turn handling, bounded Aura Speak/Flush pacing and socket retirement/replacement. V5 supplies GA Realtime relay/sideband protocol controls, durable delegation grants/task receipts and multiplexed AG-UI projection. V6 supplies the separate DOM build, standalone worklet, capture resampling/gating, controlled fixtures and installed-package checks. These library components require the documented host authority/store/transport integration; they do not implement the excluded consumer UI/service stacks.

Controlled gates on Node 24.22.3 and npm 11.19.1: `npm run check`, `npm run build`, `npm run lint`, `npm test` (898 passed, including 62 voice scenarios), `npm run verify:package` (all 62 voice scenarios repeated against installed JavaScript), `npm run verify:agui` (31 event types, 98 definitions, 219 pinned fixtures), and `git diff --check` passed. The package checks also compile browser declarations with DOM and `types: []`, reject invalid model/control consumers, load voice/provider/browser entries without optional peers, and verify the standalone worklet is shipped without imports. Voice source scenarios deny network access and retain the native SDK tripwire; Pi-host runtime uses controlled SDK stubs.

Fixtures include fixed signal hashes, partial agent→Aura→synthetic render receipts before completion, ACK/store/lease races, compaction during an open source, a 45-minute synthetic ACK workload, a faster-than-realtime 30-second audio pacing case, revoked/stale delegation attempts, WS item cutoff mapping and weaker WebRTC evidence. All timings use synthetic time. Host loops supply tick/retry scheduling and actual durable-store transaction/materializer/lease implementations; consumer-specific crash, authorization and acoustic qualification remain pending above.


The host's atomic ACK implementation uses `applyVoicePlayedAck`; public compaction snapshots expose only the cursor, public materialization and playback evidence, while operation/grant ledgers stay on internal `read`. `advancePlayback` records newly issued sample ranges incrementally. Media-loss callbacks carry the originating provider epoch. Automatic reconnect preserves its deadline and attempt count, while explicit `resume('manual')` may open a new recovery window within the unchanged logical cap; automatic Resume cannot undo Finish. The monotonic/UTC anchor prevents clock rollback from extending deadlines.

Cascade speech takes a distinct generation ID and an awaited host `admitClause` callback. That callback commits eligible speech/source ranges under the current fence before Aura writes; a storage failure fences speech while preserving native task settlement. Aura sinks bind an immutable epoch/group, coalesce clauses, await a bounded final processing boundary, and retain rolling quotas across socket replacement. Processing attribution remains coarse and never establishes exact words. Browser `beginGeneration` changes output within one media attachment, and bounded retired identities forward late terminal ACKs.

Realtime waiting input, response intent/acknowledgement, cancellation state and deletion barriers are durable. Pre-response delegation grants bind to the response-intent reference; the actual provider response ID is associated when observed. Tool-result and completion responses grant no new input or task authority. Reconciliation of unknown provider effects is explicit and never dispatches a previous unknown operation. The integrated Pi-host/Aura/worklet test observes zero played samples before sink consumption, then commits the renderer ACK while agent completion remains gated.
