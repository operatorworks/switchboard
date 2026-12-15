# Live voice proposal: Realtime over WebRTC with a host sideband, and a controlled WS relay when sample evidence is required

## 1. Central idea

There is one provider-neutral `VoiceSession` contract. It has three concrete transports, chosen by configuration rather than flags:

| Transport | Media path | Control and tool owner | Strongest playback evidence it can claim |
|---|---|---|---|
| `cascade-ws` (Deepgram Flux/Nova → any Switchboard text agent → Aura) | Browser ↔ host WS (binary PCM) ↔ Deepgram | Host | `sample-offset` (host AudioWorklet renderer ACKs) |
| `realtime-webrtc` (default for `gpt-realtime-2.1`) | Browser ↔ OpenAI WebRTC, direct | Host, via a server sideband WS bound to the call | `provider-buffer` (plus a labelled `estimated` local timing) |
| `realtime-relay` | Browser ↔ host WS ↔ OpenAI Realtime WS | Host | `sample-offset` |

Realtime defaults to WebRTC for three reasons. It gets browser-native echo cancellation on the WebRTC path. It gets congestion control and jitter handling without host media load. It removes one network hop. The host remains the single authority for session configuration, tools, journal, resume and AG-UI publication, because it brokers the SDP exchange and holds the sideband.

The trade is honest. On WebRTC the host cannot prove which sample of which item reached the speaker. Its strongest claim is what the provider reports about its own output buffer and truncation. A product surface that requires per-item played-sample evidence declares `requiredPlaybackEvidence: 'sample-offset'`. `VoiceSession.open` then rejects `realtime-webrtc` with `unsupported-evidence`, and the host selects `realtime-relay`. This is capability negotiation, not a rollout flag: the same build serves both, and the requirement chooses.

Decision on the owner's open question 2: exact word transcripts are **not** mandatory. The heard transcript records completed chunks/items plus a visibly uncertain partial. No transport labels its text "exact" unless a word-aligned basis is supplied and qualified. Sample-offset evidence alone does not meet that bar.

## 2. Ownership

- **Library (`@operatorworks/switchboard`)** owns:
  - contracts, normalizers, the clause scheduler, the playback ledger logic, provider protocol adapters, the voice AG-UI projector, browser audio utilities and fakes.
  - It owns no HTTP routes, credential storage, database or auth. This matches the existing "host owns auth, persistence, replay, redaction, native execution authorization and cancellation policy" boundary.
- **Host (OpenPane `packages/host`; Crew service later)** implements ports:
  - `VoiceJournal` (durable, ordered, cursor-readable)
  - `VoiceLease` (single renderer owner with an incrementing generation)
  - `VoiceAdmission` (existing private-overlay auth plus conversation scope)
  - `ProviderCredentials` (never serialized into resume handles or logs)
  - `SocketFactory`/`HttpClient` (provider WS/HTTP; keeps the root free of runtime deps)
  - `Clock`
- **Browser** owns only:
  - capture, rendering, local immediate mute, and posting observations.
  - In WebRTC mode it holds no provider credential and opens no provider data channel (assumption A3). It cannot issue provider control events.
- **Provider** owns:
  - its own VAD, generation and buffer truncation in WebRTC mode.
  - Its reports are recorded as `provider-buffer` evidence and never upgraded.

## 3. Decisions replacing the research owner questions

| # | Decision / assumption |
|---|---|
| 1 | The first surface is OpenPane web talking to a host-run agent: Pi-host for the cascade, Realtime with `run_agent` delegating to Codex-host or Pi-host. Crew consumes the AG-UI voice projection and text-increment changes first; a Crew audio endpoint comes later. Initial latency targets are hypotheses, measured only in authorized qualification: cascade final-turn→first audio p95 ≤ 2.5 s; Realtime speech-end→first audio p95 ≤ 1.2 s. The Landr baseline (6.3 s) is the regression ceiling. |
| 2 | No exact words required. Text bases are `chunk-complete`, `turn-level-unconfirmed` and `word-aligned` (the last only when supplied and qualified). Products needing sample evidence select relay. |
| 3 | Spoken barge-in cancels speech and any replaceable generation, never a task. "Cancel task" is a separate control with its own receipt. Effectful tools continue to a receipt through interrupt or disconnect. |
| 4 | Strict heard-only model context is not required for text agents. The next turn carries an explicit "played/not played" context note. Realtime gets provider-truncated context natively. |
| 5 | English first. Device matrix: laptop speakers, wired headphones, Bluetooth, mobile speakerphone, output-device change. Half-duplex with an Interrupt button is acceptable. **Defaults:** cascade = `half-duplex-button`, because Landr observed echo cutting replies even with browser AEC. Realtime-webrtc = `full-duplex`, conditional on qualification passing for that device class; otherwise the surface configures half-duplex. |
| 6 | GPT-Live is evaluated after the Realtime transport ships (unit 15). Promotion criteria: equal or better turn latency, correct client-delegation semantics against the tool journal, and cost per minute at or below Realtime under the same script. |
| 7 | Code and long structured output stay visible. Speech reads selected prose verbatim and replaces code blocks or tables with a fixed spoken placeholder ("the code is on screen"). There is no extra summarization model call. The UI labels "partially spoken". |
| 8 | Limits: idle 10 min, max connection 75 min, reconnect grace 30 s, Realtime proactive rotation before documented lifetime. Raw audio is not retained; the journal stores transcripts, evidence and receipts. Budgets are host-configured. An uncertain final ACK uses the last durable offset plus an uncertainty interval. |
| 9 | Telephony/SIP is deferred. Authoritative renderers: host AudioWorklet for cascade and relay; provider buffer for WebRTC. |
| 10 | Consumers known: OpenPane and Crew. An inventory gate runs before release (§8); no shims. |

## 4. Types, interfaces and module boundaries

New package entries; the root keeps zero mandatory runtime deps:

- `./voice` → `src/voice/`: contracts, ids, evidence, ledger, scheduler, turn coordinator, tool bridge, projector, ports
- `./voice/deepgram` → `src/voice/deepgram/`
- `./voice/openai-realtime` → `src/voice/openai-realtime/`: `control/` (shared), `webrtc-broker/`, `relay/`
- `./voice/browser` → `src/voice/browser/`: no `node:` imports, no SDKs
- `./voice/openai-live` → later
- `./testkit/voice` → fakes, synthetic PCM, fake clock, scripted provider servers

Core sketch (proposed, not existing):

```ts
type VoiceTransportKind = 'cascade-ws' | 'realtime-webrtc' | 'realtime-relay';
type EvidenceQuality = 'sample-offset' | 'provider-buffer' | 'estimated' | 'unavailable';
type TextBasis = 'word-aligned' | 'chunk-complete' | 'turn-level-unconfirmed';

interface VoiceConfig {
  readonly transport: VoiceTransportKind;
  readonly provider: { kind: 'deepgram'; stt: 'flux' | 'nova-3'; ttsVoice: string }
                   | { kind: 'openai-realtime'; model: string; voice: string };
  readonly agent?: AgentDriverRef;                 // cascade target, or run_agent allowlist
  readonly turnPolicy: { endOfTurn: 'provider-confirmed'; finalizeTimeoutMs: number };
  readonly bargeIn: 'full-duplex' | 'half-duplex-button';
  readonly requiredPlaybackEvidence: EvidenceQuality; // open() rejects if transport can't meet it
  readonly budgets: VoiceBudgets;                  // queue bytes+ms, session/idle, flush
  readonly scope: HostScope;
}

type PlaybackEvidence =
  | { quality: 'sample-offset'; generation: number; item?: ItemRef; renderedSamples: number;
      sampleRate: number; status: 'playing' | 'drained' | 'stopped' }
  | { quality: 'provider-buffer'; item: ItemRef; event: 'started' | 'stopped' | 'cleared' | 'truncated';
      providerAudioEndMs?: number }
  | { quality: 'estimated'; item?: ItemRef; generation: number; estimatedMs: number;
      uncertaintyMs: number; basis: 'remote-track-tap' | 'local-mute-clock' }
  | { quality: 'unavailable'; reason: string };

interface HeardSegment {
  readonly itemId: string; readonly status: 'complete' | 'interrupted' | 'unknown';
  readonly evidence: readonly PlaybackEvidence[]; // all retained; ranking selects the display claim
  readonly textBasis: TextBasis; readonly heardText?: string; readonly generatedText: string;
}

interface VoiceCapabilities {
  readonly playbackEvidence: { documented: readonly EvidenceQuality[]; qualified: readonly EvidenceQuality[] };
  readonly textBasis: readonly TextBasis[];
  readonly turnControl: { automatic: boolean; manualCommit: boolean };
  readonly reattach: { control: boolean; media: 'ice-only' | 'host-fenced' | 'none' };
  readonly historyRestore: 'items' | 'seed' | 'none';
}

interface VoiceSession {
  readonly ids: { voiceSessionId: string; providerEpoch: number; mediaEpoch: number };
  readonly capabilities: VoiceCapabilities;
  readonly observations: EventObserver<VoiceObservation>;   // reuses src/core/events.ts
  readonly command: (c: VoiceCommand) => Promise<CommandReceipt>; // accepted|rejected|unknown + opId
  readonly close: (reason: CloseReason) => Promise<void>;
}
```

Display rule, enforced in one function (`claimFor(segment)`) and unit-tested: a `provider-buffer` or `estimated` claim can never produce `textBasis: 'word-aligned'`, and no UI string says "exact". `sample-offset` plus `chunk-complete` yields "heard through chunk N; partial chunk uncertain".

Text increment: add `readonly textIncrement: 'delta' | 'snapshot' | 'final-only'` to `HostAdapterCapabilities` (`src/core/host-adapter.ts:189-200`, a breaking change that is accepted). Text adapters declare the same in their driver descriptor. `src/voice/text-increment.ts` converts extending snapshots (e.g. Cursor, `adapters/cursor/src/index.ts:529-546`) into suffix deltas. A non-extending snapshot triggers a revision: the active TTS generation is stopped and reconciled.

## 5. Realtime WebRTC flow (default)

1. **Admission.** The browser opens the host control channel (JSON WS, existing private-overlay auth). The host acquires the `VoiceLease` (generation g) and journals `session-opened`.
2. **Offer.** The browser gets the mic (`echoCancellation`, `noiseSuppression`, `autoGainControl`; records actual settings), creates an `RTCPeerConnection` with the mic track and one recv audio transceiver, and opens **no data channel**. It sends `media.offer{mediaEpoch, sdp}` to the host.
3. **Brokered call.** The host journals `provider-epoch-intent`. It POSTs the SDP to the Realtime calls endpoint with its own key and the full session config: model, voice, tools (`run_agent` with host allowlist), VAD (`interrupt_response` per `bargeIn`), noise reduction and input transcription. It extracts `call_id` and journals it. It attaches the sideband WS to `call_id`, waits for `session.created`/`session.updated`, and only then returns the SDP answer. No server event is emitted unobserved (assumption A2).
4. **Steady state.** All server events arrive on the sideband and go through `control/normalize.ts` → `VoiceJournal.append` → projector → host event stream to the browser. The browser plays the remote track through an `<audio>` element, keeping the browser's WebRTC AEC reference path. A `MediaStreamAudioSourceNode` tap into an analysis-only worklet produces `estimated` timing, labelled `remote-track-tap` (assumption A4: the tap does not disturb AEC; this must be qualified).
5. **Tools.** `response.function_call_arguments.done` is handled in order: validate the completed arguments and allowlist, journal `requested → intent-recorded`, then drive the agent through `HostAdapter.run` with `recordIntent`, then `dispatched → accepted|unknown → result-recorded`. Then `conversation.item.create(function_call_output)` and `response.create` are sent via the sideband, and `delivered|unknown` is recorded. Provider `call_id` maps to a host operation id. A replayed or duplicate call returns the stored result. An uncertain dispatch is reconciled through `src/core/dispatch.ts` lookup, never rerun.
6. **Spoken barge-in (full-duplex).** The provider VAD fires `input_audio_buffer.speech_started`, and the provider cancels and truncates its buffer. The host records `provider-buffer` evidence from `output_audio_buffer.cleared`, the truncation fact, and `response.done{status: cancelled}`. The heard segment becomes `interrupted` with `turn-level-unconfirmed` and the provider's audio end if reported.
7. **Interrupt button.**
   - The browser sets the `<audio>` element `muted` immediately and records `local-mute-clock`.
   - It sends `voice.interrupt{opId}` to the host.
   - The host sends `response.cancel` then `output_audio_buffer.clear` via the sideband. Serialization is owned by `control/` so there is never a duplicate truncate.
   - The browser unmutes only when the host publishes `output_audio_buffer.started` for a new response id. Jitter-buffered tail audio of the old response can still be rendered on unmute; the projector records that risk as a known limitation of this transport.
   - Because the local mute precedes the provider's clear, the provider's truncation over-states what was heard. The segment keeps both facts, and display uses the earlier `estimated` bound with its uncertainty.
8. **Half-duplex (when configured).** The session sets `interrupt_response: false`. The host signals the browser to set the mic track `enabled=false` between `output_audio_buffer.started` and `stopped`. Interrupt re-enables it immediately. The UI shows "mic paused while speaking".

The relay variant uses the same `control/` module over the Realtime WS, with audio frames proxied through the host.

- The host renderer's ACKs (`sample-offset`, per generation, about every 80 ms plus a final `stopped`/`drained`) feed the ledger.
- On interrupt, the host fences the generation, sends `response.cancel`, and issues exactly one `conversation.item.truncate{item_id, content_index, audio_end_ms}` computed from the durable sample high-water mark.
- Late frames for a fenced generation are dropped by the codec.

## 6. Cascade WS (kept as researched)

Browser PCM16 at 16 kHz in 20 ms frames, explicitly resampled from the device rate. The binary header carries epoch, stream, sequence, sample count/rate and generation. The host aggregates to 80 ms writes for Flux. Output is 24 kHz PCM16 to the render worklet, which ACKs rendered samples.

Turns:

- Flux confirmed end-of-turn starts the agent segment exactly once (deduplicated into one journaled input turn).
- Nova accumulates finals with a finalize watchdog.
- Manual end sends Finalize; on timeout it submits confirmed words, labelled.

TTS path: `text-increment` → spoken-text parser (holds Markdown, code, tool JSON and redacted spans; maps spoken text to source ranges) → clause scheduler → Aura `Text` writes.

- A clause is committed at a stable boundary plus 150–250 ms.
- Flush is rate-budgeted: a rolling 20/60 s window, at least 5 s apart, with capacity reserved for the turn end.
- Per-payload limits are enforced.

Interrupt:

- Fence the generation, discard unsent clauses, send `Clear`, and await `Cleared` within a bound.
- On timeout, replace the TTS socket. Never send `Flush` on interrupt.
- The agent gets a best-effort `interrupt({timeoutMs})`. `HostInterruptResult` is recorded verbatim and "unconfirmed-within-bound" stays unconfirmed.

Every queue (capture backlog 250–500 ms; output target 200–500 ms, 2 s hard) is bounded by bytes **and** duration in `src/voice/media-queue.ts`. Overflow emits `voice.gap` and never drops silently. `src/core/events.ts` stays count-bounded for observations; audio never travels through it.

## 7. Exact change points

| File | Change |
|---|---|
| `src/core/host-adapter.ts:189-200` | Add `textIncrement` to `HostAdapterCapabilities`; all HostAdapters declare it. |
| `adapters/pi-host/src/runtime.ts:154-174, 226-258, 278-285` | Stream transport: push text deltas into `AssistantMessageEventStream` as they arrive. Keep tool-call validation (`validateToolArguments`, duplicate, limit, mixed checks) at stream end, before any call is emitted. `collectEvents` becomes an incremental accumulator. |
| `adapters/pi-host/src/runtime.ts:296-299` | Route transport stays batch and declares `textIncrement: 'final-only'`. A streaming route protocol is out of scope and recorded as a limitation. |
| `src/adapters/codex`, `src/adapters/opencode` | Declare `textIncrement` from observed behaviour (OpenCode is final-only until shown otherwise). |
| `adapters/cursor/src/index.ts:529-546` | No behaviour change. The descriptor declares `snapshot`; voice normalizes it. |
| `src/agui/advanced.ts:27-36` | Unchanged. The voice projector emits `custom` facts (`operatorworks.voice`, schema `1`) and `messages-snapshot` through the existing encoder (`src/agui/messages.ts`). |
| `src/core/run-observation.ts`, `src/baseline/index.ts` | **Unchanged.** Baselines remain per agent segment; the voice projector is a separate source key on the orchestration stream. |
| `src/voice/**`, `src/testkit/voice/**` | New, as in §4. |
| `package.json` | New `exports` entries; no new dependencies. `verify:package` and `verify:agui` add probes and fixtures. |
| `tests/voice/**`, `tests/qualification/` | New deterministic suites; installed-artifact import probes, including "`./voice/browser` resolves without any `node:` specifier". |
| `.agents/plans/live-voice/` | Plan artifacts only (unit 0). |

## 8. Ordered units

0. **Plan commit.**
   - Write `.agents/plans/live-voice/{README.md, decisions.md, transports.md, resume.md, acceptance.md, consumers.md}`.
   - Do not add `.agents/research/*`; confirm both SHA-256s are unchanged afterward.
   - Commit with the owner-authorized author identity and push `feat/live-voice`.
   - Resolve tracker IDs at execution through repository tracker discovery; do not invent them.
1. **Contracts:** ids, `VoiceConfig`, capabilities, `PlaybackEvidence`, `HeardSegment`, `claimFor`, commands/receipts, `open()` evidence negotiation.
2. **Media primitives:** byte- and duration-bounded queues, binary frame codec with generation fencing, resampler, synthetic PCM generator, fake clock.
3. **Host ports and ledger:**
   - `VoiceJournal`, `VoiceLease`, `VoiceAdmission` interfaces, plus an in-memory reference journal in testkit.
   - Playback ledger: monotonic, bounded by issued samples, deduplicated, persisted high-water mark, evidence ranking.
4. **Text increment:** core capability change, Pi-host incremental streaming, adapter declarations, snapshot→delta normalizer with revision detection.
5. **Speech scheduling:** spoken-text parser, clause scheduler and flush budget, all on the fake clock.
6. **Deepgram cascade:** Flux/Nova STT, Aura over injected `SocketFactory`, turn coordinator, Clear/Cleared interruption, TTS socket replacement.
7. **Browser entry:** capture and render worklets (sample ACKs), WebRTC media client (no data channel), remote-track tap, host control client with jittered backoff and cursor resume.
8. **Realtime control core:** event normalizer, truncation serializer, `run_agent` tool bridge with the journal state machine, history-restore builder.
9. **Realtime WebRTC broker:** SDP brokering, `call_id` journal, sideband attach-before-answer, hangup, provider-buffer evidence, interrupt sequence, half-duplex mic gating.
10. **Realtime relay:** audio proxying, sample-offset ACK → truncate, relay-drop policy.
11. **Reconnect and resume orchestration** across the three transports (§9).
12. **AG-UI voice projector** and `verify:agui` fixtures.
13. **Packaging:** exports, `verify:package` probes, README voice section.
14. **Live qualification scripts.**
    - Separate npm scripts, excluded from `npm test`, that refuse to run without an explicit authorization env and credentials.
    - They cover the Aura first-audio-before-agent-completion gate, the AEC device matrix, sideband reattach, and the WebRTC tap/AEC interaction.
    - They are **not run** in this work.
15. **GPT-Live evaluation:** a design note plus adapter spike against `./voice/openai-live`. It declares no manual-turn control unless qualified and uses the client-delegation mapping onto the same tool journal. Not started until unit 14 data exists.
16. **Consumer handoffs** (documents only; no edits or requests filed in consumer repositories):
    - **operatorworks/openpane** (base 739814a), in stack order:
      - (a) Re-pin `vendor/switchboard.json`, the `switchboard-pi.json` alias and `switchboard-claude.json` to the same new artifact. The core capability change breaks all three together.
      - (b) `packages/host`: control WS route, SDP broker endpoint, durable `VoiceJournal`/`VoiceLease`, credential port. No pairing or attestation (private overlay policy).
      - (c) Web UI: live mode with Mute/Interrupt/Repeat/Finish, separate listening/speaking/working indicators, generated-vs-heard captions, evidence badges, half-duplex label.
      - Response gate: OpenPane owner approval of (a) before (b).
    - **operatorworks/crew** (base 9d6aea1), in stack order:
      - (a) Re-vendor via `scripts/vendor-switchboard-observability.mjs` from a clean checkout on Node 24.22.3.
      - (b) `src/service/codex.ts` and `src/service/pi-launch.ts` adopt `textIncrement` and stream deltas.
      - (c) Consume `operatorworks.voice` custom events and messages snapshots; meet the `docs/frontend-tools.md` obligations.
      - (d) Headless audio endpoint later.
      - Response gate: Crew owner approval after OpenPane (a).
    - **Inventory gate:** org-wide search for the package name, the `switchboard-pi` alias, tarball pins and vendored copies, plus owner confirmation. Any newly found consumer gets its own stack entry before release. No shims.

## 9. Failure, resume and ACK tradeoffs

| Failure | `realtime-webrtc` | `realtime-relay` / `cascade-ws` |
|---|---|---|
| Browser↔host control channel drops, media healthy | Media keeps flowing **directly** to the provider; the host keeps the sideband and journals. The browser keeps local mute and reconnects from its cursor. After 30 s grace the host hangs up the call (`calls/{id}/hangup`), so an unowned conversation cannot continue. | Media rides the same host link, so it is also lost. Use the media-drop row. |
| Media drops | ICE `disconnected`: wait out the browser's own recovery. ICE `failed`: new provider epoch. Hang up the old call idempotently, broker a new call, restore canonical heard history as conversation items, and mark `voice.gap`. ICE restart against the provider is not relied on (gap G3). | Fence the media epoch; the host keeps the provider leg. Relay: `response.cancel` plus truncate at the last durable ACK (conservative). Cascade: as researched (STT new epoch, bounded tail replay with overlap dedup or explicit gap). |
| Host↔provider control drops | Sideband drops while media lives. Reattach to `call_id` with backoff. Hold tool results in the journal and deliver once on reattach. Server events during the gap may be lost (no documented Realtime replay; GPT-Live's 3 s window is irrelevant here). After reattach, reconcile known item ids (`conversation.item.retrieve` if supported, G2). If a tool call could have been missed, cancel the response and add a corrective context item. If reattach fails within grace: hang up, new epoch. | Host owns the provider WS. Reconnect, new epoch, history restore. |
| Host restart | The browser may still be talking to the provider with **no tool owner**. On reconnect the browser sees a new host boot id and mutes. The host recovers the journal and lease, tries sideband reattach, or else hangs up and starts a new epoch. Uncertain dispatches are never resubmitted. | Both legs died with the host. Recover the journal, new epoch, reconcile pending operations. |

The ACK tradeoff is direct.

- **What WebRTC cannot give.** It cannot give durable per-sample high-water marks. After any failure the conservative heard bound comes from the last provider-buffer fact or the local estimate, both labelled.
- **What relay gives and costs.** It gives a monotonic, durable, sample-accurate cutoff for audio. It does not give words. It costs about 48 kB/s each way through the host, an extra hop of latency, its own jitter handling, and losing the browser-native WebRTC AEC reference path. The renderer becomes a WebAudio worklet, so AEC must be qualified separately for relay.

Hence the rule: relay is selected only when a surface declares it needs `sample-offset`.

Resume handles carry ids, epochs and cursors, never provider keys. Rotation happens at a quiet boundary before documented lifetimes and never mid-utterance.

## 10. Behavioral acceptance (all deterministic, no credits)

All tests use fake sockets, scripted provider event files, synthetic PCM (sine bursts and silence) and fake clocks. Each item is a named test in `tests/voice/`.

1. `open()` with `requiredPlaybackEvidence: 'sample-offset'` and `realtime-webrtc` returns `unsupported-evidence`. With `realtime-relay` it succeeds.
2. **WebRTC script:** speech_started → cleared → response.done(cancelled). The heard segment is `interrupted`, evidence `provider-buffer`, basis `turn-level-unconfirmed`. Property test over every WebRTC script: `claimFor` never yields `sample-offset` or `word-aligned`.
3. **Interrupt button (WebRTC):**
   - Exactly one `response.cancel` and one `output_audio_buffer.clear`, and no truncate from the host.
   - The browser stays muted until `output_audio_buffer.started` with a new response id.
   - Both estimated and provider facts are retained.
4. **Relay:**
   - A renderer ACK at 12 000 samples / 24 kHz produces exactly one `truncate{audio_end_ms: 500}`.
   - Frames for a fenced generation are dropped.
   - ACK regressions or over-issue are rejected with a diagnostic.
5. **Sideband attach-before-answer:** the SDP answer is withheld until `session.created`. An attach failure hangs up the call and returns `rejected`.
6. **Sideband drop with a pending `run_agent`:**
   - After reattach, `function_call_output` is sent once.
   - A duplicate call id returns the stored result, and the agent fake records one run.
7. **Host restart** with a journal holding `intent-recorded`/`unknown`: no fresh dispatch; reconcile lookup only.
8. **ICE failed:** old call hung up, new epoch, history items built from heard (not generated) text, `voice.gap` emitted.
9. **Cascade:** with a fake agent streaming deltas over 3 s of fake time, the first Aura audio frame reaches the renderer before the agent's terminal. Fuzzed inputs never exceed the flush budget.
10. **Cascade interrupt:** `Clear` sent and no `Flush`. A `Cleared` timeout replaces the TTS socket. The agent interrupt result is recorded verbatim.
11. **Pi-host stream:** text deltas are observed before stream end. A malformed tool call at the end still fails as `arguments`. The route transport declares `final-only`.
12. **Queues:** exceeding the byte or duration bound emits `voice.gap`; no silent drops.
13. **Projector:**
    - Revisions are published as `MESSAGES_SNAPSHOT` on the orchestration stream.
    - Nothing is appended to a run after `RUN_FINISHED`.
    - A recoverable socket drop yields `voice.session` reconnecting and no `RUN_ERROR`.
14. **Installed artifact:** `./voice/browser` imports with no `node:` specifier; all new entries resolve.

Commands:

- `npm run check`, `npm run build`, `npm run lint`, `npm test`, `npm run verify:package`, `npm run verify:agui`.
- Never run native-isolated, live-baseline, codex-guarded or unit-14 scripts without explicit authorization.

## 11. Assumptions and evidence gaps (verify from provider sources at implementation)

- **A1:** The host can POST browser SDP to the Realtime calls endpoint with its own key and session config, and receive `call_id`.
- **A2:** The sideband receives the full server-event stream, including `output_audio_buffer.*` and function-call events, and can attach before media connects.
- **A3:** A Realtime WebRTC call works with no browser data channel. If not, the browser opens it but sends nothing, and the host treats any browser-originated event observed on the sideband as a policy violation that ends the session.
- **A4:** A remote-track analysis tap does not degrade browser AEC (unit-14 qualification).
- **G1:** Whether Node 24's global `WebSocket` can set provider auth headers. This is why the `SocketFactory` port is injected.
- **G2:** Sideband reattach to a live call after drop or host restart, and item retrieval for reconciliation.
- **G3:** Provider-side ICE restart support.
- Unindexed or private consumers remain unknown until the inventory gate.

## 12. Tradeoff, rejected alternative, decisive uncertainty

**Tradeoff.** WebRTC-first buys the lowest Realtime latency, browser-native AEC and no host media load. It pays with provider-reported rather than self-measured playback evidence, and with a window where media continues while the host is gone. Bounded grace and hangup contain that window. Relay buys sample-accurate cutoffs and full host ownership of both legs, at the cost of latency, host bandwidth and a separately qualified AEC path.

**Rejected alternative: relay-first for Realtime**, which is uniform with the cascade and gives `sample-offset` everywhere. It is credible because one renderer and one ACK ledger is simpler and more durable. It is rejected as the default because exact words are not mandatory, and sample offsets do not produce word-accurate transcripts anyway. Relay's main gain is therefore a sharper audio cutoff that most surfaces do not need, paid for with the latency and echo-path properties that motivate Realtime in the first place.

**Also rejected: browser-owned Realtime** with an ephemeral key and data-channel tool handling. It places tool authority and journal truth in the least durable, least trusted component.

**Uncertain fact that would flip the recommendation: G2/A2.** It must be shown that a server sideband reliably receives every server event and can reattach to a live WebRTC call after a sideband drop or host restart. If reattach is unsupported, or events can be missed without replay, then every host blip forces hanging up a working call, possibly mid-tool. In that case `realtime-relay` should become the Realtime default, and WebRTC should be kept only for surfaces that explicitly accept that loss of ownership.
