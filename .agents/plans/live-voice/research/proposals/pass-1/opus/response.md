# Live Voice: Implementation Proposal for `feat/live-voice`

## 0. Central idea

Add one host-owned **`VoiceSession` ledger** in a new optional `/voice` entry. It is a single-writer state machine that owns identities, generation fencing, the playback ACK ledger, turn deduplication, barge-in policy, and the tool/agent operation journal. Everything provider-specific sits behind narrow **ports**:

- `SttPort`, `TtsPort` and `S2sPort` for provider protocols.
- `AgentDriver` for Switchboard text runtimes and HostAdapters.
- `MediaEndpoint` for capture, render and played ACKs.
- `VoiceJournal` for host persistence.

Two **pipelines** compose ports into the neutral backend contract:

- `CascadePipeline` = Flux STT + any `AgentDriver` + clause scheduler + Aura TTS.
- `RealtimePipeline` = OpenAI Realtime `gpt-realtime-2.1` + `run_agent` bridge.

GPT-Live is a third pipeline, evaluated later against the same contract.

The library ships the codec, the ledger, the pipelines and the projections. **The host keeps** HTTP/WS routes, credentials, persistence, admission, auth and the cancellation policy. This matches the repo's existing ownership split (`src/core/host-adapter.ts:202`: "The adapter keeps no store, retries nothing and decides no approval").

**First-release media transport is a host WebSocket relay for both backends.** It uses a browser AudioWorklet renderer that emits sample-offset played ACKs. Direct WebRTC is deferred (see §9).

All verification is deterministic. It uses fake provider sockets, synthetic PCM, fake clocks, and gated fake agent streams. No live credits are spent and no recognizer or model runs locally.

## 1. Owner questions converted to decisions

Items marked **A** are assumptions the owner can overturn. Items marked **D** are decisions this plan commits to.

1. **D. First surface: OpenPane web → OpenPane `packages/host` → Codex HostAdapter** (`src/adapters/codex`). It already emits `text-delta`. Pi-host follows once its stream barrier is removed (Unit 1). Crew comes second, as a headless endpoint over the same control/AG-UI vocabulary.
   - **A.** Latency target for later authorized qualification: p95 from confirmed end-of-turn to first played sample ≤ 2.5 s with Codex. Landr measured 6.3 s with full-response buffering.
   - Synthetic tests prove only ordering (audio before agent completion), not latency.
2. **D. Heard transcript is conservative.** It contains fully played chunks, plus the partially played chunk marked `uncertain` with an interval. Exact word alignment is out of scope, and so is prorating characters by milliseconds.
3. **D. Spoken barge-in stops speech and cancels replaceable generation.**
   - In cascade mode it calls `AgentDriver.interrupt` only when the segment has no dispatched effectful tool.
   - "Cancel task" is a separate explicit control.
   - Effectful tools always continue to a receipt, including on disconnect.
4. **D. Strict heard-only model context is not required.** Native history keeps the generated text. The next turn gets an explicit host-built context note: "user heard up to …; unspoken remainder …". There is no history-rebuild seam in this plan.
5. **Languages and devices.**
   - **A.** English only for first delivery.
   - **D.** An explicit half-duplex fallback (`button-only`) is acceptable and visibly labelled.
   - **A.** Device qualification matrix: laptop speakers, wired headphones, Bluetooth headset, and an output device changed mid-session. Mobile is later.
6. **D. GPT-Live is a later evaluation unit (Unit 14), not in first delivery.**
   - Adoption threshold: the Realtime contract must support it with no change to the ledger types except capability values.
   - It must also beat Realtime on measured p95 turn latency at ≤ 1.2× list cost per session-minute.
   - **A.** These thresholds are proposed; the owner may replace them.
7. **D. Full agent text stays visible; speech reads selected user-facing prose verbatim.**
   - Fenced code, tables, raw URLs, tool JSON, reasoning and redacted spans are replaced with one short spoken placeholder per span ("I've put the code on screen").
   - The library provides a default `SpokenTextPolicy`, and the host may supply its own.
8. **A. Limits:**

   | Limit | Value |
   |---|---|
   | Idle close | 10 min |
   | Connection max | 75 min (Landr) |
   | Utterance max | 180 s (Landr) |
   | Reconnect grace | 60 s |
   | Retry backoff | 250 ms → 5 s, max 8 attempts, then "Resume" |

   - The library retains no raw audio. Transcript retention is the host's policy.
   - An uncertain final ACK falls back to the last durable offset plus an `uncertain` marker.
9. **D. Telephony/SIP comes later.** The authoritative ACK source is the OpenPane browser AudioWorklet sink in v1, and Crew's host-provided sink, labelled with its real evidence quality.
10. **D. Consumers are OpenPane and Crew** (see §8). A no-additional-consumer finding is an evidence gap, so it is re-searched at execution (Unit 13).

Other decisions:

- **Turn detection:** Flux confirmed end-of-turn only. Nova-3 is a later unit.
- **Reconnect** is automatic for transient failures.
- **No flags, no compatibility shims, no IaC.**

## 2. Ownership

| Concern | Owner |
|---|---|
| Voice ledger, fencing, ACK ledger, scheduler, barge-in, bridge journal state machine, projections, wire codec, provider protocol clients | switchboard `/voice*` |
| WS/HTTP routes, admission, private-overlay auth binding, credential retrieval, `VoiceJournal` persistence, renderer lease, retention, task-cancel authorization | Host (OpenPane `packages/host`, Crew service) |
| Native engine execution, history, approvals | Existing adapters and HostAdapter contract, unchanged semantics |
| Mic/AEC/render/played ACK | Browser `/voice/browser` utilities, wired by the consumer UI |

Credentials enter only through a host `CredentialSource` callback that returns a short-lived value. They are never journaled, projected, put in resume handles, or logged. Tests use inert placeholders.

## 3. Module boundaries and package entries

```
src/voice/
  contracts.ts      VoiceSession, ids, capabilities, commands, receipts, VoiceFact
  ledger.ts         single-writer reducer; generation fence; turn dedupe
  playback.ts       ACK ledger (monotonic, bounded by issued samples), heard-transcript builder
  media-queue.ts    byte+duration bounded queues (NOT core EventStream)
  spoken/parser.ts  incremental markdown-aware spoken-text extraction with source ranges
  spoken/scheduler.ts clause commit + FlushBudget
  barge.ts          interruption policies + echo guard
  agent-driver.ts   AgentDriver + hostAdapterDriver + snapshot→delta normalizer
  bridge.ts         run_agent operation journal (requested→…→delivered)
  resume.ts         epoch/lease/reconcile-before-ready
  projection.ts     voice AG-UI projector (custom/state/messages-snapshot)
  socket.ts         ProviderSocket interface + default global-WebSocket factory
  wire/             browser-safe binary frame codec, no node:* imports
  browser/          AudioWorklet capture/render source, resampler, ACK emitter
  deepgram/         flux-stt.ts, aura-tts.ts, cascade.ts
  openai-realtime/  realtime.ts, pipeline.ts
  testkit/          fake clock, synthetic PCM, scripted fake provider sockets, gated fake AgentDriver
```

There are six package entries, each a separately compiled entry following existing adapter isolation:

| Entry | Contents |
|---|---|
| `/voice` | contracts, ledger, scheduler, driver, bridge, projection |
| `/voice/deepgram` | Flux STT, Aura TTS, cascade pipeline |
| `/voice/openai-realtime` | Realtime port and pipeline |
| `/voice/browser` | wire codec, worklet, resampler; must import no `node:*` and nothing from `src/core/events.ts`, which imports `node:events` |
| `/voice/wire` | wire codec only, shared by host and browser |
| `/voice/testkit` | fakes for deterministic tests |

Provider transports use Node 24's global `WebSocket` with no new mandatory dependencies.

**Evidence gap:** whether the global WebSocket in Node 24.22.3 accepts an `Authorization` header option for OpenAI, and which auth form Deepgram supports (subprotocol token or header [D16][D17]). This is checked against source at implementation. If unsupported, add `ws` as an **exact optional peer** under the provider entry only.

## 4. Proposed types (abridged)

```ts
// ids
type VoiceSessionId = string & { __v: 'vs' };
interface Epoch { readonly kind: 'media'|'stt'|'tts'|'s2s'; readonly n: number }
interface GenerationRef { readonly generation: number; readonly providerItem?: { itemId: string; contentIndex: number } }

interface VoiceSessionConfig {
  readonly voiceSessionId: VoiceSessionId;
  readonly scope: { principal: string; conversation: string };            // host-supplied, opaque
  readonly mode: { kind: 'cascade'; stt: SttPortFactory; tts: TtsPortFactory; agent: AgentDriver }
               | { kind: 'speech-to-speech'; s2s: S2sPortFactory; bridge: AgentBridgeConfig };
  readonly interruption: InterruptionPolicy;
  readonly spoken: SpokenTextPolicy;
  readonly budgets: VoiceBudgets;   // queue bytes/ms, flush budget, limits from §1.8
  readonly journal: VoiceJournal;
  readonly clock: Clock;            // injectable; fake in tests
}

type InterruptionPolicy =
  | { kind: 'provider-vad' }                                   // Realtime default
  | { kind: 'transcript-confirmed'; minWords: number; echoWindowMs: number } // cascade default
  | { kind: 'button-only'; muteTailMs: number };              // explicit half-duplex

type PlaybackEvidence = 'sample-offset' | 'provider-buffer' | 'estimated' | 'unavailable';

interface PlayedAck {
  readonly mediaEpoch: number; readonly generation: number; readonly providerItem?: GenerationRef['providerItem'];
  readonly playedSamples: number; readonly sampleRate: 24000; readonly status: 'playing'|'drained'|'stopped';
}

type VoiceCommand = { readonly operationId: string } & (
  | { kind: 'mute'; muted: boolean } | { kind: 'end-turn' } | { kind: 'interrupt-speech' }
  | { kind: 'cancel-task'; taskOperationId: string } | { kind: 'ack'; ack: PlayedAck }
  | { kind: 'repeat'; generation: number } | { kind: 'close' });
type Receipt = { operationId: string; kind: 'accepted'|'rejected'|'unknown'; reason?: string };

interface VoiceSession {
  readonly id: VoiceSessionId;
  readonly capabilities: VoiceCapabilities;     // documented vs qualified, per field
  attach(endpoint: MediaEndpoint, lease: LeaseToken): Promise<Outcome<AttachResult, VoiceError>>; // supersedes older lease
  command(c: VoiceCommand): Promise<Receipt>;
  readonly facts: EventObserver<VoiceFact>;     // bounded, for projection
  close(): Promise<void>;
}

interface MediaEndpoint {                        // host adapts its WS to this
  readonly capture: AsyncIterable<CaptureFrame>; // wire-decoded, seq-numbered PCM16 16 kHz
  render(frame: RenderFrame): Backpressure;      // generation-tagged PCM16 24 kHz
  stopGeneration(g: number): void;
  readonly acks: AsyncIterable<PlayedAck>;
  readonly evidence: PlaybackEvidence;
}

interface AgentDriver {
  readonly capabilities: { textDelivery: 'delta'|'snapshot'|'final-only'; hostTools: boolean };
  run(i: { operationId: string; prompt: string; context?: string; signal: AbortSignal;
           recordIntent: FreshDispatchOptions<unknown>['recordIntent'];
           onText(d: { messageId: string; delta: string; revision?: 'reset' }): void;
           onObservation?: RunObservationListener }): Promise<HostSegmentResult>;
  continue(i: HostContinueInput): Promise<HostSegmentResult>;
  interrupt(o: { timeoutMs: number }): Promise<HostInterruptResult>;
}

interface TtsConnection {   // Aura
  text(chunk: string): void; flush(): Outcome<void, 'budget'>; clear(): Promise<'cleared'|'timeout'>;
  readonly audio: AsyncIterable<Uint8Array>; close(): void;
}
interface S2sConnection {   // Realtime
  appendInput(pcm: Uint8Array): void; cancelResponse(): void;
  truncate(itemId: string, contentIndex: number, audioEndMs: number): void;
  functionOutput(callId: string, output: string): void; createResponse(): void;
  readonly events: AsyncIterable<S2sEvent>; close(): void;
}

interface VoiceJournal {    // host persistence; append-before-act
  append(r: VoiceJournalRecord): Promise<void>;
  load(id: VoiceSessionId): Promise<readonly VoiceJournalRecord[]>;
}
```

`VoiceFact` variants:

- `session`, `media`, `task`
- `transcript.partial`, `turn.accepted`, `assistant.text`
- `playback`, `interrupted`, `transcript.revised`
- `operation`, `gap`, `resumed`, `usage`

Listening, speaking and working are independent booleans, not a phase enum.

**Wire frame:** a fixed 24-byte little-endian header, followed by PCM16 mono.

| Field | Size |
|---|---|
| magic/version | u16 |
| stream kind | u8 |
| flags | u8 |
| media epoch | u32 |
| generation | u32 |
| sequence | u32 |
| sample rate | u32 |
| sample count | u32 |

JSON control travels as text messages on the same socket.

## 5. Exact change points in existing code

1. **`src/core/host-adapter.ts:189-200`.** Add `readonly textDelivery: 'delta' | 'snapshot' | 'final-only'` to `HostAdapterCapabilities`. This is a breaking change, so no default. Codex, OpenCode and pi-host adapters set it truthfully.
2. **`adapters/pi-host/src/runtime.ts:226-258, 278-285`.** Remove the collection barrier in stream mode.
   - `eventsFromStream` becomes an incremental consumer that pushes `text_delta` into `AssistantMessageEventStream` as each `text` event arrives.
   - Tool calls and usage are still buffered and validated by `collectEvents` rules (154-174) at stream end, then emitted.
   - Validation failures after text has streamed emit `failure` with the text already observed, never an invented completion.
   - Route mode (`eventsFromRoute`, 296-299) returns a complete `events` array by contract, so it declares `textDelivery: 'final-only'`.
3. **`adapters/cursor/src/index.ts:529-548`.** No change. It emits accumulated snapshots, and `agent-driver.ts`'s normalizer derives suffix deltas. A non-extending snapshot triggers `revision: 'reset'`, which makes the scheduler stop and reconcile the generation.
4. **`src/agui/`.** No change to `run-observation.ts`'s union.
   - `src/voice/projection.ts` builds on `AdvancedFact` `custom`/`state-snapshot`/`state-delta` (`src/agui/advanced.ts:27-36`) and `MessagesFact` (`src/agui/messages.ts:19`).
   - Agent segments keep `createRunBaseline` (`src/baseline/index.ts:15`) with `parentRunId` = the voice orchestration run.
5. **`package.json`:** add the six export entries.
6. **Verification scripts:** extend `verify:package` with import probes (browser entry has zero `node:` specifiers, provider entries load no native SDK) and `verify:agui` with voice fixtures.
   - **Evidence gap:** build config and verifier script file names were not in the excerpts. Locate them at execution; do not guess paths in commits.
7. **`src/core/events.ts`:** unchanged. Audio never flows through the count-bounded `EventStream`, and voice facts use it only for low-rate control facts.

## 6. Flows

**Cascade turn:**

1. Capture frames (20 ms) go to the ledger, which keeps a 500 ms ring and aggregates them into 80 ms Flux writes.
2. Flux `EndOfTurn` [D18] is deduplicated by input-turn key. Then `journal.append(turn-accepted)` runs, and then `AgentDriver.run` is called with the journal-backed `recordIntent`.
3. Each `onText` delta goes to the parser, which yields spoken spans with source ranges. The scheduler commits a clause at a sentence/clause boundary after 200 ms of stable text (**A**: tunable).
4. `tts.text(clause)` is sent. The first clause of a generation may use one budgeted `flush()`; otherwise Flush happens only at completion [D7].
5. Aura audio is tagged with the current generation and passed through `media-queue` (target ≤ 500 ms, hard cap 2 s) to `render`. ACKs update the high-water mark.
6. Progress markers are tracked separately: generated, eligible, submitted, audio-received, scheduled, played.

**Realtime:**

1. Capture is relayed to `appendInput`. Provider VAD drives turns.
2. Output audio deltas carry `item_id`/`content_index` as `GenerationRef`.
3. On `function_call` for `run_agent({agentId, request, taskId?})`, the bridge validates the allowlist and schema, journals intent, and drives the `AgentDriver`. It returns bounded output via `functionOutput` + `createResponse` [O17][O19].

**Interruption** follows research steps 1–6:

1. Renderer `stopGeneration` returns a final `stopped` ACK, and the ledger fences generation g atomically.
2. The scheduler drops unsent clauses.
3. Cascade: `tts.clear()`. A timeout starts a new TTS epoch. **Never Flush on interrupt** [D13].
4. Realtime: `cancelResponse` if not already cancelled, then exactly one `truncate(item, idx, floor(playedSamples*1000/24000))` [O14][O15]. The pipeline serializes this.
5. Capture continues. The next input is queued, with a bound of 1 pending turn.

**Echo guard (`transcript-confirmed`)** applies while generation g is playing. An interim transcript interrupts only when it has ≥2 words (**A**) and its normalized token overlap with the last `echoWindowMs` (3 s) of submitted spoken text is below 60%. Flux `StartOfTurn` alone does not interrupt. This is a deliberate trade: it costs about one word of latency in exchange for not cutting replies, which was Landr's failure mode.

`button-only` gates capture during playback plus a 400 ms tail (Landr 437d6d1) and is visibly labelled. The Interrupt button works under every policy.

## 7. Failure, recovery, migration

**Recovery.** This implements the research table, with these concrete rules:

- **Reconcile-before-ready.** After any reattach, the ledger must reconcile four things before it declares `ready`:
  - the event cursor
  - the media epoch
  - the ACK ledger, from durable records
  - pending command receipts

  Old audio is never replayed.
- **STT drop.** A new STT epoch replays at most the uncommitted ring tail, deduplicated by capture sample offset. If overlap cannot be deduplicated, the session emits a `voice.gap` and asks the user to repeat.
- **TTS drop.** Agent text is kept. Uncertain queued speech is discarded. Remaining text is spoken only if the user chooses `repeat`, and the agent is never rerun.
- **Host restart.** The journal is rebuilt from records. An intent-only bridge record blocks fresh admission, and `outcome-unknown` records go to lookup-only reconciliation via `ReconcileNative`, mirroring `tests/qualification/README.md:40-44`.
- **Uncertain dispatch** is never resubmitted.
- **Provider session expiry.** The session starts a new S2S epoch and restores heard history plus a task summary through conversation items.
- **Proactive rotation** happens at a quiet boundary before documented lifetimes. Those lifetimes are verified against provider source at implementation.
- **Lease.** One renderer lease per session, with an incrementing generation. A newer `attach` supersedes the older one, which stops rendering immediately. This adds no pairing or attestation [C1].

**Migration.** There are no users, flags or shims. The `textDelivery` capability is a breaking type change consumed by the stacked consumer PRs below. There is no data migration and no IaC.

## 8. Consumers and handoff stacks (proposed only; nothing filed or authorized)

These are local handoff docs only. Each names the repository owner and its response gate, meaning the consumer owner's written acceptance of the handoff. No issue IDs are invented; tracker discovery happens at execution.

**operatorworks/openpane** (observed at `739814af`):

1. Bump `vendor/switchboard.json`, `switchboard-pi.json` (alias) and `switchboard-claude.json` pins to the release containing Units 1–12. Adopt `textDelivery`.
2. `packages/host`:
   - voice WS route bound to the existing private-overlay authorization (no pairing/attestation [C1])
   - `VoiceJournal` storage
   - `CredentialSource`
   - renderer lease
   - 1 voice connection per host
3. Web UI:
   - `/voice/browser` worklet
   - Mute / Interrupt / Repeat / Finish / Cancel task controls
   - captions labelled generated vs heard
   - `operatorworks.voice` custom event rendering

**operatorworks/crew** (observed at `9d6aea13`):

1. Re-vendor through `scripts/vendor-switchboard-observability.mjs`, which requires a clean checkout and Node 24.22.3 [C5]. Adapt `src/service/codex.ts` and `src/service/pi-launch.ts` text seams to `textDelivery` [C6][C7].
2. Headless `MediaEndpoint` with labelled evidence (`provider-buffer`/`estimated`), plus consumption of voice AG-UI facts.
3. Reconcile `docs/frontend-tools.md` obligations so frontend tool calls stay distinct from voice provider calls [C8].

**Other consumers.** None were found. Unit 13 re-runs `org:operatorworks` code search for `@operatorworks/switchboard`, `switchboard.json`, and alias/tarball names, and records the results. If an unindexed or private consumer appears, it gets its own stack, with no shim.

## 9. Ordered units

All units are written as files under `.agents/plans/live-voice/`. Each unit runs `npm run check && npm run lint && npm test`, and Units 10 and 12 also run `verify:agui` / `verify:package`.

0. **Plan commit (now).**
   - Write `.agents/plans/live-voice/{README.md, decisions.md, architecture.md, units/01…15.md, acceptance.md, consumers.md, risks.md}`.
   - `git add .agents/plans/live-voice` only. Research files stay untracked and are verified unchanged against the recorded SHA-256 values.
   - Commit with the owner-authorized author identity given in the request, and push `feat/live-voice`.
1. **Streaming prerequisite:** `textDelivery` capability; pi-host incremental text (A14).
2. **Contracts and testkit:** contracts, wire codec, fake clock, synthetic PCM, scripted fake sockets, gated fake driver.
3. **Ledger:** ids, state, generation fence, media queues, ACK ledger, journal port (A5, A12).
4. **Spoken pipeline:** spoken parser, clause scheduler, FlushBudget (A2, A15).
5. **Deepgram:** Flux STT port, Aura TTS port, cascade pipeline (A1).
6. **Barge-in:** policies, echo guard, interruption sequence (A3, A4).
7. **Agents and bridge:** `hostAdapterDriver` and text-runtime driver, plus bridge journal (A7).
   - **Evidence gap:** the text-runtime adapters' public run API was not excerpted. Text-only targets are supported only for cascade and `run_agent`; host-tool pass-through is declared unsupported where absent.
8. **OpenAI Realtime:** port and pipeline, with truncation and `run_agent` (A6, A7).
9. **Reconnect/resume:** reconcile-before-ready, restart reconstruction (A8, A9).
10. **AG-UI:** voice projection plus `verify:agui` fixtures (A10).
11. **Browser entry:** AudioWorklet capture, render and ACK; resampler (A11, A13).
12. **Packaging:** exports, import probes, `verify:package` consumer probes.
13. **Consumers:** inventory refresh and handoff docs (local only).
14. **Later, separately gated:** GPT-Live evaluation, Nova-3, WebRTC transport, telephony.
15. **Live qualification.** Requires explicit owner authorization and credits; never runs during planning:
    - device matrix
    - latency p95
    - Aura first-audio
    - provider schema/limit source verification

## 10. Behavioral acceptance (deterministic, no credits)

Tests live under the existing `npm test` runner (**evidence gap:** runner identity not excerpted). They use fake clocks, with no sleeps.

| ID | Assertion |
|---|---|
| A1 | Gated fake agent emits "Hello there. " and holds. The fake Aura gets `Text` and one budgeted `Flush`, and a rendered frame for generation 1 reaches the fake endpoint **while the agent gate is closed**. |
| A2 | Over 10 simulated minutes of 1-clause turns, Flush count is never > 20 per rolling 60 s and never < 5 s apart (constants from [D7], re-verified at implementation). The turn-end flush is reserved. Exhaustion degrades to Text-only, never to socket churn or full buffering. |
| A3 | After interrupt, a late fake-Aura frame for generation g is rejected. `Clear` is sent and `Flush` is not. A `Cleared` timeout opens TTS epoch n+1. |
| A4 | During playback of "the weather is nice today", interim "the weather" does not interrupt; "wait stop that" does. Under `button-only`, capture frames are gated and `voice.media` reports gating. |
| A5 | Non-monotonic or over-issued ACKs are rejected. The heard transcript equals the fully played chunks, the partial chunk is marked `uncertain`, and generated text is retained separately. |
| A6 | Realtime interrupt at 36 000 played samples sends exactly one `truncate` with 1500 ms and the correct item/index. |
| A7 | Replaying a `call_id` with identical args returns the stored result without a second `run`. Changed args are rejected. `outcome-unknown` is not re-run. A new epoch with a new `call_id` reconciles by host operation id. |
| A8 | A relay drop creates a new media epoch with no agent re-dispatch and no old audio replayed. An STT drop replays the ring tail deduplicated by offset, or emits `voice.gap`. |
| A9 | Journal bytes reconstruct the session. An intent-only record blocks admission. |
| A10 | Partial transcripts never appear in `MESSAGES_SNAPSHOT`. All text/tool streams close before `RUN_FINISHED`. A post-terminal revision appears on the orchestration source only. |
| A11 | The `/voice/browser` and `/voice/wire` builds contain no `node:` specifiers, and the native SDK tripwire stays green. |
| A12 | An overflowing capture queue produces backpressure and a `voice.gap`, never a silent drop. |
| A13 | A synthetic 48 kHz 440 Hz sine resampled to 16 kHz preserves its zero-crossing rate within 1%. |
| A14 | Pi-host's first `text-delta` is observed before the fake model stream completes. |
| A15 | Fenced code is never sent to TTS; the placeholder is spoken once; a snapshot shrink causes `revision: 'reset'` and the generation stops. |

Commands: `npm run check`, `npm run build`, `npm run lint`, `npm test`, `npm run verify:package`, `npm run verify:agui`. **Never run** native-isolated, live-baseline or codex-guarded qualification without explicit authorization.

## 11. Tradeoff, rejected alternative, decisive uncertainty

**Tradeoff.** The WS relay for both backends adds a server hop, about 48 kB/s of outbound audio per session through the host, and host CPU for framing. In exchange, it gives:

- one renderer and one ACK ledger with true `sample-offset` evidence
- exact Realtime truncation at played audio
- a single deterministic test surface

It also loses some of WebRTC's network resilience on lossy links.

**Rejected alternative: browser WebRTC direct to OpenAI with a server sideband.** It has lower media latency and native jitter handling. It was rejected for v1 because:

- WebRTC playout cannot yet be shown to correlate to item/sample offsets.
- It splits the session into two transports with different reconnect semantics.
- Cascade mode would still need the relay anyway.

It stays as a later transport, behind the same `MediaEndpoint` contract. The Deepgram Voice Agent API was also rejected, because it owns the LLM loop and cannot drive arbitrary Switchboard agents.

**Uncertain fact that would change the recommendation.** It is unknown whether Aura streaming produces first audio from a single short clause at a sustainable Flush rate (≤ 20 per 60 s, ≥ 5 s apart).

- If live qualification (Unit 15) shows that first audio needs per-clause flushes beyond budget, the partial-output TTS lever fails with Aura.
- In that case the plan swaps the `TtsPort` implementation (e.g. Flux TTS [D14] or another backend) rather than buffering full responses.
- The ledger and scheduler are designed to make that a port swap, not a redesign.

A secondary uncertainty is Node 24 global WebSocket header support, which decides direct transport versus an exact optional `ws` peer.
