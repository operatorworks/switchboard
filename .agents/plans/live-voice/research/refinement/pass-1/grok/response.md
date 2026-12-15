The host-owned `VoiceSession` design can deliver the requested outcome. Do not replace it. The corrections below are local contract fixes an implementing agent would otherwise get wrong.

## Requirement map

| Requirement | Plan location | Acceptance |
| --- | --- | --- |
| One provider-neutral `VoiceSession` for cascade (Deepgram STT + Aura + any Switchboard text agent) and Realtime `gpt-realtime-2.1` / `-mini` | 00 outcome; 02 strategy config and public operations; 03 `AgentDriver`; 04 cascade; 05 Realtime | 08 done: both strategies share commands and uncertainty; final-only drivers declare `final` and cannot advertise incremental speech; discovery-only Claude host is not given an execution API |
| GPT-Live is a later strategy evaluation | 00 non-goals; 01 Q6; 08 V9 | V9 compares quality, first rendered sample, barge-in, resume, and stage cost only after both required strategies pass; no default switch |
| Streaming TTS from partial LLM output | 03 scheduler; 04 Text-before-completion; 06 partial-generation row | Fake agent held open after the first safe clause; fake Aura PCM and renderer ACK occur before the completion gate opens |
| Automatic reconnect and resume | 02 recovery matrix; 04 STT tail; 05 sideband; 06 recovery row | Epoch changes, reconcile cursor, lease, ACK, and operations before ready; grace or 8-attempt exhaustion stops retry; no automatic replay of unacked audio |
| Deliberate echo and barge-in policy | 01 Q3 and Q5; 02 echo and interruption; 06 interruption row; 07 OP3 | Speech stops locally; replaceable generation is cancelled; effectful work continues unless a separate task-cancel is authorized; unqualified AEC uses visible half-duplex plus Interrupt; half-duplex versus server-VAD race is not an acceptance row (finding I2) |
| Played-audio ACKs and heard transcripts | 01 Q2; 02 `PlayedAck` and heard rules; 05 truncate fixture; 06 playback and heard rows | Conservative attributable spans only; partial or unaligned spans stay uncertain; lost final ACK does not extend the heard prefix or replay audio; 36,000 samples at 24 kHz map to one 1,500 ms WS truncate |
| Tool calls bridged to Switchboard agents | 05 `run_agent` bridge; 03 host continuation only where supported; 06 tool-bridge row | Partial, cancelled, unauthorized, and changed payloads do not dispatch; unchanged identity returns the stored receipt; result redelivery does not rerun the agent |
| AG-UI mapping for OpenPane and Crew | 05 projection table; 06 AG-UI row; 07 OP3 and CR3 | Golden reducers: one durable user turn, no duplicate task text, partial STT omitted, heard revision after settlement, streams closed before terminal. Wire identity is still an or (finding B4) |
| Deterministic synthetic-audio tests; no live credits without authorization | 06 fixtures, matrix, and commands; 00 and 08 prohibitions | PCM fixtures with SHA-256 manifests, fake clocks, negative fixtures; live runs require a named authorization. Which script actually loads `tests/voice` is unresolved (finding B6) |
| Q1 first surface and latency agent | 01 Q1; 07 V7 then V8; 08 order | OpenPane local journey, then OpenPane-through-Crew; fake agent for streaming assertions; no coding-agent 1.5 s SLO |
| Q2 exact heard words | 01 Q2; 02 heard transcript; 06 heard row | Confirmed spans plus visible uncertainty; exact-word work needs a later owner decision |
| Q3 interruption versus effects | 01 Q3; 02 interruption; 06 interruption and tool rows | Tests distinguish speech stopped, interrupt acknowledged, task stopped, and outcome unknown |
| Q4 heard-only model context | 01 Q4; 03 next-turn note | No generic history-edit API; strict reconstruction stays deferred until an owner names adapters |
| Q5 language, device, accessibility | 01 Q5; 06 and 07 OP3 | English web first; keyboard, text alternative, and screen-reader state; half-duplex allowed when AEC is unqualified |
| Q6 GPT-Live timing and default | 01 Q6; 08 V9 | Cascade is the configured initial strategy; thresholds belong to Matt at V9 |
| Q7 spoken selection | 01 Q7; 03 content policy | Host-selected prose; code, reasoning, arguments, and redactions stay silent; summaries are explicit and labelled |
| Q8 limits, retention, lost final ACK | 01 Q8; 02 bounds and ACK rules | Missing production limits reject open; raw audio is not persisted; missing final ACK shows uncertainty and does not replay. Idle versus an unsettled tool call has no acceptance row (finding B3) |
| Q9 telephony and authoritative renderer | 01 Q9; 02 evidence kinds; 07 OP3 | Web renderer sample ACKs are authoritative; SIP and native renderers are deferred; headless Crew has no heard-sound claim. Two renderer owners are specified (finding B8) |
| Q10 other consumers | 01 Q10; 07 `DISCOVERED-CONSUMERS`; 08 V1 | Only OpenPane and Crew are demonstrated; inventory before a shared break lands; each discovery gets a named stack |
| Owned-consumer stacks, no compatibility shims | 07 OP1–OP3 and CR1–CR3; 02 and 03 compatibility | Direct pin updates; no flags or dual protocols. Owner, pin, and blocking rules conflict (finding B9) |
| `has_active_users=false`, no backward compatibility, no feature flags | 00 application context; 01 and 07 rollout | Breaking replacements are allowed; capabilities are not flags |
| IaC, if any, is Terraform and Pulumi Go together | 00; 01 source gates | No IaC in this design; a later package must ship both before adoption |
| Planning boundaries: plan directory only, no source edits, no PR, no research commit, no live inference, no secrets, no fable/astra | 00 scope; 08 handoff | Recorded as session constraints. This review does not treat them as library acceptance tests |

## Findings

### B1 — Blocking. One dispatcher per journey

**Location:** 00 diagram; 02 “one selected durable voice owner”; 07 OP2, CR2, and CR3; 08 V7 before V8.

**Evidence:** Local OpenPane and OpenPane-through-Crew are both in scope (01 Q1). OP2 adds a voice owner in OpenPane `packages/host`. CR2 adds a voice owner in Crew and says one authority is selected per session. No rule names that authority. 00’s success line requires that blind redispatch be impossible. Crew acceptance includes a process-restart fixture. OP acceptance includes reconnect and stale-tab rejection, and omits process restart. The first shipped journey is OpenPane local.

**Failure mode:** Both processes record intent for one turn. After an OpenPane host crash, a stored intent is dispatched again because that fixture was written only for Crew.

**Correction:** Local journey: the OpenPane host is the only journal owner and the only `AgentDriver` caller. Crew journey: Crew is the only journal owner and the only dispatcher; OpenPane captures, renders, forwards commands and `PlayedAck`s, and applies Crew’s durable sequence. Add the Crew restart fixture to OP2: a stored intent blocks a second dispatch after process restart.

### B2 — Blocking. ACK updates share command CAS and operation commits

**Location:** 02 commands and `VoiceJournal` transaction; 06 playback row.

**Evidence:** Commands include played ACK, and every mutating command carries an expected state revision. The journal transaction appends records and advances ACK and operation state atomically. ACK failure is also specified to keep the previous high-water and stop claiming newer heard text. Renderer ACKs arrive about every 50–100 ms.

**Failure mode:** ACK revisions make interrupt and tool receipts reject or return outcome-unknown. One failed transaction either rolls the heard high-water back with a failed operation or blocks dispatch because an ACK write failed.

**Correction:** Split the port. `mergePlayedAck` is an idempotent monotonic merge keyed by renderer lease, media epoch, and generation, and it does not take the session command revision. Dispatch, interrupt, and tool outcome keep fence plus expected-revision CAS. Ack failure must not roll back a committed operation. Operation failure must not move the heard high-water. Acceptance: an interrupt commits while ACKs continue; an injected ack-store fault keeps the prior high-water and the committed operation.

### B3 — Blocking. Idle close versus an unsettled native task

**Location:** 01 Q8 timers; 02 close and “native task settlement is independent”; 07 Crew acceptance. No idle row in the 02 recovery matrix.

**Evidence:** Proposed idle close is 5 minutes. Coding-agent tool calls are the workload behind Q1 and the tool bridge. Crew acceptance requires task completion to survive speech interruption and disconnect. Idle is not defined as user silence versus “no unsettled work.”

**Failure mode:** The session timer calls the finish path during a silent tool run, cancels replaceable work, or drops the journal cursor, then resume dispatches a second time.

**Correction:** Idle measures absence of capture and playback. On expiry, fence playout and close STT, TTS, and Realtime voice sockets. Do not send task-cancel, and do not interrupt effectful work. The 45-minute logical cap uses that same preservation rule. Resume within that cap reopens voice and reconciles; it does not redispatch. Acceptance: five minutes of fake-clock silence during a held-open tool call leaves that call pending and unique.

### B4 — Blocking. Heard snapshot owner and message identity

**Location:** 05 projection table and the “separately identified view or explicitly distinct message identities” sentence; 03 normalization; `src/agui/index.ts` per-fact encoding; `src/baseline/index.ts` shrinking-snapshot rejection.

**Evidence:** `createAguiProjection` encodes one fact at a time. Baseline drops a text snapshot that does not extend the previous string (`snapshot-not-extension`). Heard revisions are full `MESSAGES_SNAPSHOT`s and must replace heard text while keeping task output. The plan allows either a separate view or distinct message IDs. Both OpenPane and Crew reducers have to implement the same bytes. 02 also lists `observe` as a public operation, while UI delivery is the durable AG-UI sequence. Existing core events are count-bounded and not durable.

**Failure mode:** The voice projector emits a voice-only snapshot and the consumer drops the rest of the conversation. Heard text is fed through baseline and silently discarded. OpenPane and Crew choose different identity schemes, so the combined journey cannot reproduce the local transcript. A reducer treats lossy `observe` events as history.

**Correction:** Three stable identities: native-segment task text goes only to the existing baseline; generated caption text uses a different message ID; heard state is a high-water and uncertainty on that caption ID. `createVoiceProjection` emits caption text and `CUSTOM` voice facts only. The host journal is the only emitter of `MESSAGES_SNAPSHOT`, and every snapshot contains the full conversation, including non-voice messages and the untouched task message. OP3 and CR3 reduce that durable sequence only. Golden fixture: a shrunk heard range changes heard text and leaves the task message in place.

### B5 — Blocking. Tool eligibility contradicts fail-closed dispatch

**Location:** 05 “hold the call until verified status or host policy permits it” and the following fail-closed sentence; 06 tool-bridge row.

**Evidence:** Argument-done or output-item-done on a cancelled or incomplete response is not execution authority. The same paragraph allows host policy to permit dispatch before verified status, then says cancelled or ambiguous calls fail closed.

**Failure mode:** The permissive branch dispatches a cancelled Realtime function call, which is a second native effect after barge-in.

**Correction:** Dispatch only after complete bounded arguments, schema validation, allowlisted target, active response and call eligibility, and an intent record. Otherwise finish the call with no dispatch. Host policy may abandon or retry delivery of a stored result; it cannot authorize early execution.

### B6 — Blocking. Voice tests are not tied to the non-native runner

**Location:** 06 command list and “wire into controlled paths”; 08 integration gate. Evidence characterizes `npm test` as the native SDK tripwire and `verify:package` as installed artifacts and controlled fixtures.

**Evidence:** The required command list includes `npm test`. The same files say voice fixtures must be hermetic and that native and live scripts stay unauthorized. No script entry is named as the one that must discover `tests/voice/*.test.mjs` and `tests/qualification/voice.consumer.mjs`.

**Failure mode:** Voice tests are added beside the tripwire and never run, so the documented gate stays green, or they are attached to the tripwire and a later run executes a native engine.

**Correction:** At implementation, read `package.json` and attach deterministic voice tests to the controlled `verify:package` path. The V6 gate fails if that command’s graph does not include those files. Keep `npm test` as the existing tripwire regression, and keep voice fixtures out of `test:native-isolated`, `test:live-baseline`, and `test:codex-guarded`.

### B7 — Blocking. Browser voice files fall under the root TypeScript project

**Location:** 02 `/voice/browser`; 06 browser tsconfig; embedded `tsconfig.json`.

**Evidence:** Root config includes `src/**/*.ts`, `lib` ES2022, and `types` node. The plan adds a separate browser project and does not remove browser files from the root include. AudioWorklet and DOM types are outside that lib.

**Failure mode:** `npm run check` fails on DOM types, or the browser clock is typechecked as Node and the browser build is not a real gate.

**Correction:** Exclude `src/voice/browser/**` from the root `include`. The browser project is the only typecheck for those files. Root `check` and the browser typecheck are both required, and browser modules stay out of `src/index.ts` and the Node package entry.

### B8 — Blocking. Two authoritative playback clocks

**Location:** 01 Q9; 02 `/voice/browser` capture and renderer utilities; 07 OP3 AudioWorklet, resampling, and played ACKs.

**Evidence:** Q9 assigns authoritative sample ACKs to the initial web renderer. V2 also puts capture, renderer, resampling, and ACK production in `/voice/browser`. OP3 builds an AudioWorklet at OpenPane UI entry points with its own resampling and ACKs.

**Failure mode:** Library and OpenPane each advance a sample offset. The host persists a mix of clocks, and truncate or heard text follows the wrong one.

**Correction:** `/voice/browser` is the only resampler, playout clock, fence, and `PlayedAck` producer. OP3 mounts that module, draws permission and transport controls, and forwards its ACKs to the journey owner from B1. OP3 acceptance uses that module’s offsets.

### B9 — Blocking. Handoff ownership, pins, and blocking are inconsistent

**Location:** 07 request map, OP-VOICE, CREW-VOICE, `DISCOVERED-CONSUMERS`; 08 CR1 after OP1 and “contract-only artifacts may unblock scaffolding.”

**Evidence:** No external request is filed or accepted. That part is correct and must stay that way. OpenPane at `739814af7147e6fb303003a593d72eecf0982fab` and Crew at `9d6aea13f42ec101a850b5037344e893c977b6c0` are demonstrated consumers. Further consumers are prospective. OP-VOICE’s affected work includes the V8 OpenPane Crew extension, and CR3 also edits that extension under the Crew maintainer. CREW-VOICE unblock evidence requires the OpenPane extension result. CR1 waits on “OP1 schema alignment” even though `operatorworks.voice` schema 1 is a Switchboard contract. Unblock evidence asks for a tarball SHA, while the prose also allows an earlier contract-only pin.

**Failure mode:** Crew edits OpenPane, or both repos edit the extension. Crew waits for an OpenPane pin and copies OpenPane types instead of the library schema. A scaffolding pin is reported as adoption.

**Correction:** Keep all three handoffs unfiled. OP-VOICE is owned by the OpenPane maintainer and covers OP1–OP3 plus the OpenPane-side forwarder and renderer. CREW-VOICE is owned by the Crew maintainer and covers only the Crew repository. The OpenPane extension depends on Crew’s client schema and does not make Crew the owner of OpenPane files. CR1’s prerequisite is the tested Switchboard revision, not OP1. Coding V2–V6 is not blocked by these handoffs. Landing a shared break is blocked until V1 has either a named stack per discovery or a bounded negative result for the `operatorworks` org (manifests, lockfiles, aliases, tarballs, AG-UI reducers, queries listed). End-to-end delivery is blocked until the adoption pin, which is the integrated revision whose `verify:package` voice fixtures passed. A contract-only pin cannot satisfy that evidence.

### I1 — Improvement. Freeze the provider and speech ports before parallel V4 and V5

**Location:** 03 “feed Text incrementally to Aura”; 08 “V4 and V5 can proceed independently” and “do not concurrently mutate the same reducer.”

**Evidence:** V4 depends on V3, while 03 names Aura writes inside the scheduler package. Shared session and reducer files are the natural place both provider packages will edit.

**Failure mode:** V3 imports Deepgram. Parallel provider work each rewrite cancel, fence, and ACK application, and one path drops the other’s transitions.

**Correction:** In V2, specify the internal media-provider operations the session calls: submit capture, cancel and clear, attach, and observe, with no plugin registry. In V3, emit clauses to a `SpeechSink`. V4 and V5 implement those ports in their own directories. After that, `session.ts` is frozen for provider work.

### I2 — Improvement. Half-duplex still races Realtime server VAD

**Location:** 02 half-duplex mic gating; 05 “do not issue competing truncations.”

**Evidence:** Unqualified profiles gate the mic and use Interrupt. Realtime server VAD is a separate configured detector. The plan does not say gating stops frames toward the provider.

**Failure mode:** Local half-duplex still forwards mic audio, the server truncates, and the manual cancel truncates again at a different offset.

**Correction:** For an unqualified profile, submit no capture frames while output is scheduled, and disable provider-managed barge-in for that connection. Acceptance: one manual interrupt produces one cancel and one truncate, and no provider speech-start cancel.

### I3 — Improvement. WebRTC credential topology is an or, and OP3 does not name the relay profile

**Location:** 05 “exchanges SDP or brokers ephemeral client secrets”; 07 OP3 acceptance (sample-rendered ACKs).

**Evidence:** Initial Realtime delivery is the authenticated WS relay so both strategies share sample ACKs. WebRTC evidence starts as provider-buffer or estimated. Ephemeral secrets are explicitly not single-use host authorization. OP3’s acceptance requires exact sample receipts, which the plan says WebRTC must not claim yet.

**Failure mode:** OpenPane implements browser WebRTC with client-registered tools, fails the sample-ACK journey, and treats a leaked ephemeral secret as a host lease.

**Correction:** The first OpenPane profile is the WS relay. The only initial WebRTC topology is a host-minted ephemeral secret bound to the owner lease, browser SDP to the provider, and server sideband for tools and the journal. A browser data-channel function call does not dispatch. WebRTC stays on the weaker evidence value until the worklet mapping qualification exists.

### I4 — Improvement. Sample integers have no clock domain

**Location:** 02 frame envelope, resample to 16 kHz input and 24 kHz output, and “store that mapping” for output.

**Evidence:** Capture is device rate, then mono PCM16 16 kHz. Flux windows correlate to absolute capture samples. Output truncate uses provider units. The output mapping is required; input ranges do not name a domain.

**Failure mode:** Device samples and 16 kHz samples share one integer space, so reconnect dedup and gaps use the wrong overlap.

**Correction:** Every sample range carries a clock-domain ID: device capture, provider input, provider output item, or renderer output. Dedup and truncate compare values only after the stored mapping. The 36,000-sample fixture states that its mapping is 1:1 at 24 kHz.

### I5 — Improvement. Utterance cap and extra turns during settlement have no outcome

**Location:** 01 Q8 180 s utterance cap; 02 “at most one next confirmed input turn waits.”

**Evidence:** The cap is a planning assumption. The recovery matrix does not say what is dispatched when it fires. Only one confirmed turn may wait for native settlement; further turns are unspecified.

**Failure mode:** The cap dispatches an unconfirmed prefix, or waiting turns grow without a bound while a segment is open.

**Correction:** Hitting the cap ends capture with the same uncertainty as manual-finalize timeout and does not dispatch until the host or user confirms. A second confirmed turn while one is already waiting becomes an explicit gap and is not queued.

### I6 — Improvement. Streaming clauses can still wait for full-tool validation or a free Flush

**Location:** 03 “publish validated text” and the 150–250 ms stability timer; 04 “delay new turn synthesis” when Flush budget is exhausted; 06 pacing row.

**Evidence:** `collectEvents` in `adapters/pi-host/src/runtime.ts` validates tools after the iterable is collected. The plan keeps that validation boundary and also tells V3 to publish text before completion. Flush exhaustion may delay synthesis. The streaming gate fails if the first short clause is not synthesized while the agent is still blocked.

**Failure mode:** Text waits until end-of-stream tool validation, recreating the buffer. Under Flush pressure, clauses wait until the agent completes and then speak as one finished answer.

**Correction:** Forward text events as they arrive. Apply duplicate, schema, and pending-count checks only to tool dispatch. If no Flush or character budget can accept a clause before the agent gate opens, omit or throttle that clause with a visible reason in that same interval. Delay must not extend to agent completion. Acceptance keeps the existing held-open agent gate and adds a Flush-exhausted case that finishes with omission rather than a single end flush.

### I7 — Improvement. Stage timings are not joinable

**Location:** 06 monotonic spans and `voice.usage`.

**Evidence:** Spans list capture end through final ACK, split by strategy, model, agent, device, and network. V2 already has session, turn, generation, and provider-epoch identities. The telemetry section does not require those IDs on each span. Usage rules correctly forbid summing STT seconds into tokens.

**Failure mode:** p95 exists as disconnected stage numbers, so a stale-generation or wrong-epoch sample cannot be excluded.

**Correction:** Each span and `voice.usage` row carries logical session, input turn, output generation, and provider epoch, plus unit, scope, and finality. Default telemetry stays metadata-only, with no transcript bodies, audio, or credentials.

### I8 — Improvement. Provider auth can fall into the URL

**Location:** 04 Node WebSocket header caveat; 02 “never put keys in resume handles, events or journal.”

**Evidence:** The plan says not to assume the global `WebSocket` can set `Authorization`. It does not forbid query-string credentials. Resume handles and journals are already excluded.

**Failure mode:** The transport puts the provider key in the request URL, and socket logs or AG-UI raw events retain it.

**Correction:** Use the injected header-capable transport when the platform socket cannot set headers. Credentials stay in that transport’s header factory only. Reject URL and query credentials in the session-open validator.

## Handoff check

No external request is filed or accepted. OpenPane and Crew are demonstrated at the revisions above. Any other consumer is prospective. OP-VOICE and CREW-VOICE are downstream adoption gates and do not block library coding. `DISCOVERED-CONSUMERS` blocks landing a shared break until the inventory in B9 exists. Finding B9 is the blocking correction: one owner per repository, Crew’s pin depends on Switchboard rather than OP1, and only the integrated voice-tested revision counts as the adoption pin.
