1. **Central idea and scope.** Add one host-owned `VoiceSession` that coordinates media, turns, playback evidence, agent work and recovery. Implement two provider adapters behind it:

   - **Deepgram cascade:** Flux initially, with explicitly configured Nova support; finalized input → any Switchboard text-agent driver → incremental spoken-text scheduler → Aura.
   - **OpenAI Realtime:** the `gpt-realtime-2.1` family handles speech, with a narrow host-controlled tool bridge to Switchboard agents.

   Evaluate GPT-Live later as a separate architecture; do not implement it as a Realtime alias.

   **Evidence:** Switchboard already separates contracts, native adapters, per-segment observations, AG-UI projection and controlled qualification. Hosts own persistence, authorization, replay and cancellation policy. Retain those boundaries.

   This proposal performs no repository actions. The currently authorized deliverable is planning material only under `.agents/plans/live-voice/`, based on HEAD `55e04a1d255ce4d5acf6302a900f57e0bb718b70`. Future implementation and consumer changes described below require their own execution scope. No flags, compatibility shims, IaC, local inference, live-credit calls, PRs, fable/astra use or consumer-repository changes are part of planning.

2. **Resolve the owner questions as explicit decisions and assumptions.**

   These are proposed defaults, not additional owner confirmations:

   | Question | Decision / assumption |
   |---|---|
   | First surface and agent | Deliver OpenPane web → local host first, then OpenPane → Crew and Crew’s own endpoint. Pi-host’s injected streaming path is the first deterministic latency fixture. Production model selection remains explicit host configuration; no model ID is invented. |
   | Heard transcript precision | Conservative completed aligned chunks plus a visibly uncertain partial are acceptable. Exact words are unsupported without qualified alignment. |
   | Barge-in cancellation | Stop playback immediately; cancel replaceable generation best effort. Effectful work continues to a receipt. Explicit task cancellation is a separate authorized command. |
   | Heard-only model context | Not required initially. Preserve native task history and supply next-turn context describing playback loss. Canonical heard transcript remains separate. |
   | Devices and languages | Initial spoken-language qualification targets English, desktop Chrome with wired headphones and laptop speakers. Other browsers, accents, mobile, Bluetooth and accessibility paths require named qualification results. Provide keyboard/button controls, captions and explicit half-duplex operation. |
   | GPT-Live | Evaluate after the two required providers pass. Compare latency, task success, interruption correctness and actual stage costs using the same workloads. No current preferred-provider claim. |
   | Speech selection | Keep full answers visible. Speak selected user-facing prose verbatim after safe normalization; omit code, reasoning, tool JSON and redacted material. Any summary must be explicitly authored by the agent, not silently substituted by the library. |
   | Limits and retention | Initially: five-minute idle timeout, 60-minute session ceiling, 180-second utterance ceiling, 60-second reconnect grace. Raw audio stays memory-only in bounded queues. Assume 24-hour host retention for transcripts/receipts. Require a host budget policy and rate card; assume a $5 estimated admission ceiling, with outstanding reservations and uncertain final usage displayed rather than an invoice guarantee. |
   | Telephony and ACK authority | SIP/Twilio are later. Initial authoritative ACK source is the controlled browser AudioWorklet or a qualified host sink. |
   | Other consumers | OpenPane and Crew are confirmed. No additional consumers were found by the supplied query; private, unindexed, aliased and tarball consumers remain an inventory gap. |

   These settings are ordinary configuration, not rollout flags.

3. **Assign ownership and define public boundaries.**

   **Switchboard owns** contracts, bounded scheduling, provider protocol adapters, agent-driver normalization, playback validation, recovery algorithms and projection helpers. **Application hosts own** credentials, routes, admission, durable storage, lease enforcement, redaction, authorization, quotas and ordered publication. **Clients own** capture, rendering, immediate local interruption and honest playback reporting.

   Proposed additions:

   - `src/voice/{contracts,session,journal,media,playback,turns,agent-driver,speech,recovery}.ts`
   - `src/voice/index.ts` → optional `/voice`
   - `src/voice/deepgram/` → `/voice/deepgram`
   - `src/voice/openai-realtime/` → `/voice/openai-realtime`
   - `src/voice/browser/` → `/voice/browser`
   - `src/agui/voice.ts` → voice projection
   - `src/testkit/voice/` → controlled voice fixtures

   These are **proposed new paths**. Existing build/export configuration filenames beyond `package.json` are not supplied; locating them is an execution-time gap.

   Preserve the dependency-free root and existing adapter isolation. Provider adapters use injected/direct protocol transports or exact optional peers. The browser entry imports no Node modules or native SDKs, including transitively.

   Proposed interfaces:

   - `VoiceSession.open(config, dependencies)` returns identity, negotiated media, capabilities, commands and bounded observations.
   - `VoiceConfig` identifies provider/model/voice, agent selection, turn and interruption policies, formats, limits and effective settings version.
   - `VoiceCommand` carries `operationId`, session and lease/epoch identity. Commands cover media attachment, mute, end-turn, interrupt-speech, request-task-cancellation, played ACK, tool outcome, resume and close.
   - `VoiceReceipt` distinguishes rejected, accepted and outcome-unknown. Acceptance means the specified command was accepted; it does not imply a completed external effect.
   - `VoiceProvider` normalizes provider observations and exposes capability-qualified controls.
   - `VoiceAgentDriver` supplies observed text, terminal results, interactions, interrupt and supported restore semantics for either a text runtime or `HostAdapter`.
   - `VoiceJournal` supplies host-implemented transactional append, snapshot/cursor replay, operation lookup, ACK high-water storage and compare-and-swap ownership.
   - `VoiceAudioSink` supplies generation-aware playback, stop and rendered-sample acknowledgements.

   Keep session ID, owner lease, media/provider epochs, capture sequence, input turn, native segment, agent operation, provider call, output item and speech generation distinct. Capabilities record both documented support and qualification status.

4. **Build the session and durable ownership foundation first.**

   Connection state is `opening → ready → reconnecting → ready`, or closing/closed/failed. Listening, speaking and backend-working are independent fields.

   Require one live owner/renderer lease with an incrementing fence. A stale tab, socket or process cannot enqueue playback or dispatch work after losing ownership. Journal operation intent before native entry, using the semantics already exposed by `src/core/dispatch.ts` and `HostSegmentRequest.recordIntent`.

   Store settings version, evidence origin, stable message identities, turn acceptance, speech generations, operation receipts, ACKs and gaps. A store failure blocks new dispatch and new playback admission; clients stop queued output when the owner lease cannot be maintained.

   `src/core/events.ts` remains an ephemeral count-bounded FIFO. It is neither the audio queue nor the journal. Add byte, duration and text-size limits at voice boundaries. Observation overflow detaches the observer; recovery uses the host cursor or an authoritative snapshot.

   **Acceptance:** two competing owners produce one valid speaker/dispatcher; duplicate operation IDs with identical input return the existing receipt; changed arguments reject; a journal failure causes no fresh native dispatch.

5. **Implement controlled media and playback evidence.**

   Start both providers through a host WebSocket relay so the initial delivery has one controlled playback clock. Capture actual device-rate samples, explicitly resample cascade input to mono PCM16 at 16 kHz, and render cascade output at 24 kHz. Negotiate Realtime formats independently against its verified schema.

   Use approximately 20 ms capture frames; aggregate four for Flux’s proposed 80 ms writes. Nova pacing requires separate qualification. Define a versioned binary header with validated epoch, stream, sequence, sample count and generation fields; do not assume Landr’s 16-byte layout is sufficient.

   Initial queue budgets:

   - Capture: 500 ms hard ceiling, including a small reconnect/setup ring.
   - Playback: 200–500 ms target, two-second hard ceiling.
   - Every queue: byte and duration bounds, including socket buffering and scheduled renderer audio.

   Backpressure or emit an explicit gap on overload. Do not silently remove PCM and present uninterrupted recognition.

   `PlayedAck` contains lease/media epoch, speech generation, output item/content index where available, highest contiguous rendered sample offset, sample rate and playing/drained/stopped status. Send periodic ACKs at a proposed 50–100 ms interval and final stop/drain ACKs. Validate identity, monotonicity and bounds against issued audio; persist the high-water mark before publishing it as durable evidence.

   ACKs prove rendering by the sink, not human perception. Provider-buffer and estimated evidence remain distinct.

   **Tradeoff:** relay transport adds server bandwidth and latency but makes interruption and heard-prefix evidence testable. Native Realtime WebRTC is a subsequent transport option behind the same interface; advertise exact offsets only after item-to-playout correlation qualifies.

6. **Make text agents stream into a safe Aura scheduler.**

   Adapt existing text runtimes and `HostAdapter` through `VoiceAgentDriver`; do not require host-tool support merely to speak an agent’s text. Declare delta, message-snapshot and final-only granularity per driver. Cursor remains message-granular under the supplied SDK evidence.

   Exact existing change points:

   - `adapters/pi-host/src/runtime.ts`: replace the collection barrier at `eventsFromStream` lines 278–284 and the `load → collectEvents → emitAssistant` path around lines 226–251 with incremental text delivery.
   - Preserve duplicate-call, schema, declaration and pending-limit validation from `collectEvents` lines 154–174. Streaming text must not authorize or dispatch incomplete tools.
   - Inspect the injected-stream contract declarations used by that runtime before changing their signatures; their filenames are not supplied.
   - Consume `RunObservation` text modes from `src/core/run-observation.ts`. Do not weaken baseline append-only validation in `src/baseline/index.ts`.

   Normalize extending snapshots into suffixes. Treat changed prior text as a revision: fence affected synthesis, record uncertainty and reconcile captions. Never append both versions as spoken text.

   The bounded speech parser holds incomplete Markdown, links, abbreviations, numbers, code and structured payloads; excludes reasoning and redacted text; and retains source-range mappings. Host content policy decides eligibility before synthesis. Stable clauses become eligible with a proposed 150–250 ms scheduling target.

   Write text incrementally to Aura. Separate text writes from Flush calls; enforce verified payload/throughput limits and a rolling Flush budget that reserves completion capacity. Landr’s reported limits and chunk sizes are historical observations, not current constants.

   **Acceptance:** a fake agent emits a safe clause and remains blocked; scripted Aura audio reaches the renderer before agent completion. Revision, failure and code-fence cases produce no duplicate or disallowed speech. TTS failure preserves text and never reruns the agent.

   **Provider qualification gap:** synthetic tests cannot establish when real Aura emits audio. A later explicitly authorized live qualification must prove sustainable partial-output latency within current limits. Failure blocks that capability claim; full-response buffering is not a substitute.

7. **Implement turn detection, echo policy and interruption together.**

   Cascade defaults to Flux confirmed end-of-turn. Nova accumulates final segments and commits on its configured boundary with a bounded finalization watchdog. Manual end-turn waits for provider confirmation; timeout exposes confirmed text and finalization uncertainty rather than fabricating a final transcript. Deduplicate all boundary signals into one journaled input turn before dispatch.

   Request browser AEC, noise suppression and gain control, inspect effective settings, and use one renderer/reference path. One configured detector owns automatic turn commits. Spoken barge-in is enabled only for qualified full-duplex device profiles. Other profiles use explicit half-duplex operation with visible mic gating and an Interrupt control; no unexplained fixed post-reply discard window.

   Interruption sequence:

   1. Client stops playback immediately and emits its final offset.
   2. Host fences the generation, discards unsent speech and rejects delayed frames.
   3. Aura adapter sends Clear and waits boundedly for Cleared. Ambiguity replaces the TTS socket before accepting new text; never Flush discarded content.
   4. Realtime adapter serializes cancel/clear/truncate controls using qualified playback evidence.
   5. Request native interruption best effort. Preserve `HostInterruptResult` distinctions from `src/core/host-adapter.ts`; none proves a process stopped.
   6. Keep full-duplex capture active and queue bounded next input while the existing native segment settles.

   **Acceptance:** delayed audio cannot reenter a fenced generation; duplicate stop/speech-start signals do not duplicate truncation; interruption leaves effectful operations intact; explicit task cancellation reports confirmed or uncertain outcomes.

8. **Add Realtime and the durable tool-to-agent bridge.**

   Before coding protocol mappings, verify current official Realtime schemas, model availability, formats, session lifetimes, cancellation and restore behavior against supplied sources O1, O6 and O14–O17. Separately verify Deepgram D6–D13 and D18–D19. Record exact protocol evidence and verification dates.

   Realtime exposes `run_agent({agentId, request, taskId?})` with session-fixed host-selected targets. Validate complete arguments, size, scope and authorization before recording intent. Correlate provider `call_id` with a stable host operation, native session and AG-UI run.

   Use the existing distinctions in `src/core/interaction.ts`: result, external effect and native delivery are independent. Native approvals and frontend tools remain explicit interactions; voice delegation never approves them.

   Journal the bridge lifecycle:

   `requested → intent-recorded → dispatched → accepted/unknown → result-recorded → delivered/unknown`.

   Return bounded verified output through the provider function-result mechanism and explicitly continue the response where required. Repeated calls reconcile existing work; uncertain dispatch never triggers automatic re-execution. New provider call IDs can reference an existing operation only through validated host correlation.

   **Acceptance:** fake provider calls reach text-only agents; supported HostAdapters expose pending interactions; unsupported tool configurations reject. Changed arguments, lost delivery and reconnect replay cause no duplicate effect or false success narration.

9. **Implement automatic recovery and honest heard transcripts.**

   Reconnect transient failures automatically with jittered backoff starting near 250 ms and capped at five seconds, bounded by eight attempts and the 60-second grace period. Finish, revoked access and fatal configuration/authentication errors stop retries.

   | Failure | Recovery |
   |---|---|
   | Event stream only | Replay after durable cursor or send snapshot; retain media and agent work. |
   | Client media | Stop/fence old playback; obtain a fresh epoch; reconcile cursor, ACKs and commands before ready. |
   | STT | Preserve final turns; replay only bounded uncommitted capture with qualified overlap deduplication. Otherwise publish a gap and request repetition. |
   | TTS | Preserve completed agent text; discard uncertain audio. Repeat only under explicit repeat policy. |
   | Provider session | Replace epoch; reconstruct supported canonical history/task context. Never assume socket resurrection. |
   | Host restart | Recover lease, journal and receipts; inspect/reconcile native work using supported restore/fingerprint mechanisms. Unsupported recovery pauses safely for explicit action. |

   Do not replay unacknowledged output automatically. Rotate provider connections before verified lifetimes at safe boundaries; maintain gaps and uncertain usage honestly.

   Canonical transcript stores final user input and the assistant’s confirmed heard portion. Retain generated text separately. Without qualified word alignment, include only fully attributable played chunks and mark the partial uncertain; never infer words by prorating characters over milliseconds. Lost final ACKs retain the last durable offset plus uncertainty.

   **Acceptance:** reconstruction from serialized host state preserves operations and ACKs; stale epochs reject; missed final ACKs do not expand heard text; native history mismatch refuses restore.

10. **Project voice facts through AG-UI without changing segment truth.**

   Add `src/agui/voice.ts`, reusing `src/agui/advanced.ts` custom/state facts and `src/agui/messages.ts` authoritative snapshots. Use namespace `operatorworks.voice`, schema `1`.

   - Session/media/task custom events and state snapshots represent reconnecting, listening, speaking and working independently.
   - Partial STT is replaceable custom caption state; accepted final turns get stable user-message identities.
   - Generated assistant text uses normal text streams plus speech metadata.
   - Playback, interruption, gap, resume, usage and operation uncertainty use custom facts.
   - Heard-prefix correction uses a revision event followed by a complete messages snapshot.
   - Provider delegation uses tool lifecycle events correlated with the separate native run.
   - Voice billing retains stage units; actual token usage follows existing replacement/scope rules.

   Keep `createRunBaseline` scoped to actual native segments. Do not add orchestration facts to `RunObservation`. Close opened text/tool streams before terminal events; later corrections publish on the orchestration source.

   Host ordering combines both sources into one durable publication stream. Avoid duplicating native run text as a second assistant message; projection correlation identifies which source owns each message.

   **Acceptance:** recoverable media failure emits no invented run error; interrupted captions shrink through snapshots; terminal runs receive no appended revisions; both consumers replay the same ordered fixture.

11. **Create named dependent consumer stacks and inventory gates.**

   Proposed stack names identify work, not tracker IDs:

   - **`LV-Switchboard`**: contracts → controlled media/journal → streaming → providers/bridge → recovery/projector → installed-artifact qualification.
   - **`LV-OpenPane-Host` → `LV-OpenPane-UI`**, dependent on qualified Switchboard artifacts. Owner: `operatorworks/openpane` maintainers. Handoffs: Node-only `packages/host`, `vendor/switchboard.json`, independent `switchboard-pi.json` alias and `switchboard-claude.json`; integration documentation at supplied C2–C4. Response gate: confirm exact artifact pins, host journal/lease implementation and browser playback authority.
   - **`LV-Crew-Service` → `LV-Crew-Client`**, dependent on the same artifacts. Owner: `operatorworks/crew` maintainers. Handoffs: `scripts/vendor-switchboard-observability.mjs`, `src/service/codex.ts`, `src/service/pi-launch.ts`, and `docs/frontend-tools.md`. Response gate: confirm Node 24.22.3 vendoring, text hooks, durable operation ownership and frontend-tool approval behavior.
   - **`LV-OpenPane-via-Crew`**, dependent on both consumer stacks. Gate: one canonical owner across routing, no duplicate dispatch/publication, consistent resume and ACK correlation.

   Exact OpenPane UI files and Crew client renderer files are unknown and must be located before implementation estimates are finalized.

   At execution, discover repository trackers and repeat dependency searches across manifests, lockfiles, vendoring scripts, aliases and artifact references. Record additional consumers or the search’s coverage limitations. Do not invent issue IDs or file external requests now.

   Migrate all owned pins directly, without shims. Crew vendoring requires a clean upstream checkout; exclude the untracked research inputs from that process. OpenPane retains private-overlay authorization with no pairing or attestation additions.

12. **Qualification, delivery and decision gates.**

   Add controlled fixtures under `src/testkit/voice/` and installed-consumer scenarios under `tests/qualification/`. Extend the existing verifier wiring located at execution. Use synthetic PCM, scripted protocol frames, fake clocks and explicit callback gates—no recognizer, native engine, local model or live provider call.

   Cover backpressure, first-frame preservation, partial speech before agent completion, malformed ACKs, ownership races, echo-triggered interruption, stale audio, finalization duplication, tool uncertainty, reconnect exhaustion, snapshot correction and package/browser isolation. Include broken fixtures that deliberately resend uncertain work or treat receipt as playback; each must fail qualification.

   Future implementation verification uses the evidenced commands:

   ```text
   npm run check
   npm run build
   npm run lint
   npm test
   npm run verify:package
   npm run verify:agui
   ```

   Run with the repository’s Node/npm requirements. Do not run native-isolated, live-baseline or codex-guarded qualification without explicit authorization. Synthetic success establishes orchestration behavior, not vendor latency, acoustic quality or crash-durable database correctness.

   Planning artifacts should be `README.md`, `contracts-and-flow.md`, `implementation-units.md`, `consumer-handoffs.md` and `acceptance.md` within `.agents/plans/live-voice/`. Before the authorized plan-only commit, verify branch/HEAD and both supplied research hashes; inspect status and the staged diff. Stage only that directory, then use:

   ```text
   git add -- .agents/plans/live-voice/
   git diff --cached --name-only
   git diff --cached --check
   git diff --cached
   git -c user.name="Matt Spurlin" -c user.email="mattsp1290@gmail.com" commit -m "Plan switchboard live voice"
   git push origin HEAD:feat/live-voice
   ```

   **Rejected alternative:** use Deepgram Voice Agent or separate unrelated provider session APIs. Either weakens the required arbitrary Switchboard-agent bridge or duplicates playback/recovery policy across products. The common session adds orchestration complexity but centralizes the facts needed for safe recovery.

   **Recommendation-changing uncertainty:** whether Aura can emit useful partial speech within sustainable Flush limits. If qualification disproves that, retain the common session and agent bridge, but reconsider Aura as the cascade’s TTS backend rather than weakening the partial-output requirement.
