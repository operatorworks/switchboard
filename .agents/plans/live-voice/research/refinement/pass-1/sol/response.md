Keep the selected architecture. The main corrections concern turn admission, concurrent ACK handling, recovery identities and durable event publication. They fit within the proposed `VoiceSession`; no replacement architecture is warranted by the supplied evidence.

The trace used here is: open → establish ownership → capture → accept turn → dispatch agent/provider → synthesize/render → persist ACK → project transcript → interrupt/reconnect → recover pending work.

The requirement mapping below identifies planned acceptance, not completed verification.

| Explicit requirement | Plan location | Acceptance criterion / evidence gap |
|---|---|---|
| Repository-grounded, numbered implementation plan using the skill workflow | 00, 01, 08; referenced research records | Paths and contracts rechecked; three proposals and refinements recorded; dispositions and reviewed snapshot complete. Referenced records are not supplied, so their contents cannot be verified here. |
| Read both reference documents, including Sources; preserve uncommitted references | 01 source gates; supplied dirty inventory | Both inputs and hashes recorded; neither reference changes or enters the commit. Supplied evidence establishes reading, not final Git exclusion. |
| No active users, no compatibility requirement, breaking changes allowed | 00 application context; 03, 07 | Owned callers updated directly; no compatibility adapters. |
| No feature flags | 00, 07, 08 | Explicit session strategy configuration; no rollout flags. |
| One provider-neutral `VoiceSession` | 02 | Both strategies use the same control, media, evidence and recovery contracts. |
| Deepgram STT + Aura + any Switchboard text agent | 03, 04 | Driver fixtures cover every stated runtime shape; cascade integrates confirmed turns, agent output and Aura audio. Final-only agents report that limitation. |
| OpenAI Realtime, `gpt-realtime-2.1` family | 01, 05 | Source-verified GA protocol, model/account gate and independent WS/WebRTC fixtures. |
| GPT-Live evaluated later | 08 V9 | Separate protocol evaluation after both required strategies; explicit authorization before paid comparison. |
| TTS from partial LLM output | 03, 04, 06 | Fake agent remains incomplete while a safe clause reaches TTS, renderer and ACK ledger. |
| Automatic reconnect/resume | 02 recovery matrix; 06 | Appropriate epochs change; reconciliation precedes readiness; accepted work is not blindly redispatched. |
| Deliberate echo and barge-in policy | 02; 06, 07 | Qualified full duplex or visible half duplex; immediate local stop; task cancellation remains distinct. |
| Played-audio ACKs and heard transcript | 02, 04, 05 | Validated durable sample high-water; attributable spans only; uncertain tails remain visible. |
| Tool calls bridged to Switchboard agents | 03, 05 | Complete authorized calls enter durable operation tracking; unknown work is inspected; result redelivery does not rerun it. |
| AG-UI mapping for OpenPane and Crew | 05, 07 | Pinned protocol validation and reducer replay produce matching state, preserve unrelated messages and avoid duplicate task text. |
| Deterministic synthetic-audio qualification | 06 | Fixed PCM fixtures, scripted provider frames, fake clocks and network-denying controlled tests. |
| No live credits without authorization | 01, 06, 08 | Paid qualification requires explicit provider/model/workload/budget/duration authorization. |
| All ten research owner questions become assumptions or decisions | 01 Q1–Q10 | Each question has a default, owner or resolution gate and observable acceptance. Covered. |
| Named dependent OpenPane and Crew work; inventory other owned consumers | 01 Q10; 07 | OP1–OP3 and CR1–CR3; additional demonstrated consumers receive named stacks before shared breaks merge. |
| External ownership, demonstrated/prospective consumers and adoption gates | 00, 07 | Demonstrated revisions recorded; additional consumers marked prospective; immutable pins and integration evidence required. Execution assignment remains incomplete. |
| No external request filed or accepted; no current consumer changes authorized | 07 | Handoffs remain local proposals. No target issue, acceptance or implementation is implied. |
| Terraform and Pulumi Go if IaC appears | 00, 01 | No current IaC; any introduced package must deliver both before adoption. |
| Write only `.agents/plans/live-voice/`; no implementation/source edits | 00, 08 | Final diff and staged paths contain only the plan directory. No final Git evidence supplied. |
| Commit only plan files with specified author/committer, then push `feat/live-voice`; no PR | 00 states scope; original request supplies exact instructions | Verify commit paths and both identities; verify remote branch. Exact publication procedure and completion evidence are absent from the numbered files. |
| No fable/astra, secrets or local inference | 06 explicitly prohibits inference and secret logging; 00 reports panel seats | Panel metadata must establish actual model compliance. Numbered handoff should retain the explicit model prohibition. |

Material findings follow.

1. **Blocking — Select the authority for the OpenPane-through-Crew journey.**

   **Location:** 00 topology; 07 OP2, CR2 and CR3.

   **Evidence/gap:** OP2 installs a durable voice owner in OpenPane; CR2 installs one in Crew. The documents require “one authority selected per session” without selecting it or specifying how the other service forwards commands, ACKs and task receipts.

   **Implementing-agent failure mode:** Both services can independently accept the same turn, maintain different ACK high-waters or claim ownership during reconnect.

   **Correction:** Choose a concrete default topology. For example, OpenPane owns local sessions; Crew owns through-Crew sessions; OpenPane forwards authenticated media/control and supplies the renderer. Define where the owner identity is established and how it reaches every attachment. If OpenPane instead owns both journeys, explicitly make Crew a task executor with an idempotent request/receipt boundary.

   **Acceptance:** A combined fixture delivers duplicate attachments and commands through both services. Exactly one journal owns turn admission, playback evidence and orchestration sequencing.

2. **Blocking — Define Realtime turn admission independently of transcription and agent dispatch.**

   **Location:** 02 accepted-turn journal; 05 detector configuration and AG-UI table.

   **Evidence/gap:** The plan correctly separates Realtime input transcription from input items, but maps every accepted final user turn to “exactly one dispatch intent.” Realtime can answer without `run_agent`, and provider response creation may precede final ASR text. The plan leaves automatic versus host-issued response creation undecided.

   **Implementing-agent failure mode:** An implementer may wait indefinitely for transcription, fabricate an agent dispatch for ordinary conversation, or allow speech before the host has durably accepted its turn.

   **Correction:** Define separate identities and transitions for accepted input, provider response and optional agent operation. Select the Realtime response-creation policy and its admission boundary. Late transcription revises the accepted input’s text evidence; it does not create a second turn. State exactly which intent each strategy records.

   **Acceptance:** Fixtures cover delayed/missing transcription, a spoken response without tools, duplicate input events and reconnect around response creation. Each yields one accepted input and only the operations actually requested.

3. **Blocking — Separate ACK advancement from global state-revision preconditions.**

   **Location:** 02 public commands and journal transaction contract.

   **Evidence/gap:** Every mutating command requires an expected state revision, while ACKs arrive every 50–100 ms and provider/task events also advance state. The plan does not specify stale-revision handling for valid ACKs or distinguish control revisions from journal sequence numbers.

   **Implementing-agent failure mode:** Normal concurrent progress repeatedly rejects valid playback ACKs, making heard evidence lag indefinitely. Naive retries could reapply other commands.

   **Correction:** Keep renderer fence and monotonic offset validation for ACKs, with atomic merge against current durable state. Use explicit relevant-resource preconditions for controls that require optimistic concurrency. Define duplicate-operation lookup before revision rejection and specify safe internal CAS retries.

   **Acceptance:** Interleave valid ACKs with task, transcript and provider updates. ACK high-water advances without caller retry storms; stale controls remain rejected; duplicate controls do not repeat effects.

4. **Blocking — Make recovery-safe tool identity executable in the bridge interface.**

   **Location:** 05 `run_agent({agentId, request, taskId?})` and replacement-provider recovery.

   **Evidence/gap:** The prose prohibits a new provider call ID from rerunning unknown work, but `taskId` is optional and no required recovery reference or matching procedure is defined.

   **Implementing-agent failure mode:** After replacement, the model emits the same request under a new call ID. The bridge assigns a fresh operation and dispatches again because it cannot distinguish recovery from an intentional new request.

   **Correction:** Define host-issued operation/task references and their binding to principal, session, accepted turn and payload. Specify resume/inspect semantics explicitly. While an operation is unresolved, an unreferenced provider request must not silently become its replacement. Avoid matching by request text.

   **Acceptance:** Recover an accepted operation under a new provider epoch and call ID with no task reference. It causes zero additional dispatches. A separately admitted user request can intentionally start new work.

5. **Blocking — Specify the durable relationship between journal commits and AG-UI publication.**

   **Location:** 02 `VoiceJournal`; 05 ordered durable AG-UI; 07 host implementations.

   **Evidence/gap:** Journal transactions atomically advance state, while the host separately serializes sources into a durable AG-UI sequence. The relationship between these two persistence steps is unspecified.

   **Implementing-agent failure mode:** A crash after committing an accepted turn or ACK but before publishing its projection permanently loses an event. Reversing the order exposes state that was never committed.

   **Correction:** Choose one mechanism: use committed journal records as the canonical replay sequence with deterministic projection, or atomically append projection facts/outbox entries alongside state changes. Define native-fact ingestion, replay cursors and compaction snapshots through that same mechanism.

   **Acceptance:** Crash at each commit/publication boundary. Recovery produces the same canonical transcript and operation state, with no missing transition or duplicate user message.

6. **Improvement — Scope the “no duplicate effect” acceptance claim to the enforceable guarantee.**

   **Location:** 00 success criteria; 02 dispatch guarantees; 06 hard acceptance.

   **Evidence/gap:** Section 02 explicitly disclaims exactly-once external effects, while section 06 lists unrestricted “no duplicate effect” as hard acceptance.

   **Implementing-agent failure mode:** Tests may claim an external guarantee that the adapter/store contracts cannot establish, or recovery may retry uncertain work to satisfy an artificial completion oracle.

   **Correction:** State the hard guarantee as no duplicate library dispatch for the same admitted operation under the qualified host contract, plus no blind retry of unknown outcomes. Preserve external effect uncertainty. Test actual effect uniqueness only where the native execution contract supplies the necessary evidence.

   **Acceptance:** Lost native acknowledgements leave an inspectable unknown operation and cause no second dispatch; reporting does not promote that result to exactly-once execution.

7. **Improvement — Give the proposed consumer handoffs accountable ownership without implying acceptance.**

   **Location:** 07 request map and rollout gates.

   **Evidence/gap:** Consumer use and pin/adoption gates are well evidenced. Execution ownership is “assigned maintainer,” but no assignment or acceptance exists.

   **Implementing-agent failure mode:** Required downstream delivery appears owned while nobody is responsible for obtaining assignment, and library fixture completion may be mistaken for end-to-end completion.

   **Correction:** Record execution owner as unassigned, with Matt accountable for obtaining assignment. Keep assignment and target-maintainer acceptance as consumer execution gates, distinct from completion and final pin adoption. They should not block V1–V6 coding.

   **Acceptance:** Each consumer stack records its assigned executor, acceptance status, tested source/artifact digests and linked consumer commit. Until then, overall delivery remains incomplete.

8. **Improvement — Preserve the remaining planning-delivery instructions in a finalization checklist.**

   **Location:** 00 and 08.

   **Evidence/gap:** The plan records directory scope and no-PR policy, but omits the exact commit/push procedure and explicit fable/astra prohibition. Review metadata and final snapshot are still pending.

   **Implementing-agent failure mode:** A finalizing agent can publish with the wrong identity, omit the push or treat pending review coverage as complete.

   **Correction:** Add a planning-only checklist covering staged-path inspection, reference preservation, author and committer verification, the requested Git command, push to `feat/live-voice`, model restrictions and final reviewed snapshot. Keep package publication and consumer execution separately unauthorized.

   **Acceptance:** The final delivery report contains verifiable plan-only commit and remote-branch evidence, with completed review dispositions and no implementation claims.
