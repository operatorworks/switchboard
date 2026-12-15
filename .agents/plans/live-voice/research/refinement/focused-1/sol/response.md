**Blockers remain:** the plan needs explicit rules for late playback ACKs and caption ownership for text drivers without a native baseline. Both can be corrected within the selected architecture.

Requirement coverage is otherwise clear: V2 defines the neutral session, recovery, playback and interruption contracts; V3/V4 cover agent streaming and Deepgram/Aura; V5 covers Realtime, delegated tools and AG-UI; V6 supplies deterministic qualification and packaging; V7/V8 name owned-consumer stacks; V1 resolves research questions. This review uses only the supplied packet.

1. **Blocking — Accept terminal ACKs after generation fencing.**  
   **Location:** 02, “Identities, state and durable host port,” “Media and played evidence,” and “Echo and interruption policy”; 06 playback/race fixtures.  
   **Evidence:** ACK merging operates under the “current lease/generation,” while interruption fences the generation immediately and asks to preserve a final renderer ACK. Media recovery also advances the media epoch before reconciling ACKs.  
   **Failure mode:** Audio renders, interruption or reconnect wins the race, then its legitimate final ACK arrives with the retired generation/attachment identity. An implementation following the current-generation restriction rejects evidence the plan says to retain. Independent ACK transactions solve unrelated revision contention but do not resolve this retirement race.  
   **Correction:** Distinguish permission to play from permission to report previously rendered samples. Retain a bounded retired-generation ledger and explicitly permit idempotent late ACKs against its recorded renderer identity and issued-sample ceiling, committed under the current host-owner fence. Such ACKs cannot authorize playback or advance another generation. Define terminal-status merging and add interrupt-before-final-ACK and reconnect-before-final-ACK fixtures.

2. **Blocking — Define caption ownership for non-host text drivers.**  
   **Location:** 03, “Existing seams and driver contract”; 05, “Voice-level AG-UI projection,” generated-caption row.  
   **Evidence:** V3 deliberately supports text-only SDK drivers without fabricating `HostSegmentResult` or host-tool continuation. V5 nevertheless assigns cascade assistant TEXT exclusively to the “native baseline,” which is described as representing real native segments.  
   **Failure mode:** A supported text-only driver can produce spoken output without a defined canonical caption source. Implementers must either omit captions, invent native segment semantics, or introduce a second owner and risk duplicate messages.  
   **Correction:** Specify exactly one generated-text owner per driver path. Reuse the native baseline where one exists; otherwise project normalized driver text through a dedicated text-run source with stable message IDs and explicit lifecycle. Speech spans reference that selected source. Test both paths for one caption message, retained full output and independent heard revisions.

3. **Improvement — Make WebRTC response-admission ownership explicit.**  
   **Location:** 05, “Realtime contract and transport.”  
   **Evidence:** The plan requires host-controlled `response.create` and durable input acceptance while retaining a browser data channel and server sideband. Disabling VAD automatic response creation governs provider behavior; it does not itself define which endpoint may send response or configuration controls.  
   **Failure mode:** A browser handler could create a response or change automatic-response settings outside the journaled admission path. Sideband tool validation would still protect native dispatch, but the claimed response-admission and provider-budget ordering would no longer hold.  
   **Correction:** Enumerate browser-permitted data-channel operations and route response creation, commits, cancellation and settings changes through the owner. Qualify whether the selected topology enforces host-exclusive control. If exclusivity is only a client implementation contract, state that limitation; retain relay as the profile requiring enforceable server admission. Add a fixture proving ordinary browser handlers cannot independently initiate responses.

4. **Improvement — Specify how delegation grants reach Realtime.**  
   **Location:** 05, “Narrow tool-to-agent bridge,” `requestRef` issuance and `run_agent` schema.  
   **Evidence:** Every new delegation requires a host-issued reference bound to a separately authorized request, but the issuance trigger and provider-visible delivery are unspecified.  
   **Failure mode:** The model receives a required `requestRef` argument without a defined way to obtain a valid value, or implementation quietly treats model-generated references as grants.  
   **Correction:** Add a short sequence identifying when host policy authorizes delegation, mints the reference, journals its scope and exposes it through supported provider context before an eligible call can use it. Define the no-grant response. This needs no additional owner question or broader tool framework.

5. **Improvement — Separate durable task completion from renewed spoken delivery.**  
   **Location:** 05, long-task delivery paragraph; 02, provider replacement and idle close.  
   **Evidence:** Completion delivery is tracked by provider epoch, with delivery “once in the new epoch after reconciliation.” The session contract also prohibits automatic replay of uncertain audio.  
   **Failure mode:** An implementation could treat each replacement epoch as permission to narrate a completed task again, including after partial or fully acknowledged prior narration. Completion while voice sockets are idle-closed also lacks an explicit delivery destination.  
   **Correction:** Key the durable completion/outbox record by logical task and result revision; track provider deliveries as attempts beneath it. Journal and publish completion to the task view regardless of voice attachment. On resume, restore task facts without automatically repeating speech; distinguish pending context delivery from a new authorized narration.

6. **Improvement — Tighten idle and recovered-deadline semantics.**  
   **Location:** 01 Q8; 02, “Automatic recovery matrix” timer paragraphs; 06 timer fixtures.  
   **Evidence:** Idle means absence of “capture and playback,” although an open microphone can continuously produce silent capture frames. The logical-session cap must also survive host restart, but deadline recovery is not specified.  
   **Failure mode:** Silent open-mic sessions never become idle, or restart/resume resets the 45-minute cap and reconnect grace.  
   **Correction:** Define which activity resets idle—especially whether silence, ACKs and heartbeats count—and persist logical-session start/deadline information with a restart-safe clock policy. Add silent-open-mic and restart-near-deadline fixtures. Preserve the existing rule that timer expiry closes voice without cancelling native work.

The single-owner OpenPane/Crew topology, independent ACK merge, atomic journal/projection boundary, opaque-effect interruption policy, browser build/renderer ownership, consumer pin stacks, Aura **Speak** spelling, bounded turn overflow and half-duplex gating are otherwise coherent in the supplied plan. Resolve findings 1–2 before marking it Ready.
