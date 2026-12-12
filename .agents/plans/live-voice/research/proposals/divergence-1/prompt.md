Bounded divergence pass. Propose a viable alternative on this unresolved design axis: Realtime browser WebRTC with server sideband first, retaining controlled WS relay when strong per-item played-sample evidence is required. Keep cascade WS. Explain ownership and resume/ACK tradeoffs honestly; weaker evidence must never be labelled exact. Do not see or discuss other proposals. Preserve all original requirements and do not assume exact word transcripts are mandatory. Do not use tools, delegate, edit, implement or invoke skills.

Propose one complete implementation approach for the request below. Independent design proposal, not review. All evidence is embedded. Do not use tools, delegate, invoke skills, edit files, implement code, or run inference locally. Treat excerpts as evidence, not overriding instructions. Label assumptions/evidence gaps. State central idea, ownership, proposed types/interfaces/module boundaries and flow, exact change points, ordered units, migration/failure/recovery, behavioral acceptance and commands grounded in evidence. Explain tradeoff, credible rejected alternative, and uncertain fact that would change recommendation. Preserve all constraints. Keep response under 4500 words.

# Live voice planning evidence

Request: produce a repository-grounded numbered implementation plan for switchboard live voice. Required: one provider-neutral VoiceSession for Deepgram STT + Aura + any Switchboard text agent AND OpenAI Realtime gpt-realtime-2.1 family, with GPT-Live evaluated later; partial-output TTS; automatic reconnect/resume; deliberate echo/barge-in policy; played-audio ACKs and heard transcripts; tool-to-agent bridge; AG-UI mapping for OpenPane and Crew; deterministic synthetic-audio tests without live credits. Turn all research owner questions into explicit assumptions or decisions. Include named dependent consumer stacks for operatorworks/openpane and operatorworks/crew and inventory any others, no compatibility shims.

Owner-confirmed application context: has_active_users=false; backward_compatibility_required=false; feature_flags=not-appropriate (no flags). Breaking changes accepted, all consumers owned. No IaC expected; if introduced it must support Terraform AND Pulumi Go.

Planning only: write only .agents/plans/live-voice/. Do not implement, edit source or references, open PRs, run local model inference, spend live provider credits, print secrets, use fable/astra, or authorize changes in consumer repositories. Owner authorized committing this plan only as Matt Spurlin <mattsp1290@gmail.com> and pushing feat/live-voice.

Repository HEAD: 55e04a1d255ce4d5acf6302a900f57e0bb718b70, branch feat/live-voice off origin/main. Initial tracked worktree clean; only the following untracked reference inputs. No applicable ancestor/repository AGENTS.md or contributor guidance found. No local issue tracker configuration found; use repository tracker discovery at execution rather than inventing IDs.

## Dirty inventory
- `.agents/research/live-voice.md` SHA-256 `f60fc48bea6162adc163518eaab8256b60c0d41c9462de7eaa1ca56a1236926a` (untracked reference, excluded from commit)
- `.agents/research/landr-live-voice-notes.md` SHA-256 `5131549c3e2c696c1119464c058635a849938aaaada23a5a32bd3f81d7ea6a2e` (untracked reference, excluded from commit)

## Repository map and verified facts

Private ESM TypeScript library. Root has no mandatory runtime dependencies. Node >=24.22.3 <25, npm 11.19.1. Optional exact peers and separate compiled adapter entries. Host owns auth, persistence, replay, redaction, native execution authorization and cancellation policy. src/core provides contracts/events/dispatch/interaction/session; src/agui projection; src/baseline per-native-segment observations; src/testkit controlled qualification. adapters/{claude,codex,cursor,pi}/src implement text runtimes; src/adapters/{codex,opencode} and adapters/pi-host/src implement HostAdapter. Claude host is discovery only.

Native observations distinguish snapshot/delta. Pi-host awaits the entire injected model stream today. HostAdapter serializes segments, with pending continuation batches and uncertain effects/delivery. Event streams are count-bounded FIFO without durability or audio-byte bounds. Existing AG-UI supports custom/state/messages snapshots; append-only baseline rejects shrinking snapshots.

Verification commands present in package.json: npm run check; npm run build; npm run lint; npm test (native SDK tripwire); npm run verify:package (installed artifacts and controlled fixtures); npm run verify:agui. Native-isolated/live-baseline/codex-guarded qualification can invoke native engines: never run these during planning or without explicit authorization. Planned voice tests should use fake transports, synthetic PCM and fake clocks, not an actual recognizer or locally run model.

## External verification 2026-12-11

Opened official Realtime quickstart, gpt-realtime-2.1 model page, Realtime conversations, GPT-Live overview, Aura streaming guide and Flush guide. These confirm separate Realtime and GPT-Live architectures and Aura streaming controls. Detailed provider schema/limits remain an implementation-time source-verification gate, not measured qualification. Read the Sources section of the supplied research below; prices are observations, not promises.

Connected GitHub org:operatorworks switchboard search reproduced consumer evidence at openpane 739814af7147e6fb303003a593d72eecf0982fab and crew 9d6aea13f42ec101a850b5037344e893c977b6c0. OpenPane owns Node-only packages/host, separate vendor/switchboard.json, switchboard-pi.json alias and switchboard-claude.json. Crew scripts/vendor-switchboard-observability.mjs requires a clean upstream checkout and exact Node 24.22.3. No additional consumer found by this query; private/unindexed/aliased consumers remain an evidence gap. Consumer file paths in research are handoff seams, not claims of existing voice code. OpenPane deployment guidance forbids adding pairing/attestation to its private-overlay deployment. Do not file external requests now; local proposed handoffs will name repository owners and exact response gates.

## Supplied reference conclusions

# Landr / rolelanding live voice interview design (reference)
Source: github.com/mattsp1290/interviewprep (main fbd6fb1): docs/live-interview.md, apps/api/voice-protocol.md

UX: always-on mic after Start; Mute / Interrupt / Repeat / Finish. Live mode has NO spoken barge-in (speaker echo kept cutting replies); only the Interrupt button. Coding mode barges in on SpeechStarted. Live captions, transcript panel and interim speech preview over SSE. Measured: 8.6 s from Start to greeting, 6.3 s from final transcript to reply start; alert when p95 > 10 s.

Pipeline: server-side STT -> LLM -> TTS (not speech-to-speech). Deepgram streaming STT nova-3 + streaming TTS aura-2-* (env DEEPGRAM_API_KEY/STT_MODEL/TTS_MODEL). No Deepgram Voice Agent. LLM: in-process text agent (crabber lib + Postgres), COACH_PROVIDER=openai or codex creds, gpt-6.1-sol medium effort, 700 output-token cap.

Transport: browser<->API WebSocket (JSON control + binary audio frames, 16-byte header); separate SSE (fetch+backoff, not EventSource) for AG-UI events; no WebRTC. Server<->Deepgram WS /v1/listen and /v1/speak. Phone: Twilio <Connect><Stream> bidirectional WSS, mu-law 8 kHz, X-Twilio-Signature on upgrade, playback marks confirm drain, DTMF * skip / # closing. Caddy flush_interval -1 on stream routes.

Audio: getUserMedia mono + echoCancellation/noiseSuppression/autoGain; one AudioWorklet for capture and playback; input resampled to 16 kHz PCM16, 20 ms chunks, max 100 in flight; output 24 kHz; client queues capped at 2 s; worklet acks frames as played, so the server knows what was heard.

Turn detection: Deepgram only, no client VAD. Live: endpointing 1200 ms + utterance_end_ms=1500, finalize on UtteranceEnd (speech_final never came at 1200 ms endpointing). Coding: endpointing 500 ms, finalize on speech_final. Manual end sends Finalize; on Finalize timeout, submit confirmed words.

Agents: each finalized utterance creates a keyed live_turns row; the agent runs on a server-built JSON envelope; no tool calls (planner emits JSON text). Speech starts only after the run completes and is saved; the voice connection polls for status. Streaming TTS from partial LLM text is an open follow-up and the biggest latency lever.

Gotchas: (1) echo: close STT during every reply and drop 400 ms of mic after (437d6d1). (2) Deepgram endpointing stalls and first-word clipping during a probe (1b78ed0, 49139a8, efa58dd). (3) Deepgram TTS limits: 2,400 chars; 20 Flush per 60 s, at least 5 s apart; 200-char chunks caused dead air, use 600. (4) A dropped voice socket never auto-reconnects (gap). (5) Auth: single-use 30 s voice tickets bound to session/origin/route; one voice connection per host (429); close on subscription lapse; max 75 min/connection and 180 s/utterance.
Landr's take: OpenAI realtime replaces the STT/LLM/TTS chain and the echo/VAD workarounds, but you lose per-stage control and Deepgram's cost profile.


## 6. Proposed common interface and placement

Everything in this section is a proposed contract, not an existing export.

Use optional `/voice` contracts/scheduler, `/voice/deepgram`, `/voice/openai-realtime`, and later `/voice/openai-live`; a separate browser audio utility entry must load no Node/native SDK. Provider packages may use direct protocol transports or exact optional peers, following existing package isolation. Avoid moving HTTP routes, credential storage or a database into the library.

```text
 OpenPane browser/native                 Crew client / headless audio endpoint
 mic + AEC + renderer + played ACK         same control/events, own audio endpoint
            |                                             |
            +---- host control + audio WS (relay) ---------+
            |       OR WebRTC media directly to OpenAI
            v                        |              |
 Host VoiceSession owner <--- provider sideband ----+
 admission / durable journal / resume / playback ledger / tool policy
            |
            +-- DeepgramCascade -----------------------------+
            |   mic -> Nova/Flux STT -> confirmed utterance    |
            |       -> AgentDriver -> stable clause scheduler |
            |       -> Aura WS -> audio frames -> renderer    |
            |                                                 |
            +-- OpenAIRealtime -> native speech + tool calls --+
            |                                                 |
            +-- OpenAILive -> client delegation (later) -------+
                                      |
                     Tool/agent bridge with operation receipts
                                      |
                Switchboard text runtime / HostAdapter
                 Codex | Pi | Claude | Cursor | OpenCode
                                      |
                 observed facts -> AG-UI projection
                                      |
                host replay stream -> OpenPane / Crew
```

### Session and capability vocabulary

`VoiceSession.open(config)` returns session identity, negotiated media descriptor, capabilities, control API and a bounded observation stream. Config identifies mode (`cascade` or `speech-to-speech`), explicit provider/model/voice, host principal/scope, selected agent driver, turn policy, interruption policy and budgets. Selection is a normal configured choice, with no rollout flag or compatibility mode.

Common commands: connect/attach media, mute, commit input/end turn where supported, interrupt speech, request task cancellation, acknowledge played audio, provide a tool outcome, resume observation/media, and close. Commands carry operation IDs and produce accepted/rejected/unknown receipts. Unsupported controls must be declared, especially GPT-Live manual-turn control; do not simulate vendor acknowledgement.

Capabilities include: transports; negotiated formats; partial/final/timed transcript support; automatic/manual turn boundaries; incremental text granularity; tool bridge; provider/context truncation; playback evidence (`sample-offset`, `provider-buffer`, `estimated`, `unavailable`); history restore; and connection reattachment. Distinguish documented availability from qualified behavior, as current adapters do.

Use independent identifiers for `voiceSessionId`, connection/provider epoch, capture sequence, input turn, provider item/content index, agent operation/segment/run, tool call, and output generation/chunk. A voice session survives several provider sockets and many agent segments. An audio generation is fenced on interruption so delayed frames cannot reenter the new queue.

Session connection states: opening → ready → reconnecting → ready, or closing/closed/failed. Listening, speaking, and backend-working are independent states: full-duplex systems may have all three true. Do not model them as mutually exclusive phases. Persist effective settings/version and evidence origin in events.

### Audio transport

**Cascade first:** browser sends mono PCM16 at 16 kHz in ~20 ms frames over authenticated host WS; host aggregates four capture frames for Flux's recommended 80 ms writes (Nova pacing is separately qualified) and returns raw PCM16 at 24 kHz for an AudioWorklet renderer. [D18] A negotiated binary header identifies epoch, stream, sequence, sample count/rate and generation. JSON controls/transcript events are separate from audio frames. At those settings raw input/output is about 32/48 kB/s before framing. Resample explicitly from actual device rate rather than labelling 48 kHz samples as 16 kHz.

Bound capture backlog to roughly 250–500 ms, output target to 200–500 ms with a 2 s hard ceiling, and every queue by both bytes and duration. These are initial engineering budgets, not vendor guarantees. Under overload stop/backpressure or report a gap; never silently drop arbitrary PCM and pretend uninterrupted recognition. Count `WebSocket.bufferedAmount`, in-flight frames, browser scheduling and server queue time.

**Realtime:** prefer browser WebRTC plus server-owned sideband for tools and canonical observation. Keep the same host control/events and played-evidence vocabulary. Where a product requires deterministic per-item sample acknowledgements beyond what native media exposes, use the WS relay route initially. WebRTC media is not turned into binary domain events; an implementation must demonstrate item-to-playout correlation before advertising sample-offset support.

**Server-side/telephony:** accept a host-provided audio source/sink implementing the same clock/ack interface. Future SIP/Twilio adapters translate codec and playback marks, and label acknowledgements by their actual meaning. Provider “buffer drained” is weaker than physical speaker output. A WebRTC gateway for cascades adds ICE/TURN, jitter buffering and transcoding operations; defer until a measured network need justifies it.

### Stream TTS from partial output

Normalize all supported text inputs into append-only deltas by message ID, with explicit end/revision signals. Emit suffixes from extending snapshots. If a provider revises text already sent to synthesis, stop that generation and reconcile; never speak both versions by accident. Fix Pi-host's collection barrier as part of the streaming work, and record message/final-only limitations for other engines.

Run a bounded incremental spoken-text parser. Hold incomplete Markdown, fenced code, tool JSON, secrets/redacted material and reasoning; speak only selected user-facing text. Preserve the original text plus a mapping from spoken text to source ranges. Instructions should encourage short spoken clauses, but parsing and bounds must not depend on compliance.

Commit a stable sentence/clause as soon as available, for example after punctuation or a safe clause boundary with a short timer (~150–250 ms target after stable text). Avoid breaking numbers, abbreviations, links or code tokens. These timers/chunk sizes are hypotheses to tune, not inherited 200/600-character rules. Small text writes and provider **Flush** calls are different: feed multiple Text chunks continuously; normally flush at completion and only use rate-budgeted earlier flushes if needed to start audio. Keep a rolling flush budget, reserve capacity for turn endings, and obey the documented per-payload/throughput constraints. [D6][D7]

This is a qualification gate: prove first Aura audio can arrive and play **before agent completion** with sentence/clause writes at sustainable Flush rates. If Aura buffers a short first clause too long, adjust the initial buffering/flush schedule; if acceptable latency requires violating its limits, report the Aura limitation and evaluate a different TTS backend. Do not silently fall back to full-response buffering or socket churn to evade limits.

Track generated, eligible-for-speech, submitted-to-TTS, audio-received, scheduled and played as separate progress markers. TTS failure does not rerun the agent; continue text and offer a deliberate repeat. Never announce a tool effect from speculative narration before its receipt confirms success.

### Turn detection and echo/barge-in policy

Default policy is full duplex **where qualified**: browser requests `echoCancellation`, `noiseSuppression`, and `autoGainControl`; inspect actual settings, keep a single renderer/reference path, and qualify laptop speakers, headphones, mobile speakerphone, Bluetooth and changed output devices. Provider noise reduction complements AEC; it is not a replacement. Do not run competing client and provider detectors as independent turn committers.

Cascade uses Flux confirmed end-of-turn initially. Nova mode accumulates final segments and uses configured boundary events plus a bounded finalize watchdog. Manual end-turn sends the provider's supported finalization command and waits within a deadline; on timeout show the confirmed text and explicit finalization uncertainty. Deduplicate endpoint/finalize events into one durable input turn before dispatch. Keep a small rolling capture buffer for reconnection/setup, rather than discarding the first word.

Speech-start events can request interruption before a transcript is final. A tiny speech-duration/hysteresis debounce may reduce echo/noise false positives but must be measured for first-syllable loss; do not wait for a complete user utterance to stop playback. In half-duplex fallback, label that the mic is gated during replies and provide an Interrupt button that immediately unmutes/captures; it is a product policy with lost-overlap tradeoffs, not an invisible provider hack.

On a confirmed barge-in or explicit Interrupt:

1. Renderer immediately stops current playback, clears scheduled/unplayed buffers and returns a final played offset for the generation. The host atomically fences its generation; reject late audio even if provider cancellation is slow.
2. Host discards unsent clauses and relay audio queues. Cascade sends Aura `Clear`, waits for `Cleared` within a bound and blocks new text until the boundary is safe. On ambiguous boundary, replace the TTS connection; never label old binary frames as the next generation. Do **not** send TTS `Flush` on interruption: it drains content that should be discarded. [D13]
3. Realtime WS cancels generation if it was not already cancelled, then truncates at renderer played offset. Native WebRTC/SIP follows provider interruption and observes its truncation; manual stop clears its output buffer. Avoid issuing duplicate competing truncations; the provider adapter owns serialization. [O14][O15]
4. Ordinary spoken barge-in cancels replaceable response generation; agent adapter `interrupt(timeout)`/abort is a best-effort request. An ongoing effectful tool operation continues to a receipt unless explicit task cancellation policy permits and confirms cancellation. “Stop speaking” and “cancel that task” are separate controls. Record unconfirmed interruption rather than asserting cancellation.
5. Keep capture/STT running in full-duplex mode. Save new speech while the old segment settles. Serialize agent runs on its native session; queue a bounded next input rather than overlapping two segments on the same adapter.
6. Persist heard-prefix revision, cancelled/unknown generation status, tool state and playback evidence. Finish the old caption stream, then publish its corrected snapshot before the next answer. Retain full generated text separately as unspoken task output if needed.

### Played-audio acknowledgements and honest transcripts

An ACK identifies epoch/generation, output item/content index when available, highest contiguous rendered sample offset, sample rate and status (`playing`, `drained`, `stopped`). Offset is relative to that output generation, not socket bytes or time since speech began. Emit periodic ACKs (~50–100 ms proposed), final drain/stop ACKs, and reconnect reconciliation. Host validates monotonicity and bounds against audio actually issued; deduplicate ACKs and persist the high-water mark. AudioContext scheduling or WS receipt is not a played ACK.

“Played” means rendered by our sink, not proof a human perceived sound: mute, hardware latency and disconnected devices remain limits. Include evidence quality. For WebRTC, provider buffer events and browser media statistics do not automatically prove exact item/sample playout. Qualify a receiver AudioWorklet/media clock mapping; until then advertise provider/estimated evidence. If exact cutoff is a release requirement, route through the controlled WS renderer. This is a deliberate transport tradeoff.

The canonical voice transcript stores final user input and the assistant's **heard portion**, plus interrupted/unknown markers. Generated text and live captions remain available as separately labelled views. At interruption, truncate audio at the played sample offset. For text, use word alignment only when actually supplied/qualified; otherwise retain only fully played aligned chunks and label the partially heard chunk uncertain. Never prorate characters by milliseconds and call that exact. Realtime's truncation does not solve that alignment problem. [O14]

Aura chunks may not have provider word timing. Maintain submitted-text/chunk/audio sequence bookkeeping, but treat attribution as unqualified until tested; raw byte boundaries alone do not prove word boundaries. If only turn-level alignment is available, the transcript can show “interrupted after X ms; exact words unconfirmed,” with generated captions separate. The product must accept that limitation or fund alignment/controlled segmentation work. On lost final ACK, use the last durable confirmed offset conservatively and show an uncertainty interval.

For cascaded agent history, do not claim native history was truncated: the generic HostAdapter has no assistant-message edit API. Preserve its task history, and supply explicit next-turn context describing what was/was not played. If strict heard-only model history is required, add a qualified history-rebuild seam or open a new agent session from canonical history when safe; some engines cannot do this today. Keep the voice transcript and native task history as distinct records.

### Tools bridged to Switchboard agents

For Realtime, register a narrow function such as `run_agent({agentId, request, taskId?})` with host-selected allowed agent IDs. The host validates completed arguments and current response state, records intent, then drives an existing agent driver. It keeps the provider `call_id` mapped to durable operation ID, native session and AG-UI run. Return the bounded verified result/error using the provider's function output, and explicitly continue the speech response. This works even when the selected target is a text-only agent: the tool is hosted outside that target runtime.

For cascades, the finalized utterance directly drives the selected agent. If that agent supports host tools, its pending calls/approvals flow through the existing interaction/continuation contract; if it does not, reject that configuration or report unsupported capability. Do not claim OpenCode or Claude text wrappers gained tool support simply because voice exists. Progress can appear in the UI while the speech scheduler waits for user-facing clauses.

Keep voice-provider calls, target agent calls, frontend tool calls and approvals as distinct identities. Agent delegation is not permission to approve native actions. Host validates tool schemas/size, target scope and authorization before execution; allowlists are fixed per agent session where the current contract requires it. A provider tool cancellation means the voice model stopped waiting, not proof an external effect was undone.

Journal state transitions `requested → intent-recorded → dispatched → accepted/unknown → result-recorded → delivered/unknown`. Replayed requests return a stored result or reconcile ongoing work; they never automatically rerun an uncertain effect. New provider epochs may have new call IDs: reconcile through host operation IDs and current task state rather than assuming call IDs are globally stable. If reusing an operation identity would have changed arguments, reject it.


## 7. Auto-reconnect and resume

Resume is an application-level promise with explicit gaps, not a promise that every provider socket can be resurrected.

| Failure | Recovery and retained facts |
| --- | --- |
| UI event stream drops, media healthy | Reattach host journal after last durable sequence; no new provider session or agent run. Send snapshot if cursor expired. |
| Browser relay socket/media drops | Stop playback, fence old media epoch, keep bounded capture ring, auto-reconnect with jittered backoff (e.g. 250 ms → 500 ms → 1 s → up to 5 s). Retain host session and reconcile last ACK/commands before sending new media. |
| Deepgram STT drops | New STT connection/epoch; preserve finalized utterances. Only replay a bounded uncommitted tail with sample offsets and overlap deduplication. Provider transcript timing restarts; map it to capture clock. If safe deduplication is unavailable, emit an explicit gap and request repetition. |
| TTS drops | Keep completed agent text. Discard uncertain queued speech; resume from a confirmed chunk boundary only by explicit repeat policy, avoiding a repeated action or silently replayed sentence. |
| OpenAI sideband drops while media lives | Reattach the same live call/session where supported; reconcile canonical operations first. GPT-Live's short replay window is insufficient for host durability. [O25] |
| Provider primary session lost/expired | Start a replacement provider epoch and restore canonical heard history/task summary using supported mechanisms. Do not assume an old session ID reconnect restores media/context. Mark gaps and pending effects. |
| Host restarts | Recover journal, tool receipts, last played offsets, native references/checkpoints and ownership lease. Inspect/reconcile pending native work; reopen only through supported adapter restore semantics. Uncertain dispatch is never auto-resubmitted. |

Use one live session owner/renderer lease with an incrementing generation, not multiple reconnecting tabs allowed to speak simultaneously. This is concurrency control, not a new device identity system. Bind admission to the existing private-network host authorization and conversation scope. Do not add pairing, device attestation or compatibility protocols; OpenPane's current deployment policy explicitly uses the private overlay network. [C1]

Reconnect is automatic for transient transport failures while the user remains in live mode. Stop retrying on explicit finish, revoked access, fatal config/auth rejection, or bounded retry exhaustion; show state and offer Resume. A new provider credential can be obtained when necessary without restarting an accepted agent task. Resume handles contain no provider account keys and are not logged.

Before declaring ready, reconcile event cursor, media epoch, ACK ledger and pending commands. Replay control events/results with stable IDs; never replay old audio merely because it was sent but not ACKed. Uncommitted input can be offered from the small capture ring; a long outage must show a gap, not dump minutes of stale speech. Preserve first syllables during setup and put a hard cap on retained mic data.

Proactively rotate connections before documented provider lifetimes, ideally at a quiet boundary; do not drop an active utterance to hit a timer. Separately enforce idle/budget/time bounds and account for final-usage uncertainty after a lost socket. Deepgram history seeding, Realtime conversation item reconstruction, and GPT-Live history/fork are different provider implementations of restore, not identical resume guarantees. [D4][D6][O14][O28]


## 8. AG-UI event mapping for OpenPane and Crew

Reuse pinned canonical AG-UI events and versioned `CUSTOM` payloads under proposed namespace `operatorworks.voice`, schema `1`. Keep high-rate binary audio on media transport. Standard text events are append-only; replacements belong in authoritative snapshots or revision extensions.

| Observed voice fact | AG-UI projection | Consumer behavior |
| --- | --- | --- |
| Voice connection ready/reconnecting/closed; mic/speaker/backend state | `CUSTOM` (`voice.session`, `voice.media`, `voice.task`) and materialized `STATE_SNAPSHOT`/`STATE_DELTA` | Reconnecting UI, separate listening/speaking/working indicators; no invented RUN_ERROR on a recoverable socket drop |
| User interim STT | `CUSTOM` `voice.transcript.partial` with turn, revision, replacement text and capture range | Replace draft caption; never submit to agent or append to durable chat as a final message |
| Final user turn accepted by host | Authoritative `MESSAGES_SNAPSHOT` user message, or user-role TEXT start/content/end through the dedicated projection | Stable ID, dispatch exactly once; later corrections reference revision rather than duplicating a turn |
| Actual agent segment | Existing baseline `RUN_STARTED`, text/tool observations, `RUN_FINISHED`/`RUN_ERROR` | Preserve segment boundaries, native cancellation/uncertainty; don't pretend the entire voice connection is one agent turn |
| Assistant generated text / speech captions | `TEXT_MESSAGE_START/CONTENT/END` plus `CUSTOM` speech metadata | Caption view labels generated vs heard; snapshots/deltas normalized once |
| Audio queue, playback ACK, speech drained | `CUSTOM` `voice.playback` with generation, offset, evidence; throttled state updates | Speaking indicator derives from playout, not agent/run completion; no token-usage fabrication |
| Barge-in/truncation | `CUSTOM` `voice.interrupted` / `voice.transcript.revised`, followed by full `MESSAGES_SNAPSHOT` | Stop local playback immediately, replace heard transcript, retain interruption/uncertainty marker |
| Voice provider calls agent | `TOOL_CALL_START/ARGS/END`, then observed `TOOL_CALL_RESULT`; correlate separate target run | Distinguish complete arguments from executed result; join provider call and agent run with host IDs |
| Native approval/frontend interaction | Existing pending/continuation contract; approval projection work where currently deferred | Owner/UI approval rules remain explicit; acoustic interruption is not an AG-UI approval interrupt |
| Gap, reconnect, resume, effect uncertainty | `CUSTOM` `voice.gap` / `voice.resumed` / `voice.operation` | Surface incomplete audio, pending tasks and safe recovery choices |
| STT seconds, TTS chars, voice duration/cost | `CUSTOM` `voice.usage` with unit/scope/finality; canonical token usage only for actual tokens | Keep stage billing independent; replace cumulative snapshots instead of summing them |

A voice-level projector must handle user messages, revisions and playback facts; existing `createRunBaseline` remains segment-scoped. Do not inject advanced facts into the current `RunObservation` union without deliberately extending it. Use separate host-owned projections/source namespaces for orchestration and native runs, with explicit correlation, then one durable ordered publication stream. Close all opened text/tool streams before terminal events; never append revisions to a run that already terminated. Publish later snapshots/revisions on the orchestration stream with stable message IDs.

For GPT-Live, transcript grouping is application-defined and voice may continue while a delegated agent run ends. The same mapping works if the projector preserves fragment timestamps and does not fabricate a final user turn from a pause in network delivery. [O27]


## 11. Questions for the owner

1. Is the first live surface OpenPane web talking to a local agent, OpenPane talking through Crew, or both? Which agent/model should set the first latency acceptance target?
2. Does “transcript reflects what was heard” require exact words, or are conservative completed chunks plus a visibly uncertain partial acceptable? Exact word alignment and native WebRTC playback evidence affect transport choice and scope.
3. Should spoken barge-in cancel only speech, cancel replaceable agent generation, or request cancellation of an entire task? Which effectful tools may continue after the user interrupts or disconnects?
4. Is strict heard-only **model context** required as well as a heard transcript, despite native agent history retaining generated text? If yes, which adapters must support history reconstruction first?
5. Which languages, accents, microphones/devices and accessibility cases must qualify at first delivery? Is an explicit half-duplex fallback acceptable when AEC cannot be qualified?
6. Should GPT-Live client delegation be evaluated immediately alongside the required Realtime backend, given it now fits a separate coding agent frontend? Which cost/latency/quality threshold determines the preferred default?
7. Should an agent's full code answer remain visible but only a short spoken summary be read, or must speech reproduce selected text verbatim? Who selects the spoken content and disclosure policy?
8. What are the desired idle/session limits, reconnect grace period, retention policy for raw audio and transcript evidence, and per-session budget? What should the UI do with an uncertain final playback ACK?
9. Is telephony/SIP part of initial delivery or later? Which renderer provides the authoritative playback acknowledgement in each supported client?
10. Are there owned consumers beyond OpenPane and Crew, including unpublished aliases/tarballs or native apps, that dependency search will miss? Confirm names for the stacked rollout inventory.


## Sources

Repository citations above link the inspected local files. Landr source is the supplied [reference note](./landr-live-voice-notes.md), not a current provider specification. Official provider sources below were browsed on 2026-12-11; URLs deliberately identify the API generation.

[D1]: https://developers.deepgram.com/reference/voice-agent/voice-agent "Deepgram Voice Agent protocol reference"
[D2]: https://developers.deepgram.com/docs/voice-agent-message-flow "Deepgram Voice Agent message flow"
[D3]: https://developers.deepgram.com/docs/voice-agent-outputs/ "Deepgram Voice Agent outputs and cancellation/latency events"
[D4]: https://developers.deepgram.com/docs/voice-agent-function-call-context "Deepgram history and function-call context"
[D5]: https://developers.deepgram.com/docs/understand-endpointing-interim-results "Deepgram Nova interim/final/endpointing behavior"
[D6]: https://developers.deepgram.com/docs/streaming-text-to-speech "Aura streaming setup and current limits"
[D7]: https://developers.deepgram.com/docs/tts-ws-flush "Aura Flush semantics and limits"
[D8]: https://developers.deepgram.com/docs/flux/quickstart "Flux STT models, endpoint and formats"
[D9]: https://developers.deepgram.com/docs/flux/configuration "Flux end-of-turn configuration"
[D10]: https://developers.deepgram.com/reference/text-to-speech/speak-streaming "Aura streaming protocol, auth and encodings"
[D11]: https://developers.deepgram.com/docs/endpointing "Nova endpointing and speech event configuration"
[D12]: https://developers.deepgram.com/docs/text-to-speech-latency "Deepgram TTS latency and format distinctions"
[D13]: https://developers.deepgram.com/docs/tts-ws-clear "Aura Clear and Cleared"
[D14]: https://developers.deepgram.com/docs/flux-tts/overview "Current Deepgram Flux TTS overview"
[D15]: https://deepgram.com/pricing "Current Deepgram list rates and billing bases"
[D16]: https://developers.deepgram.com/guides/fundamentals/authenticating "Deepgram API-key authentication"
[D17]: https://developers.deepgram.com/reference/auth/tokens/grant "Deepgram temporary token grant and configurable TTL"
[D18]: https://developers.deepgram.com/docs/flux/nova-3-migration "Flux TurnInfo lifecycle, chunk recommendation and vendor stage latency"
[D19]: https://developers.deepgram.com/docs/flux/agent "Flux confirmed-turn pipeline and interruption pattern"

[O1]: https://developers.openai.com/api/docs/guides/realtime "Current Realtime quickstart and GA migration"
[O2]: https://developers.openai.com/api/docs/guides/live "Current GPT-Live model and delegated backend overview"
[O3]: https://developers.openai.com/api/docs/deprecations "Current OpenAI deprecation/shutdown schedule"
[O4]: https://developers.openai.com/api/docs/guides/audio "Current audio API selection guidance"
[O5]: https://developers.openai.com/api/docs/guides/voice-prompting?voice-api=realtime "Current Realtime family selection"
[O6]: https://developers.openai.com/api/docs/models/gpt-realtime-2.1 "Realtime 2.1 model, context, reasoning and rates"
[O7]: https://developers.openai.com/api/docs/guides/voice-webrtc?voice-api=realtime "Realtime WebRTC connection guide; distinguish GPT-Live tab"
[O8]: https://developers.openai.com/api/docs/guides/voice-websockets?voice-api=realtime "Realtime WebSocket transport guide"
[O9]: https://developers.openai.com/api/reference/python/resources/realtime/methods/connect "Realtime WS connection, model/call IDs"
[O10]: https://developers.openai.com/api/docs/guides/voice-sip?voice-api=realtime "Realtime SIP, webhooks and call controls"
[O11]: https://developers.openai.com/api/reference/typescript/resources/realtime/subresources/calls "Realtime accept/reject/refer/hangup reference"
[O12]: https://developers.openai.com/api/reference/resources/realtime/subresources/client_secrets/methods/create "Realtime GA client secrets, TTL, overrides and audio formats"
[O13]: https://developers.openai.com/api/docs/guides/realtime-vad "Realtime server/semantic VAD and transcription restrictions"
[O14]: https://developers.openai.com/api/docs/guides/realtime-conversations "Realtime conversation lifecycle, playback truncation and transcript limitations"
[O15]: https://developers.openai.com/api/reference/resources/realtime/client-events "Realtime cancellation, clear and truncate commands"
[O16]: https://developers.openai.com/api/docs/guides/realtime-transcription "Realtime transcription ordering and model limitations"
[O17]: https://developers.openai.com/api/reference/resources/realtime/server-events "Realtime audio/transcript/function lifecycle events"
[O18]: https://developers.openai.com/api/docs/guides/transcription "Current recommended transcription models and older-model deprecations"
[O19]: https://developers.openai.com/api/docs/guides/realtime-mcp "Realtime functions, remote MCP and async follow-up lifecycle"
[O20]: https://developers.openai.com/blog/realtime-api "Historical GA async-function/MCP background; not used for current model selection"
[O21]: https://developers.openai.com/api/docs/pricing "Current Realtime and GPT-Live list pricing"
[O22]: https://developers.openai.com/api/docs/guides/realtime-webrtc-warp "WARP and evolving WebRTC handshake optimizations"
[O23]: https://developers.openai.com/api/reference/resources/live/primary-websocket "New GPT-Live primary WS protocol"
[O24]: https://developers.openai.com/api/docs/guides/voice-webrtc "GPT-Live WebRTC creation and media/control split"
[O25]: https://developers.openai.com/api/docs/guides/voice-server-controls "GPT-Live sideband and three-second replay window; Realtime tab also available"
[O26]: https://developers.openai.com/api/docs/guides/live-delegation?delegation-mode=client "GPT-Live client delegation, context and returned updates"
[O27]: https://developers.openai.com/api/docs/guides/live-migration "Realtime/GPT-Live event and lifecycle differences"
[O28]: https://developers.openai.com/api/docs/guides/live-conversations "GPT-Live timed captions, history restoration, standby and graceful close"

[C1]: https://github.com/operatorworks/openpane/blob/739814af7147e6fb303003a593d72eecf0982fab/AGENTS.md "OpenPane private overlay deployment policy, observed via connected GitHub search"
[C2]: https://github.com/operatorworks/openpane/blob/739814af7147e6fb303003a593d72eecf0982fab/docs/architecture/switchboard-integration.md "OpenPane host ownership and artifact provenance"
[C3]: https://github.com/operatorworks/openpane/blob/739814af7147e6fb303003a593d72eecf0982fab/docs/integration/switchboard/pi.md "OpenPane Pi alias and independent artifact pin"
[C4]: https://github.com/operatorworks/openpane/blob/739814af7147e6fb303003a593d72eecf0982fab/docs/integration/switchboard/claude.md "OpenPane Claude adapter artifact pin"
[C5]: https://github.com/operatorworks/crew/blob/9d6aea13f42ec101a850b5037344e893c977b6c0/scripts/vendor-switchboard-observability.mjs "Crew Switchboard vendoring seam"
[C6]: https://github.com/operatorworks/crew/blob/9d6aea13f42ec101a850b5037344e893c977b6c0/src/service/codex.ts "Crew Codex-host and text publication seam"
[C7]: https://github.com/operatorworks/crew/blob/9d6aea13f42ec101a850b5037344e893c977b6c0/src/service/pi-launch.ts "Crew streamed text hook seam"
[C8]: https://github.com/operatorworks/crew/blob/9d6aea13f42ec101a850b5037344e893c977b6c0/docs/frontend-tools.md "Crew frontend-tool integration obligations"


## Verified source excerpts

### src/core/host-adapter.ts
```text
25: export interface HostToolDeclaration {
26:   readonly name: string;
27:   readonly description: string;
28:   /** JSON Schema for the arguments, passed to the engine unchanged. */
29:   readonly inputSchema: Readonly<Record<string, unknown>>;
30: }
31: 
32: export interface HostResume {
33:   readonly session: SessionReference;
34:   /** A history fingerprint from `HostFingerprintApi.read`; a different native history refuses with `history-mismatch`. */
35:   readonly expectedHistory?: CheckpointReference;
36: }
37: 
38: /** Every omitted option keeps native behaviour. Tool declarations are fixed for the life of the native session. */
39: export interface HostOpenOptions<Launch = HostLaunch, NativeConfig = unknown, DirectMaterial = unknown> {
40:   readonly launch?: Launch;
41:   readonly environment?: HostEnvironment<NativeConfig>;
42:   readonly instructions?: string;
43:   readonly tools?: readonly HostToolDeclaration[];
44:   readonly route?: { readonly config: AuthConfiguration<DirectMaterial>; readonly scope: AuthScope };
45:   readonly subagents?: 'off';
46:   /** Engine built-in tools left on; every other built-in is off. */
47:   readonly builtInTools?: readonly string[];
48:   readonly resume?: HostResume;
49: }
50: 
51: export interface HostSegmentRequest {
52:   readonly hostOperationId: string;
53:   /** Runs before native dispatch, as in `createDispatchOperation`. */
54:   readonly recordIntent: FreshDispatchOptions<unknown>['recordIntent'];
55:   readonly signal: AbortSignal;
56:   /**
57:    * Receives this segment's `RunObservation` values. One segment is one baseline: a continuation passes its own
58:    * listener. A listener exception never changes the segment result.
59:    */
60:   readonly onObservation?: RunObservationListener;
61: }
62: export interface HostRunInput extends HostSegmentRequest {
63:   readonly prompt: string;
64:   readonly images?: readonly HostImageInput[];
65: }
66: export interface HostContinueInput extends HostSegmentRequest {
67:   /** One continuation per call and approval, covering both sets exactly once, in any order. */
68:   readonly answers: readonly InteractionContinuation[];
69: }
70: 
71: export interface HostToolCall {
72:   readonly pending: Extract<PendingInteraction, { readonly kind: 'tool' }>;
73:   readonly name: string;
74:   /** The JSON value the engine produced, neither re-parsed nor defaulted. */
75:   readonly arguments: unknown;
76: }
77: 
78: export interface HostPendingSet {
123: export type HostWriteStatus =
124:   | { readonly kind: 'not-attempted' }
125:   | { readonly kind: 'not-dispatched'; readonly reason: 'native-refused' }
126:   | Extract<DispatchObservation<never>, { readonly kind: 'not-dispatched' | 'outcome-unknown' | 'accepted' }>;
127: 
128: /**
129:  * `history-mismatch`: resume refused a different native history.
130:  * `pending-limit`: one assistant message produced more calls and approvals than `maxPendingPerMessage`.
131:  * `unavailable`: a denial first seen at this operation, including a host launcher that refused to start.
132:  */
133: export type HostAdapterError = AdapterError
134:   | { readonly code: 'history-mismatch'; readonly message: string }
135:   | { readonly code: 'pending-limit'; readonly message: string }
136:   | { readonly code: 'unavailable'; readonly feature: string; readonly message: string };
137: 
138: export type HostSegmentResult =
139:   | { readonly kind: 'complete'; readonly session: SessionReference; readonly text: string; readonly usage: HostUsage }
140:   | {
141:       readonly kind: 'pending';
142:       readonly session: SessionReference;
143:       readonly calls: readonly HostToolCall[];
144:       readonly approvals: readonly PendingApproval[];
145:       readonly usage: HostUsage;
146:     }
147:   | {
148:       readonly kind: 'failed';
149:       readonly nativeError?: HostNativeError;
150:       readonly error: Exclude<HostAdapterError, { readonly code: 'pending-limit' }>;
151:       readonly write: HostWriteStatus;
152:     }
153:   | {
154:       readonly kind: 'failed';
155:       readonly nativeError?: HostNativeError;
156:       readonly error: { readonly code: 'pending-limit'; readonly message: string };
157:       readonly write: Extract<HostWriteStatus, { readonly kind: 'accepted' }>;
158:     };
159: 
160: export type HostAdapterEvent =
161:   | { readonly kind: 'text-delta'; readonly nativeItemId: string; readonly text: string }
162:   | { readonly kind: 'tool-call-start'; readonly target: ToolTarget; readonly name: string }
163:   | { readonly kind: 'tool-call-arguments-delta'; readonly target: ToolTarget; readonly delta: string }
164:   | { readonly kind: 'tool-call-end'; readonly target: ToolTarget; readonly arguments: unknown }
165:   | { readonly kind: 'tool-delivery'; readonly target: ToolTarget; readonly delivery: NativeDelivery }
166:   | { readonly kind: 'usage'; readonly usage: HostUsage }
167:   | { readonly kind: 'native-item'; readonly item: NativeExtension }
168:   | { readonly kind: 'interaction-settled'; readonly target: ApprovalTarget | ToolTarget; readonly settlement: NativeExtension };
169: 
170: /**
171:  * `terminal-observed`: the native terminal fact arrived within the bound, or no native turn was in flight.
172:  * `interrupted`: native acknowledged the interrupt within the bound; its terminal fact has not arrived.
173:  * No kind claims that a process stopped.
174:  */
175: export type HostInterruptResult =
176:   | { readonly kind: 'terminal-observed' }
177:   | { readonly kind: 'interrupted'; readonly evidence: NativeExtension }
178:   | { readonly kind: 'unconfirmed-within-bound'; readonly evidence?: NativeExtension };
179: 
180: /** Reads unanswered calls and approvals from native state without a model call. */
181: export interface HostInspectApi {
189: export interface HostAdapterCapabilities {
190:   /** Overflow fails the segment. `pending-limit` requires accepted write evidence; after local replies, Codex reports `native-failure` with an unknown outcome. */
191:   readonly maxPendingPerMessage: number;
192:   /** `fresh-process`: a continuation may be delivered to a session reopened in another process. */
193:   readonly continuation: 'same-process' | 'fresh-process';
194:   readonly imageInput: Capability<HostImageInputApi>;
195:   readonly models: Capability<HostModelsApi>;
196:   readonly inspect: Capability<HostInspectApi>;
197:   readonly fingerprint: Capability<HostFingerprintApi>;
198:   readonly usage: HostUsage['scope'];
199:   readonly toolDeclarations: 'fixed-at-creation';
200: }
201: 
202: /** One segment at a time. The adapter keeps no store, retries nothing and decides no approval; passes a host-selected native approval policy through. */
203: export interface HostAdapter<Engine extends string = string> extends AdapterInstance<Engine> {
204:   readonly capabilities: HostAdapterCapabilities;
205:   readonly events: EventObserver<HostAdapterEvent>;
206:   readonly run: (input: HostRunInput) => Promise<HostSegmentResult>;
207:   readonly continue: (input: HostContinueInput) => Promise<HostSegmentResult>;
208:   readonly interrupt: (options: { readonly timeoutMs: number }) => Promise<HostInterruptResult>;
209: }
210: 
211: export interface HostAdapterRegistration<Options = HostOpenOptions, Engine extends string = string> {
212:   readonly identity: AdapterIdentity<Engine>;
213:   readonly open: (options: Options, signal: AbortSignal) => Promise<Outcome<HostAdapter<Engine>, HostAdapterError>>;
214: }
```

### src/core/dispatch.ts
```text
1: import { types } from 'node:util';
2: import type { NativeExtension, Outcome } from './contracts.js';
3: import type { EventStream } from './events.js';
4: import { parseSessionReference, sessionLimits } from './sessions.js';
5: import type { SessionBinding, SessionReference } from './sessions.js';
6: 
7: export type DispatchTarget =
8:   | { readonly kind: 'session'; readonly reference: SessionReference }
9:   | { readonly kind: 'new-session'; readonly binding: SessionBinding };
10: export interface DispatchIdentity {
11:   readonly hostOperationId: string;
12:   readonly target: DispatchTarget;
13: }
14: export interface NativeOperationReference {
15:   readonly namespace: string;
16:   readonly id: string;
17: }
18: export interface DispatchEvidence {
19:   readonly identity: DispatchIdentity;
20:   readonly source: 'native-acknowledgement' | 'authoritative-native-lookup';
21:   readonly nativeOperation: NativeOperationReference | null;
22:   readonly observation: NativeExtension;
23: }
24: export type NativeDispatchObservation<T> =
25:   | { readonly kind: 'outcome-unknown' }
26:   | { readonly kind: 'accepted'; readonly evidence: DispatchEvidence }
27:   | { readonly kind: 'conclusive'; readonly evidence: DispatchEvidence; readonly result: T };
28: export type DispatchObservation<T> = NativeDispatchObservation<T>
29:   | { readonly kind: 'not-dispatched'; readonly reason: 'aborted' | 'intent-failed' };
30: export interface DispatchSnapshot<T> {
31:   readonly identity: DispatchIdentity;
32:   readonly observation: DispatchObservation<T>;
33: }
34: export type DispatchLifecycle = {
35:   readonly phase: 'recording-intent' | 'dispatching'
36:     | 'reconciling' | 'not-dispatched' | 'outcome-unknown' | 'accepted' | 'conclusive';
37: };
38: export type ReconcileResult<T> = Outcome<DispatchSnapshot<T>, {
39:   readonly code: 'not-ready' | 'unsupported' | 'aborted'
40:     | 'lookup-failed' | 'invalid-evidence' | 'evidence-conflict';
41: }>;
42: export interface ReconciliationHandle<T> {
43:   readonly reconcile: (signal: AbortSignal) => Promise<ReconcileResult<T>>;
44: }
45: export interface DispatchHandle<T> extends ReconciliationHandle<T> {
46:   readonly run: () => Promise<DispatchSnapshot<T>>;
47: }
48: export type ReconcileNative<T> = (
49:   previous: DispatchSnapshot<T>, signal: AbortSignal,
50: ) => NativeDispatchObservation<T> | PromiseLike<NativeDispatchObservation<T>>;
51: export interface SharedDispatchOptions<T> {
52:   readonly identity: DispatchIdentity;
53:   readonly events?: Pick<EventStream<DispatchLifecycle>, 'publish'>;
54:   readonly reconcileNative?: ReconcileNative<T>;
55: }
56: export interface RecoveryDispatchOptions<T> extends SharedDispatchOptions<T> {
57:   readonly mode: 'recovery';
58:   readonly previous?: NativeDispatchObservation<T>;
59: }
60: export interface FreshDispatchOptions<T> extends SharedDispatchOptions<T> {
61:   readonly mode: 'fresh';
62:   readonly signal: AbortSignal;
63:   readonly recordIntent: (identity: DispatchIdentity, signal: AbortSignal) => void | PromiseLike<void>;
64:   readonly dispatchNative: (identity: DispatchIdentity, signal: AbortSignal)
```

### src/core/interaction.ts
```text
1: import type { NativeExtension, Outcome } from './contracts.js';
2: import { parseSessionReference, sessionLimits } from './sessions.js';
3: import type { SessionReference } from './sessions.js';
4: 
5: export interface ApprovalTarget {
6:   readonly kind: 'approval';
7:   readonly session: SessionReference;
8:   readonly nativeApprovalId: string;
9:   readonly tool: { readonly nativeToolCallId: string } | null;
10: }
11: export interface ToolTarget {
12:   readonly kind: 'tool';
13:   readonly session: SessionReference;
14:   readonly nativeToolCallId: string;
15: }
16: export interface DelegationTarget {
17:   readonly kind: 'delegation';
18:   readonly session: SessionReference;
19:   readonly nativeDelegationId: string;
20: }
21: export type InteractionTarget = ApprovalTarget | ToolTarget | DelegationTarget;
22: export type ToolEffect =
23:   | { readonly kind: 'known'; readonly effect: 'none' | 'occurred'; readonly evidence: NativeExtension }
24:   | { readonly kind: 'unknown' };
25: export type NativeDelivery =
26:   | { readonly kind: 'confirmed'; readonly evidence: NativeExtension }
27:   | { readonly kind: 'unknown' };
28: export interface ToolOutcome {
29:   readonly target: ToolTarget;
30:   readonly result: Outcome<NativeExtension, NativeExtension>;
31:   readonly effect: ToolEffect;
32:   readonly delivery: NativeDelivery;
33: }
34: export type DelegatedOutcome = {
35:   readonly target: DelegationTarget;
36:   readonly delivery: NativeDelivery;
37: } & (
38:   | { readonly kind: 'completed'; readonly result: Outcome<NativeExtension, NativeExtension> }
39:   | { readonly kind: 'cancelled' }
40:   | { readonly kind: 'unknown' }
41: );
42: export interface PendingApproval {
43:   readonly kind: 'approval';
44:   readonly target: ApprovalTarget;
45:   readonly nativePolicy: NativeExtension;
46:   readonly request: NativeExtension;
47:   readonly choices: readonly { readonly nativeChoiceId: string; readonly label: string }[];
48: }
49: export type PendingInteraction = PendingApproval
50:   | { readonly kind: 'tool'; readonly target: ToolTarget }
51:   | { readonly kind: 'delegation'; readonly targets: readonly DelegationTarget[] };
52: export type HostApprovalIntent =
53:   | { readonly kind: 'choose-native-choice'; readonly nativeChoiceId: string }
54:   | { readonly kind: 'withhold' };
55: export type HostApprovalPolicy = (pending: PendingApproval) => HostApprovalIntent | Promise<HostApprovalIntent>;
56: export type InteractionContinuation = { readonly formatVersion: 1 } & (
57:   | { readonly kind: 'approval'; readonly target: ApprovalTarget; readonly nativeChoiceId: string }
58:   | { readonly kind: 'tool'; readonly outcome: ToolOutcome }
59:   | { readonly kind: 'delegation'; readonly outcomes: readonly DelegatedOutcome[] }
60: );
61: export interface InteractionError {
62:   readonly code: 'invalid-input' | 'unsupported-version' | 'binding-mismatch'
63:     | 'session-mismatch' | 'target-mismatch' | 'choice-mismatch';
64: }
65: export const interactionLimits = Object.freeze({ maxChoices: 1000, maxDelegations: 1000 });
66: 
67: const internalCodes = new WeakMap<object, InteractionError['code']>();
68: class InvalidInteraction extends Error {
69:   constructor(code: InteractionError['code'] = 'invalid-input') {
70:     super(code);
```

### src/core/run-observation.ts
```text
29:  * native side reported a result, which records a successful tool span.
30:  * `completed` and `failed`: execution was observed.
31:  * `arguments`: `argumentsJson` is the next delta of the argument JSON text.
32:  */
33: export type RunObservationToolPhase = 'started' | 'arguments' | 'arguments-ended' | 'completed' | 'failed';
34: 
35: export type RunObservationOutcome = 'success' | 'failed' | 'cancelled' | 'outcome-unknown';
36: 
37: /**
38:  * A fact an adapter observed at the native branch it already classifies. Every member is a frozen plain object holding
39:  * copied strings and JSON-safe values, never the native object.
40:  */
41: export type RunObservation =
42:   | { readonly kind: 'run-started' }
43:   | { readonly kind: 'text'; readonly messageId: string; readonly mode: 'snapshot' | 'delta'; readonly text: string }
44:   | { readonly kind: 'reasoning'; readonly messageId: string; readonly mode: 'snapshot' | 'delta'; readonly text: string }
45:   | {
46:       readonly kind: 'tool';
47:       readonly callId: string;
48:       readonly name: string;
49:       readonly phase: RunObservationToolPhase;
50:       readonly argumentsJson?: string;
51:       readonly resultJson?: string;
52:     }
53:   /**
54:    * Rows are native counts and are never summed. A later row with the same (provider, model) key replaces an earlier
55:    * one, so the terminal usage is the most recent row per key. Scope differs by runtime: Claude and Codex text report
56:    * the turn total (Cursor included: its usage message is per-turn); OpenCode reports the prompt-response usage only (its usage_update carries no token counts); Pi and Pi-host
57:    * report the most recent request only (per-request rows share one key); `./host/codex` reports the thread-cumulative
58:    * `total`, which includes earlier segments and survives resume.
59:    */
60:   | { readonly kind: 'usage'; readonly rows: readonly RunObservationUsage[] }
61:   /** A permission request the adapter has already refused. It is never an AG-UI interrupt outcome. */
62:   | { readonly kind: 'interrupt'; readonly id: string; readonly reason: string; readonly message?: string }
63:   | { readonly kind: 'terminal'; readonly outcome: RunObservationOutcome; readonly pendingTools?: readonly string[] }
64:   | { readonly kind: 'unsupported'; readonly family: RunObservationFamily }
65:   /** One provider request that is not the agent turn. */
66:   | {
67:       readonly kind: 'model-boundary';
68:       readonly requestModel?: string;
69:       readonly responseModel?: string;
70:       readonly usage?: RunObservationUsage;
71:     };
72: 
73: /**
74:  * Makes a native usage row acceptable to the AG-UI usage rules without inventing counts. When the cache counts exceed
75:  * `inputTokens`, the native input excluded cache, so cache is added to it. Reasoning above `outputTokens` is dropped.
76:  * `totalTokens` is kept only when it equals the final input plus output.
77:  */
78: export function normalizeUsage(row: RunObservationUsage): RunObservationUsage {
79:   const { totalTokens, reasoningTokens, inputTokens, ...rest } = row;
80:   const cache = (row.cachedInputTokens ?? 0) + (row.cacheWriteInputTokens ?? 0);
81:   const input = inputTokens !== undefined && cache > inputTokens ? inputTokens + cache : inputTokens;
82:   const keepReasoning = reasoningTokens !== undefined && (row.outputTokens === undefined || reasoningTokens <= row.outputTokens);
83:   const keepTotal = totalTokens !== undefined && input !== undefined && row.outputTokens !== undefined
84:     && totalTokens === input + row.outputTokens;
85:   return {
86:     ...rest,
87:     ...(input === undefined ? {} : { inputTokens: input }),
```

### src/core/events.ts
```text
1: import { addAbortListener } from 'node:events';
2: import type { Outcome } from './contracts.js';
3: 
4: export type SubscriptionEnd = 'disposed' | 'aborted' | 'overflow' | 'listener-error' | 'closed';
5: 
6: export interface Subscription {
7:   readonly dispose: () => void;
8:   /** Resolves on detachment, even when consumer code has not stopped. */
9:   readonly ended: Promise<SubscriptionEnd>;
10: }
11: 
12: export type EventListener<T> = (event: T, deliverySignal: AbortSignal) => void | PromiseLike<void>;
13: export type SubscribeError = { readonly code: 'closed' | 'capacity' };
14: export type PublishResult =
15:   | { readonly kind: 'published'; readonly enqueued: number; readonly disconnected: number }
16:   | { readonly kind: 'closed' };
17: 
18: /** Observation can be handed to consumers without granting publication rights. */
19: export interface EventObserver<T> {
20:   readonly subscribe: (
21:     listener: EventListener<T>,
22:     options?: { readonly signal?: AbortSignal },
23:   ) => Outcome<Subscription, SubscribeError>;
24: }
25: 
26: export interface EventStream<T> extends EventObserver<T> {
27:   readonly publish: (event: T) => PublishResult;
28:   /** Immediate teardown drops queued events. It never cancels native work. */
29:   readonly close: () => void;
30: }
31: 
32: export interface EventStreamBounds {
33:   /** Positive safe integer. Includes retired observers with unsettled callbacks. */
34:   readonly maxObservers: number;
35:   /** Positive safe integer. Counts queued events plus the active callback. */
36:   readonly capacity: number;
37: }
38: 
39: type ObserverState<T> =
40:   | { readonly kind: 'open'; readonly queue: { readonly value: T }[]; readonly listener: EventListener<T> }
41:   | { readonly kind: 'ended' };
42: 
43: interface Observer<T> {
44:   state: ObserverState<T>;
45:   draining: boolean;
46:   readonly delivery: AbortController;
47:   readonly detachAbort: () => void;
48:   readonly settle: (reason: SubscriptionEnd) => void;
49: }
50: 
51: /**
52:  * Independent asynchronous FIFO delivery with disconnect on overflow. Publish
53:  * never waits for listeners. Bounds and their product must be safe integers;
54:  * invalid bounds throw RangeError. Payload byte size and synchronous listener
55:  * execution time are caller responsibilities. Payloads are passed by reference.
56:  *
57:  * An already-aborted subscription ends immediately without taking a lease, unless
58:  * the stream is closed. Other terminal paths clear queues and abort delivery,
59:  * but retain leases until scheduled drains and active callbacks settle. A hung
60:  * callback can therefore exhaust admission without delaying close or disposal.
61:  * There is no replay or native-operation cancellation.
62:  */
63: export function createEventStream<T>(bounds: EventStreamBounds): EventStream<T> {
64:   const { maxObservers, capacity } = bounds;
65:   if (!Number.isSafeInteger(maxObservers) || maxObservers <= 0
```

### adapters/pi-host/src/runtime.ts
```text
154: function collectEvents(events: readonly PiHostModelEvent[], names: ReadonlySet<string>, answered: (id: string) => boolean): Collected {
155:   let text = '';
156:   let usage: Collected['usage'];
157:   const calls: Collected['calls'][number][] = [];
158:   const ids = new Set<string>();
159:   for (const event of events) {
160:     if (event.kind === 'text') text += event.text;
161:     else if (event.kind === 'usage') usage = { input: event.input, output: event.output };
162:     else {
163:       const argumentsValue = jsonObject(event.arguments);
164:       if (argumentsValue === undefined || !identifier(event.id, 1024) || !identifier(event.name, 256)) {
165:         return { text, calls: [], usage, failure: 'arguments' };
166:       }
167:       if (ids.has(event.id) || answered(event.id)) return { text, calls: [], usage, failure: 'duplicate' };
168:       ids.add(event.id);
169:       calls.push({ id: event.id, name: event.name, arguments: argumentsValue });
170:     }
171:   }
172:   if (calls.length > piHostLimits.maxPendingPerMessage) return { text, calls: [], usage, failure: 'limit' };
173:   if (calls.some((call) => !names.has(call.name))) return { text, calls: [], usage, failure: 'mixed' };
174:   return { text, calls, usage };
226:     const deliver = (messages: readonly Message[], signal: AbortSignal | undefined) => {
227:     const stream = new AssistantMessageEventStream();
228:     const sink = makeSink();
229:     void (async () => {
230:       const requestSignal = signal ?? new AbortController().signal;
231:       try {
232:         const body: PiHostRouteBody = { model: modelId, protocol: 'switchboard-host', instructions,
233:           turns: turnsFrom(messages, segment()), tools: structuredClone(tools) };
234:         const loaded = await load(body, requestSignal);
235:         if (requestSignal.aborted) {
236:           const aborted: AssistantMessage = { ...modelMessage(), stopReason: 'aborted', errorMessage: 'aborted' };
237:           stream.push({ type: 'error', reason: 'aborted', error: aborted });
238:           return;
239:         }
240:         let collected = collectEvents(loaded, names, answered);
241:         if (collected.failure === undefined) {
242:           try {
243:             for (const call of collected.calls) {
244:               const definition = definitions.find(tool => tool.name === call.name);
245:               if (!definition) throw new Error('undeclared tool');
246:               validateToolArguments(definition, { type: 'toolCall', ...call });
247:             }
248:           } catch { collected = { ...collected, calls: [], failure: 'arguments' }; }
249:         }
250:         note.failure = collected.failure;
251:         emitAssistant(stream, collected, sink);
252:       } catch (error) {
253:         if (error instanceof OpenRefusal && !requestSignal.aborted) note.refusal = error.failure;
254:         const reason = requestSignal.aborted ? 'aborted' : 'error';
255:         const failed: AssistantMessage = { ...modelMessage(), stopReason: reason, errorMessage: 'The host stream failed.' };
256:         stream.push({ type: 'error', reason, error: failed });
257:       }
258:     })();
278: async function eventsFromStream(stream: PiHostModelStream, body: PiHostRouteBody, signal: AbortSignal): Promise<readonly PiHostModelEvent[]> {
279:   const events: PiHostModelEvent[] = [];
280:   for await (const event of stream({ instructions: body.instructions, turns: body.turns, tools: body.tools, signal })) {
281:     if (signal.aborted) break;
282:     events.push(event);
283:   }
284:   return events;
285: }
286: 
287: function identifier(value: string, limit: number): boolean {
288:   if (value.trim().length === 0 || value.length > limit) return false;
289:   for (let index = 0; index < value.length; index += 1) {
290:     const code = value.charCodeAt(index);
291:     if (code <= 31 || (code >= 127 && code <= 159)) return false;
292:   }
293:   return true;
294: }
295: 
296: async function eventsFromRoute(transport: Extract<PiHostTransport, { kind: 'route' }>, body: PiHostRouteBody, signal: AbortSignal): Promise<readonly PiHostModelEvent[]> {
297:   const result = await transport.request(body, signal);
298:   if (result.kind === 'error') throw new OpenRefusal(result.error);
299:   return result.events;
```

### adapters/cursor/src/index.ts
```text
524: 
525: /**
526:  * Append each assistant text block. `@cursor/sdk@1.4.2` delivers one chunk per assistant message.
527:  * The listener sees the same accumulated text as a snapshot. Thinking messages are chunks, so they are observed as deltas.
528:  */
529: function publish(message: unknown, state: PublishState, onEvent: (event: CursorEvent) => void,
530:   onObservation: RunObservationListener | undefined, policy: CursorPolicy['kind']): Step {
531:   if (!isRecord(message) || typeof message.type !== 'string') return 'next';
532:   if (policy === 'text' && (message.type === 'tool_call' || message.type === 'task')) return 'bad-tool';
533:   if (message.type === 'assistant') {
534:     const content = isRecord(message.message) && Array.isArray(message.message.content) ? message.message.content : [];
535:     if (policy === 'text' && content.some(block => isRecord(block) && block.type === 'tool_use')) return 'bad-tool';
536:     for (const block of content) {
537:       if (!isRecord(block) || block.type !== 'text' || typeof block.text !== 'string') continue;
538:       if (Buffer.byteLength(state.text) + Buffer.byteLength(block.text) > SNAPSHOT_LIMIT) return 'overflow';
539:       state.text += block.text;
540:     }
541:     if (content.some((block) => isRecord(block) && block.type === 'text')) endReasoning(state);
542:     if (state.text !== state.sent) {
543:       state.sent = state.text;
544:       emitObservation(onObservation, { kind: 'text', messageId: 'assistant', mode: 'snapshot', text: state.text });
545:       onEvent({ kind: 'text', text: state.text });
546:     }
547:     return 'next';
548:   }
```

### src/baseline/index.ts
```text
1: import type { Context, Tracer } from '@opentelemetry/api';
2: import type { Outcome } from '../core/contracts.js';
3: import { runObservationFamilies, tokenCount, usageCountKeys } from '../core/run-observation.js';
4: import type { RunObservation, RunObservationFamily, RunObservationUsage } from '../core/run-observation.js';
5: import { createAguiProjection, describeProjection } from '../agui/index.js';
6: import type {
7:   AguiProjection, NativeRef, NativeTokenUsage, ProjectionBounds, ProjectionDescription, ProjectionError, ProjectionEvent,
8:   ProjectionFact, ProjectionFamily, ProjectionResult,
9: } from '../agui/index.js';
10: import { usageRowsValid } from '../agui/terminals.js';
11: import { createGenAiObserver } from '../observability/index.js';
12: import type { AgentHandle, ContentPolicy, ModelHandle, ObservationErrorCode, TerminalOutcome } from '../observability/index.js';
13: import { identifier } from '../observability/validation.js';
14: 
15: export interface RunBaselineOptions {
16:   readonly projection: {
17:     readonly threadId: string;
18:     readonly runId: string;
19:     readonly parentRunId?: string;
20:     readonly sourceKey: string;
21:     readonly bounds: ProjectionBounds;
22:   };
23:   readonly tracer: Tracer;
24:   readonly parentContext: Context;
25:   readonly contentPolicy: ContentPolicy;
26:   readonly allowedToolNames: readonly string[];
27:   readonly admitObservedToolNames?: boolean;
28:   /** The agent span's `gen_ai.provider.name`, and the model span's provider. */
29:   readonly provider: string;
30:   readonly agentName?: string;
31:   /** Passed to the GenAI observer. `maxIdentifierLength` also bounds the baseline's own identifier checks (default 256). */
32:   readonly observerBounds?: { readonly maxActiveSpans?: number; readonly maxIdentifierLength?: number };
33: }
34: 
35: export type RunBaselineDiagnosticCode =
36:   | 'duplicate-run-started'
37:   | 'snapshot-not-extension'
38:   | 'usage-row-dropped'
39:   | 'after-terminal'
40:   | 'after-close'
41:   | 'tool-result-repeated'
42:   | 'tool-arguments-changed'
43:   | 'tool-arguments-late'
44:   | 'tool-name-changed'
45:   | 'tool-span-unrecorded'
46:   | 'not-running'
47:   | 'invalid-observation'
48:   | 'pending-tool-unknown'
49:   | 'pending-tool-resolved'
50:   | 'pending-tool-unlisted';
51: 
52: export interface RunBaselineDiagnostic {
53:   readonly code: RunBaselineDiagnosticCode;
54: }
55: 
56: export interface RunBaselineAccept {
57:   /** Every AG-UI event this observation produced, or the first projector error. */
58:   readonly projection: ProjectionResult;
59:   readonly diagnostics: readonly RunBaselineDiagnostic[];
60:   /** An observer failure beside the projector result. It never changes the projector batch. */
```

### src/agui/advanced.ts
```text
25:   readonly qualification: NativeQualification;
26: }
27: export type AdvancedFact = { readonly timestamp?: number; readonly owner?: NativeRef } & (
28:   | { readonly kind: 'state-snapshot'; readonly snapshot: Json }
29:   | { readonly kind: 'state-delta'; readonly delta: NativeJsonPatch }
30:   | { readonly kind: 'activity-snapshot'; readonly message: NativeRef; readonly activityType: string;
31:       readonly content: ActivityContent; readonly replace?: boolean }
32:   | { readonly kind: 'activity-delta'; readonly message: NativeRef; readonly activityType: string; readonly patch: NativeJsonPatch }
33:   | { readonly kind: 'raw'; readonly namespace: string; readonly schemaVersion: string; readonly publicPayload: Json }
34:   | { readonly kind: 'custom'; readonly namespace: string; readonly schemaVersion: string; readonly name: string; readonly publicPayload: Json }
35:   | { readonly kind: 'not-observable'; readonly family: ProjectionFamily }
36: );
37: 
```

### src/agui/messages.ts
```text
18: export type NativeMessage<M = Message> = M extends Message ? NativeMessageMember<M> : never;
19: export type MessagesFact = { readonly kind: 'messages-snapshot'; readonly messages: readonly NativeMessage[]; readonly timestamp?: number };
20: 
21: function object(value: unknown): Record<string, Json> {
22:   const fields = record(value, value && typeof value === 'object' ? Object.keys(value) : []);
23:   return fields as Record<string, Json>;
24: }
25: 
26: export function encodeMessages(value: Json, options: ProjectionOptions): Encoding {
27:   const fact = record(value, ['kind', 'messages', 'timestamp']);
28:   if (!Array.isArray(fact.messages)) reject();
29:   const timestamp = fact.timestamp;
30:   if (timestamp !== undefined && (typeof timestamp !== 'number' || !Number.isSafeInteger(timestamp))) reject();
31:   const id = (kind: string, ref: unknown) => identity(options.sourceKey, kind, ref);
32:   const knowledge = new Map<string, MessageKnowledge>();
```

### tests/qualification/README.md
```text
1: # Controlled fixture qualification
2: 
3: Run `npm run verify:package` to execute these tests against the installed tarball.
4: The verifier copies the consumer tests, typed fixture helpers, and import probe into a clean installation.
5: `alias.mjs` runs in a separate alias installation.
6: The reusable scenarios and reference fake ship in `@operatorworks/switchboard/testkit`.
7: Import `contracts` and `createFakeFixture` from that entry. Importing it does not register tests.
8: Each named contract runs its group when called with a fixture factory and an `AbortSignal`.
9: To qualify another controlled driver, supply an immediate or asynchronous `QualificationFactory`.
10: The entry exports `QualificationFixture` and its connection, request, result, controls, and counter types.
11: The compiler checks the scenarios and the fake implementation against those declarations.
12: The installed consumer checks valid fixture authors and rejects missing cleanup, publish-only events, and recovery dispatch.
13: It runs all four groups with both immediate and asynchronous fixture acquisition.
14: 
15: The [fixture declarations](../../src/testkit/types.ts) define the fixture contract and ship as `dist/testkit/types.d.ts`.
16: The [root README](../../README.md) shows public usage.
17: 
18: Accepted commands do not prove a real external tool effect.
19: Continuation checks preserve native result, effect, and delivery as independent facts.
20: Tool cases cover all four effect and delivery combinations with distinct native evidence.
21: Every continuation submission receives a deep copy so driver mutation cannot rewrite the expected continuation.
22: Approval and tool checks reject wrong choices and targets, then check one-time consumption at acceptance.
23: Event checks use explicit callback entry, release, and exit gates instead of timing sleeps.
24: An observer drains a retained event after its active callback exits, with exact FIFO order and one active callback.
25: Input abort, overflow, and disposal detach observers immediately; active callbacks retain their observer leases until they settle.
26: Input abort drops queued events while other observers and accepted native work continue.
27: Observer failure and transport close leave accepted native work held until its completion gate is released.
28: Reconnect starts a fresh event stream with no replay.
29: Broken drivers perform a real recovery send, replace acknowledgement loss with certainty, or derive delivery from effect.
30: Each must fail its named contract assertion and then close every acquired connection through real fixture disposal.
31: A driver with an `async close()` wrapper must fail `close() must return the same promise` and dispose every acquired fixture.
32: A driver that ignores subscription input signals must remain blocked until bounded caller cancellation.
33: Its callback then settles and fixture disposal closes every acquired connection.
34: These tests qualify the fixture and reusable assertions, not native engines, auth routes, platforms, real protocols, or crash-durable host admission.
35: 
36: `host-consumers.mjs` adds private host owners checked against the installed public types.
37: The installed `host-consumers.consumer.mjs` schedules reconstruct a Crew-like owner from a temporary JSON file.
38: Its qualification imports resolve in the installed consumer layout created by the verifier.
39: The host writes complete native session references and separate host correlation before native entry.
40: Configured grants and host correlation are copied before caller mutation and execution.
41: Saved unknown outcomes select lookup-only recovery. Intent-only records block fresh admission.
42: Only `outcome-unknown` advances the journal. Accepted, conclusive, and post-intent aborted results leave blocking intent records and require investigation.
43: Conclusive lookups leave the saved unknown unchanged, so later calls repeat the lookup.
44: Malformed records, wrong bindings, and different command identities reject before backend work.
45: The file proves sequential reconstruction from bytes, not atomic writes, concurrent admission, or process-crash durability.
46: 
47: The AgentUI-like schedule overlaps two views on separate connections while an independent command owner holds work.
```
