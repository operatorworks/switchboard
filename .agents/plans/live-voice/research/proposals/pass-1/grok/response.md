The library gets one host-owned `VoiceSession` that speaks two provider modes, cascade and Realtime, through the same control, fence, journal, and AG-UI vocabulary. GPT-Live stays a later module. This is the plan text only; it was not written to disk.

## Central idea

`VoiceSession` is a provider-neutral aggregate in this library. It owns session identity, connection epochs, generation fences, turn and interruption policy, playback evidence, and a bounded observation stream. It does not own auth, sockets-as-HTTP-routes, credential storage, durability, redaction, or native execution policy. Those stay with the host, matching `HostAdapter` today: one segment at a time, intent recorded before dispatch, uncertain effects never auto-resubmitted.

Two providers plug into that session:

- **Cascade.** Browser PCM enters a host media channel. Deepgram Flux STT (Nova as a configured alternate in the same adapter) produces one durable input turn. The selected Switchboard text agent or `HostAdapter` runs. A clause scheduler submits user-facing suffixes to Aura. The renderer plays PCM and ACKs sample offsets.
- **Realtime.** The same session, mode `speech-to-speech`, model family `gpt-realtime-2.1`, explicit model id. Media and a server-owned sideband share the same commands and evidence words. A narrow `run_agent` tool drives an existing agent. The tool lives outside the target runtime, so a text-only agent stays text-only.

Speech, listening, and backend work are independent booleans. Connection state is separate: `opening → ready → reconnecting → ready`, or `closing | closed | failed`.

## Decisions (owner questions)

1. **First surface.** OpenPane web to the OpenPane host and a local agent. Cascade. First latency driver is Pi-host’s in-process stream, because that path currently collects the whole model stream before any text is usable. Crew is the second consumer, same contracts, its own audio endpoint. OpenPane-through-Crew is not the first hop.
2. **Heard transcript.** Conservative completed chunks plus a visible uncertain partial. Audio cutoff uses the renderer’s sample offset. Text cutoff uses only fully played aligned chunks. A partial chunk is labelled uncertain. Character-to-millisecond proration is not used.
3. **Barge-in.** Interrupt and qualified speech-start stop playback immediately and request `HostAdapter.interrupt` for replaceable generation. The result may be `unconfirmed-within-bound`; the session records that and does not claim the process stopped. Effectful tools run until a receipt. “Stop speaking” and “cancel that task” are different commands. Disconnect does not undo an effect.
4. **Model context.** The canonical voice transcript is the heard portion. Native task history stays intact. The next turn receives an explicit played/unplayed note. Heard-only history rebuild is later, and no adapter is required to support it for this delivery.
5. **Qualification set.** English, laptop speakers, and headphones, with `echoCancellation`, `noiseSuppression`, and `autoGainControl` requested and the granted constraints inspected. The library passes a language code through and does not claim other languages. If AEC was not granted, capabilities say `duplex: 'half'`: the mic is gated while speaking, and Interrupt unmutes and captures. Mobile speakerphone, Bluetooth, and further accessibility are later qualification.
6. **GPT-Live.** Later. This delivery implements cascade and Realtime only. Opening any other mode fails with an unsupported receipt. Preferred configured default for the first OpenPane surface is cascade. Realtime is an explicit config choice. There is no flag and no compatibility mode.
7. **What is spoken.** Generated text stays visible as generated captions. Speech is selected user-facing prose. The scheduler withholds incomplete Markdown, fenced code, tool-argument JSON, reasoning observations, and host-marked redactions. The host supplies that disclosure policy. The library does not add a secret classifier. Speech does not read code aloud.
8. **Budgets.** Injected clock. Recommended host config, enforced when supplied: connection 75 min, utterance 180 s, idle 120 s with no capture and no playback, reconnect backoff 250 ms, 500 ms, 1 s, 2 s, then 5 s, give-up at 60 s, then stop and offer Resume. Capture backlog 500 ms, output target 500 ms, output hard ceiling 2 s, reconnect capture ring 2 s. ACK interval 100 ms. Clause stability timer 200 ms. Raw PCM stays in those memory bounds. The library persists nothing. An uncertain final ACK keeps the last durable offset and an uncertainty interval. Resume handles and credentials are not logged. **Assumption:** idle 120 s and reconnect give-up 60 s are host policy choices; Landr recorded 75 min and 180 s only.
9. **Telephony.** Later. The authoritative ACK in this delivery is the client `AudioWorklet` on the host WebSocket relay. Provider buffer drain is evidence quality `provider-buffer`. SIP, Twilio, and a cascade WebRTC gateway are out of scope.
10. **Consumers.** Exactly two, from the 2026-12-11 org search. No compatibility shims. If execution-time discovery finds another owned consumer, stop consumer handoff and amend the inventory before any consumer change. Library work does not grow a shim for an undiscovered consumer.

## Ownership and consumer stacks

| Concern | Owner |
| --- | --- |
| `VoiceSession`, providers, scheduler, fence, voice projector, browser audio entry, synthetic tests | this repo, `@operatorworks/switchboard` |
| Admission, private-overlay auth, journal, retention, redaction, budgets, tool authorization, cancellation policy | host |
| Mic, AEC, resample, renderer, played ACKs | client audio endpoint |
| Native segments | existing adapters |

**operatorworks/openpane** `739814af7147e6fb303003a593d72eecf0982fab`. Node-only `packages/host`. Pins: `vendor/switchboard.json`, `switchboard-pi.json`, `switchboard-claude.json`. Integration notes at `docs/architecture/switchboard-integration.md`, `docs/integration/switchboard/pi.md`, `docs/integration/switchboard/claude.md`. Deployment stays on the private overlay. This plan adds no pairing or attestation.

**operatorworks/crew** `9d6aea13f42ec101a850b5037344e893c977b6c0`. `scripts/vendor-switchboard-observability.mjs` (clean upstream checkout, Node `24.22.3`). Seams: `src/service/codex.ts`, `src/service/pi-launch.ts`, `docs/frontend-tools.md`.

No other consumer was returned by that search. **Evidence gap:** private, unindexed, or aliased consumers. Landr (`interviewprep` `fbd6fb1`) is a reference pipeline, not a Switchboard consumer. No local issue tracker; execution discovers tracker ids. No IaC. A later deployment change would need Terraform and Pulumi Go; this plan adds neither.

Consumer edits are not authorized here. Handoff gates, after a published Switchboard pin:

- OpenPane: bump the three pins; host implements admission, journal, and WS relay; browser imports only the browser entry; synthetic loopback against the fake provider shows generated captions and heard transcript as different views.
- Crew: re-vendor with the clean-checkout script on Node `24.22.3`; wire Codex and Pi publication seams to the voice projector; frontend tools stay on the existing continuation contract. Acoustic interrupt is not an approval interrupt.

## Types, boundaries, flow

New Node entries, no new required dependency, global `WebSocket` on Node `>=24.22.3 <25`. **Assumption:** Node 24’s global `WebSocket` is the transport; this matches “root has no mandatory runtime dependencies.” If implementation finds the repo already isolates transports behind an exact optional peer, the provider entry follows that isolation and still adds no required dependency.

```text
src/voice/wire.ts                 pure types + 16-byte header; no node:
src/voice/contracts.ts            session, capabilities, receipts
src/voice/session.ts              VoiceSession
src/voice/media-queue.ts          byte and duration bounds
src/voice/playback.ts             ACK ledger, generation fence
src/voice/scheduler.ts            deltas, clauses, Flush budget
src/voice/turns.ts                one durable input turn
src/voice/bridge.ts               run_agent and cascade dispatch
src/voice/project.ts              AG-UI voice projector
src/voice/deepgram/cascade.ts     Flux/Nova + Aura behind fakeable sockets
src/voice/openai-realtime/        gpt-realtime-2.1 + sideband tools
src/browser-audio/                AudioWorklet capture/play/ACK
```

`src/voice/openai-live/` is named and not created in this delivery. Exports: `@operatorworks/switchboard/voice`, `.../voice/deepgram`, `.../voice/openai-realtime`, `@operatorworks/switchboard/browser-audio`. The browser graph imports `wire.ts` only. Provider entries do not import each other.

`VoiceSession.open(config)` returns `voiceSessionId`, negotiated media, capabilities, a control API, and `EventObserver` of small JSON facts. Config carries mode `cascade | speech-to-speech`, explicit provider, model, and voice, host principal and scope, agent driver, turn policy, interruption policy, budgets, and spoken disclosure. Selection is config. Capabilities state documented availability separately from qualified behavior, including transports, formats, partial/final/timed transcript, automatic/manual turns, text granularity, tool bridge, truncation, playback evidence (`sample-offset | provider-buffer | estimated | unavailable`), history restore, and reattachment.

Commands carry `hostOperationId` and return `accepted | rejected | unknown`: attach media, mute, commit input, interrupt speech, cancel task, ACK playback, provide tool outcome, resume, close. Unknown means the effect was not observed. Unsupported controls are declared on capabilities. The session does not synthesize a vendor acknowledgement.

Independent ids: `voiceSessionId`, connection epoch, capture sequence, input turn, provider item and content index, existing `hostOperationId` / segment / run, tool call, output generation and chunk. A session outlives provider sockets and agent segments. An output generation is fenced so late frames cannot enter the next queue.

Host ports, implemented outside the library:

- `VoiceAdmission` — one live renderer lease per conversation scope; a second attach is rejected.
- `VoiceJournal` — durable facts, receipts, played high-water mark. The in-process `createEventStream` stays count-bounded, non-durable, and free of PCM.
- `VoiceCredentialSource` — short-lived provider credential. The library does not store or log it.
- `AgentDriver` — wraps a text runtime or `HostAdapter`.
- `VoiceMediaChannel` — host WS: text frames are JSON, binary frames are PCM. The library does not bind a route.

Header, 16 bytes: epoch `uint16`, stream `uint8` (capture or playback), flags `uint8`, sequence `uint32`, sample count `uint16`, sample rate `uint16`, generation `uint32`. Input is mono PCM16 at 16 kHz in 20 ms frames. The cascade aggregates four frames into an 80 ms Flux write. Nova pacing is a separate qualification constant. Output is PCM16 at 24 kHz. The browser resamples from the device rate. Queues are bounded by bytes and duration. Overload signals a gap and applies backpressure. Capture is about 32 kB/s and playback about 48 kB/s before framing, as an engineering estimate.

`AgentDriver` capabilities are read from the adapter, not invented: text `delta | extending-snapshot | final-only`, tools `host-contract | unsupported`, interrupt `best-effort | unsupported`, history rewrite `unsupported` for every current engine. Cascade speaks whatever text the driver actually emits. A final-only driver is labelled final-only. A config that needs host tools on an engine whose tools are unsupported is rejected. OpenCode and Claude text wrappers do not gain tools from voice. Claude host remains discovery-only and is not a voice target. Cursor stays an extending snapshot: `@cursor/sdk@1.4.2` delivers one chunk per assistant message, and the scheduler speaks the suffix when the snapshot grows.

**Cascade flow.** Admission lease, then media attach. STT events dedupe into one input turn. Dispatch records intent, then `HostAdapter.run` or the text driver. Observations normalize to append-only deltas by message id, with explicit end and revision. The scheduler commits a clause on punctuation or 200 ms after a stable boundary, and it avoids splitting numbers, abbreviations, links, and code tokens. Aura receives continuous text writes. Flush runs at completion, and an earlier Flush is used only inside a rolling budget that reserves turn-ending capacity, after the implementation-time read of the Flush guide. The renderer ACKs. The projector publishes.

**Realtime flow.** Same open and same ACK vocabulary. Initial transport is the WS relay so sample-offset evidence is real. Sideband carries tools and canonical observations. WebRTC is not represented as binary domain events. `run_agent({agentId, request, taskId?})` is validated against the session allowlist, which is fixed for the session the way `toolDeclarations: 'fixed-at-creation'` is fixed. The host maps provider `call_id` to `hostOperationId`, native session, and AG-UI run, returns the bounded result, and continues speech. Journal: `requested → intent-recorded → dispatched → accepted|unknown → result-recorded → delivered|unknown`. Replay returns the stored result or reconciles. A changed argument set on a reused operation id is rejected. Provider call, target agent call, frontend tool, and approval stay distinct ids. A provider tool cancellation means the voice model stopped waiting.

**Barge-in flow.** Renderer stops, clears unplayed audio, and returns the final offset. The host fences the generation and rejects late audio. Unsent clauses are dropped. Cascade sends Aura `Clear`, waits for `Cleared` within a bound, and blocks new text until that boundary. An ambiguous boundary replaces the TTS socket. Flush is a completion operation, not an interruption operation. Realtime cancels once, then truncates at the played offset; the provider adapter serializes that. Full duplex keeps STT running. Agent runs stay serialized; one bounded next input may queue. The old caption stream closes, then a corrected snapshot is published. Full generated text remains the unspoken task output.

**AG-UI.** Namespace `operatorworks.voice`, schema `1`, via existing custom and state snapshot/delta facts. `createRunBaseline` stays segment-scoped. `RunObservation` is not extended. Orchestration and native runs use separate source namespaces and one host-ordered publication stream.

| Fact | Projection |
| --- | --- |
| Connection, mic, speaker, backend | `CUSTOM` `voice.session` / `voice.media` / `voice.task` plus state snapshot or delta |
| Interim STT | `CUSTOM` `voice.transcript.partial` |
| Accepted user turn | one `MESSAGES_SNAPSHOT` user message, or user text start/content/end once |
| Agent segment | existing `RUN_STARTED`, text and tools, `RUN_FINISHED` / `RUN_ERROR` |
| Generated captions | `TEXT_MESSAGE_*` plus `CUSTOM` speech metadata |
| ACK / drain | `CUSTOM` `voice.playback`, throttled |
| Barge-in | `CUSTOM` `voice.interrupted` and `voice.transcript.revised`, then `MESSAGES_SNAPSHOT` |
| `run_agent` | `TOOL_CALL_*`, then `TOOL_CALL_RESULT`, correlated to the target run |
| Gap / resume / effect | `CUSTOM` `voice.gap` / `voice.resumed` / `voice.operation` |
| Stage usage | `CUSTOM` `voice.usage` with unit, scope, and finality |

A recoverable socket drop is a voice session fact. Interim STT is never a durable user message. Revisions are not appended to a terminated run. Opened text and tool streams close before terminal events. Baseline still rejects a shrinking segment snapshot. Native approvals stay on the existing continuation contract.

## Exact change points

- **Add** the modules and exports above.
- **Add** `tests/voice/**` and `npm run test:voice`, wired like the current non-native runner. First implementation step reads `package.json` and matches that runner.
- **Change** `adapters/pi-host/src/runtime.ts`. `eventsFromStream` today accumulates every `PiHostModelEvent` and returns only after the iterator finishes, and `deliver` calls that before `emitAssistant`. The stream path emits text observations as text events arrive, and it stops further speech submits when the signal aborts. `collectEvents` still validates tool ids, duplicates, limits, and names before any tool is pending. `eventsFromRoute` stays final-only and is advertised `final-only` until that route itself grows deltas.
- **Leave unchanged** `src/core/run-observation.ts`, `src/core/host-adapter.ts` (no assistant-message edit API), `src/baseline/index.ts` segment rules, and `src/core/events.ts` bounds. Voice PCM uses `media-queue.ts`.
- **Leave unchanged** `adapters/cursor/src/index.ts` snapshot publish. The scheduler consumes extending snapshots.
- **Package** exports, `test:voice`, and a short public usage note beside the existing testkit usage. Provider limit constants are written only after a fresh read of the Aura streaming, Flush, Clear, Flux, Realtime conversations, and Realtime client-event docs. Those constants override any number in this plan that is a vendor limit. Engineering queue budgets stay as host bounds.
- **Exclude** `.agents/research/live-voice.md` (`f60fc48b…`) and `.agents/research/landr-live-voice-notes.md` (`5131549c…`) from every commit.

## Ordered units

Each unit is one reviewable switchboard change, tests green, no consumer repo edits, no live credits, no local model inference.

1. **Plan commit** on `feat/live-voice` at `55e04a1d255ce4d5acf6302a900f57e0bb718b70`. Add only `.agents/plans/live-voice/`. Author and committer `Matt Spurlin <mattsp1290@gmail.com>` for that commit, without changing git config. Push `feat/live-voice`.
2. **Contracts and session shell.** States, capabilities, receipts, lease port, fake provider. Second lease rejected. Commands rejected when the capability is absent.
3. **Wire header, media queues, ACK ledger, browser entry.** Fake clock. Overflow emits a gap. Browser import test fails if that entry or `wire.ts` imports `node:` or a native SDK. ACK monotonicity enforced against issued audio. `AudioContext` time and socket receipt are not ACKs.
4. **Scheduler.** Suffixes from extending snapshots. A non-extending snapshot fences the generation and speaks only the replacement. Withhold fences, tool JSON, reasoning, and host-marked redactions. Flush budget is a pure function of an injected limit table.
5. **Pi-host stream increments.** Existing tool-validation tests stay. New test: a fake stream yields two text chunks; the first is observable before the iterator returns. Route path still one-shot.
6. **Cascade fake sockets.** Flux end-of-turn becomes one input turn. Duplicate endpoint events do not double-dispatch. Nova alternate: finals plus boundary plus finalize watchdog; timeout surfaces confirmed words and finalization uncertainty. Aura bytes arrive after the first clause and before driver completion on the incremental driver. TTS failure leaves agent text in place and exposes Repeat. Repeat is explicit.
7. **Bridge.** Cascade dispatch through existing fresh-dispatch intent. Realtime `run_agent` journal. Replay of `outcome-unknown` reconciles and does not call the agent again. Argument mismatch rejects. Tool speech waits for a successful receipt before a success clause.
8. **Interruption policy.** Speech-start and Interrupt fence locally. Fake Aura expects `Clear` and not a trailing `Flush`. Late binary after the fence is dropped. `interrupt` returning `unconfirmed-within-bound` is stored. An effectful pending tool still completes to a receipt. Half-duplex gates capture while `speaking` is true.
9. **Reconnect.** Fake clock drives the backoff. Media drop keeps the session, fences the epoch, reconciles the last ACK, and does not replay unacked audio. STT drop preserves finalized turns and replays only the ring with overlap dedupe, or emits `voice.gap` when dedupe is unsafe. TTS drop resumes only by Repeat from a confirmed chunk boundary. Sideband drop reconciles operations before new media. Primary session loss starts a new epoch and restores heard history by the mechanism that provider actually documents at the verification gate. Host restart is specified as journal recovery plus existing adapter resume (`history-mismatch` on fingerprint conflict) and is tested with the same sequential reconstruction style as `host-consumers`: bytes in, no claim of crash-atomic durability. Quiet-boundary rotation uses an injected lifetime. Active utterance is not cut to meet a timer. Exhaustion stops retries and accepts Resume.
10. **Realtime fake WS.** Model id must be the verified `gpt-realtime-2.1` family id from that unit’s doc read. One cancel then one truncate. Tool output continues the spoken response. WebRTC sample-offset stays unadvertised.
11. **Projector.** Fixtures for the mapping table, including “socket drop is not `RUN_ERROR`”, one user message, heard snapshot after interrupt, and usage rows that are not token counts. `npm run verify:agui` still passes. Segment baseline still rejects a shrinking snapshot.
12. **Exports and usage note.** `verify:package` sees the new entries the same way it sees current public entries. Browser entry is absent from the Node server graph.

## Migration, failure, recovery

`has_active_users=false` and `backward_compatibility_required=false`. There is no voice state to migrate and no flag. The Pi-host stream change is breaking: consumers take the new pin. No dual emit of buffered-plus-incremental text.

| Failure | Recovery |
| --- | --- |
| UI stream drops, media healthy | Reattach journal after the last durable sequence. Snapshot if the cursor expired. No new provider session and no new agent run. |
| Relay drop | Stop playback, fence epoch, keep the capture ring, backoff, reconcile ACK and commands, then send new media. |
| STT drop | New STT epoch. Keep finalized turns. Replay a bounded tail or emit a gap. Map provider timing onto the capture clock. |
| TTS drop | Keep agent text. Drop uncertain queued speech. Repeat only from a confirmed boundary. |
| Realtime sideband drop, media up | Reattach where the verified API allows. Reconcile operations first. |
| Provider session expired | New epoch. Restore canonical heard history with that provider’s restore. Mark gaps and pending effects. |
| Host restart | Reload journal, receipts, offsets, native references. Reopen only through adapter resume. Uncertain dispatch is lookup, not a new submit. |
| Explicit finish, revoked access, fatal auth, retry exhaustion | Stop. Surface state. Resume is a new user command. |

Before `ready`, reconcile cursor, epoch, ACK ledger, and pending commands. A long outage emits a gap rather than dumping the ring. Proactive rotation waits for a quiet boundary. Final usage after a lost socket stays non-final in `voice.usage`.

## Behavioral acceptance and commands

Synthetic PCM, fake transports, fake clock. No recognizer, no local model, no provider credit.

Acceptance behaviors for `npm run test:voice`:

- Incremental Pi-host text produces Aura audio events before the driver promise resolves; a final-only route driver does not claim that.
- Extending Cursor-style snapshots submit only the new suffix; a revised snapshot fences and speaks the new text alone.
- Fenced code and reasoning are in the generated caption stream and absent from TTS writes.
- Played ACK offset truncates the heard transcript at a chunk boundary; the partial chunk is marked uncertain.
- Barge-in clears the renderer, sends `Clear`, rejects late frames, and leaves an in-flight effectful tool to its receipt.
- Half-duplex when AEC was not granted; Interrupt is the capture control during speech.
- Reconnect does not replay old audio; STT loss either dedupes the ring or publishes `voice.gap`.
- Duplicate `run_agent` identity returns the stored result; a different argument payload is rejected; `outcome-unknown` does not start a second native segment.
- Projector fixtures match the mapping table, and a shrinking segment snapshot still fails in baseline.
- Queue overflow publishes a gap.
- Browser entry graph has no `node:` imports.
- A second lease is rejected.
- Resume after give-up does not auto-resubmit an uncertain tool.

Commands, grounded in current scripts, plus the one new script:

- `npm run test:voice`
- `npm run check`
- `npm run build`
- `npm run lint`
- `npm test` only while it remains the native SDK tripwire
- `npm run verify:package`
- `npm run verify:agui`

Do not run native-isolated, live-baseline, or codex-guarded qualification. Do not spend live credits. Plan commit excludes the two research files. Commit identity for the plan commit is Matt Spurlin `<mattsp1290@gmail.com>`.

## Tradeoff, rejected alternative, uncertain fact

**Tradeoff.** The first Realtime path is the authenticated WS relay with worklet sample-offset ACKs, same as cascade. Server bandwidth stays on the order of 32 kB/s in and 48 kB/s out, and the host remains on the media path. In return, “played” means rendered sample offset, interruption truncates at that offset, and both providers share one evidence enum. WebRTC is added only after an implementation demonstrates item-to-playout correlation, and until then its evidence class would be `estimated` or `provider-buffer`.

**Rejected alternative.** Adopt Deepgram Voice Agent as the cascade so STT, LLM, and TTS are one vendor socket. That collapses the requirement to drive any Switchboard text agent through `HostAdapter` and the existing dispatch and continuation contracts. Per-stage Flush, Clear, heard-text, and tool receipts would sit inside a vendor agent this library does not own.

**Uncertain fact that would change the recommendation.** Whether the current Realtime browser media path can correlate a conversation item and content index to a rendered sample offset. If a later authorized measurement shows that correlation, Realtime’s initial transport should be browser WebRTC plus server sideband, with `sample-offset` advertised, and the WS relay would remain the cascade and telephony-later path. Until that measurement, sample-offset is advertised only for the worklet relay.

**Further evidence gaps.** Exact Flux and Aura model slugs, Flush numeric limits, Realtime session lifetime, and the precise `gpt-realtime-2.1` id are implementation-time doc gates, not values this plan freezes. `npm run check`’s internal script list was not in the excerpts; unit 2 reads it before wiring `test:voice`. OpenCode interrupt behavior is whatever `src/adapters/opencode` already implements. Pi-host HTTP route streaming needs a protocol change before it can be `delta`. Heard-word alignment for Aura is unqualified until a synthetic chunk-boundary test is the best available evidence, and the product copy says so.
