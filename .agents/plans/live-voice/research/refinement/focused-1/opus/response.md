# Final focused review: live-voice plan

## Requirement map

| Requirement | Coverage |
| --- | --- |
| One neutral VoiceSession for cascade and S2S | 02, 04, 05 |
| Streaming TTS from partial output | 03, 04, 06 |
| Reconnect/resume | 02 matrix |
| Echo/barge-in policy | 02 |
| Played-audio ACKs | 02, 07 |
| Agent tool bridge | 05 |
| AG-UI for OpenPane/Crew | 05, 07 |
| Synthetic qualification with no live spend | 06 |
| Ten owner questions as assumptions | 01 |
| Named consumer stacks | 07 (OP1–OP4, CR1–CR3, discovered consumers) |
| IaC | Not applicable (01) |
| Publication and identity rules | 08 |

Topology, digest contract, Speak spelling, consumer pin order and the opaque-effect rules are now consistent. Two blockers and seven smaller corrections remain.

## Blocking findings

**B1 — Heard-revision snapshot conflicts with single caption ownership (05 AG-UI table, "Generated speech caption" and "Interruption / heard revision" rows; 05 "Because MESSAGES_SNAPSHOT is authoritative…")**
- **Evidence:** In the cascade, the native baseline alone owns the assistant TEXT. After interruption, a full MESSAGES_SNAPSHOT "replac[es] canonical heard content." The same section also says a heard snapshot "must not erase full task output" and permits "explicitly distinct message identities."
- **Failure mode:** The plan leaves two options open, and both break an acceptance oracle:
  - Same message ID: replacing content with the heard prefix erases the generated output.
  - Distinct ID: the reducer shows a second assistant message, failing "exact one top-level assistant text per strategy."
  - OP3 and CR3 will implement different reducers, and the golden replay fixtures cannot be written deterministically.
- **Correction:** Pick one rule.
  - Assistant message content always remains the generated text, under its single owner (native baseline for cascade, orchestration for Realtime).
  - Heard evidence travels as `operatorworks.voice@1` message metadata or state keyed by that message ID: heard source range, rendered duration, evidence quality and an "exact words unconfirmed" marker.
  - MESSAGES_SNAPSHOT never shortens assistant content.
  - Add a golden fixture for this case.

**B2 — The model cannot obtain `requestRef` (05 "Narrow tool-to-agent bridge")**
- **Evidence:** `run_agent({requestRef,…})` requires a host-issued opaque grant "for a separately admitted authorized request." No step delivers that grant into provider context. "Further independent delegations require a fresh host grant" names no grantor.
- **Failure mode:** The plan is not executable as written. Either the implementer injects refs into instructions or context items, where they persist and are replayed after provider replacement, or every multi-agent request rejects.
- **Correction:** Derive authority on the server instead of from model arguments.
  - Each host-created `response.create` intent is already bound to one accepted input. A `function_call` from that response is eligible if it falls within a host per-input delegation limit, for example N calls.
  - Key each call by (provider epoch, call_id). The first use binds the payload digest and creates the operation.
  - Calls from follow-up responses created by the host (task completion, recovery) carry no accepted input, so they cause zero new dispatches; only `operationRef` inspect/resume is allowed.
  - Remove `requestRef` from the model schema. Recovery safety is preserved with less surface.

## Improvement findings

**I1 — Realtime overflow turns still reach the model (02 overflow rule; 05 admission)**
- **Evidence:** With `create_response` disabled, server VAD still commits the input item into the provider conversation.
- **Failure mode:** A turn "rejected… not-dispatched" is answered by the next `response.create` anyway.
- **Correction:** Journal the rejection, then send `conversation.item.delete` (source-verify it in V1). If deletion is unavailable, mark the turn rejected in the next context note. Add a fixture.

**I2 — The half-duplex first-syllable ring captures echo (02 echo policy)**
- **Evidence:** Unqualified profiles submit no audio while output is scheduled, yet "keep a bounded first-syllable ring." During playback that ring contains assistant audio.
- **Failure mode:** Pressing Interrupt submits echo to STT.
- **Correction:** In half-duplex, start the ring only after the local sink stop completes. Use pre-roll only in AEC-qualified full-duplex profiles. Add a fixture asserting zero pre-interrupt samples are submitted.

**I3 — WebRTC interruption and half-duplex are underspecified (05 WebRTC paragraph versus "automatic interruption disabled where needed")**
- **Evidence:** The WebRTC path says it "observe[s] provider-managed interruption," but admission disables automatic interruption. The host cannot know scheduled output in WebRTC (provider-buffer evidence only), so mic gating has no authoritative signal.
- **Correction:** Specify per transport:
  - WebRTC uses provider-managed interruption only on AEC-qualified profiles.
  - Unqualified profiles either use the relay or run WebRTC with mic `track.enabled=false` from response start until a provider buffer-stopped event, plus button-only interrupt (manual cancel plus output-buffer clear).
  - State that WebRTC half-duplex reopen timing is provider-evidence quality.

**I4 — Audio faster than real time conflicts with the 2 s cap (02 media bounds)**
- **Evidence:** Aura and Realtime both synthesize faster than real time. The aggregate bound plus "overload emits a gap" will gap ordinary long replies.
- **Correction:** Add a host-side pacing buffer with its own byte/duration ceiling, separate from the 2 s client scheduled cap.
  - Aura: apply backpressure by withholding further Speak.
  - Realtime: bound generation with the response output-token limit and the pacing ceiling.
  - Emit a gap only when the configured generation ceiling is exceeded. Add a fixture with a 30 s reply.

**I5 — ACK journal growth (02 `mergePlayedAck`; Q8 byte cap)**
- **Evidence:** ACKs every 50–100 ms over a 45 min session produce more than 27k journal records if each merge appends one.
- **Correction:** Store the high-water mark as a materialized register updated by compare-and-set. Append journal and projection records only at span completion, stop/drain, throttle intervals or uncertainty changes. Apply the same coalescing to native text deltas.

**I6 — Projection determinism across compaction (02 journal paragraph)**
- **Evidence:** Event IDs are derived from the sequence, but the plan does not say whether the journal stores facts or encoded envelopes.
- **Failure mode:** Re-running `createRunBaseline` after compaction loses open-stream state.
- **Correction:** Journal the encoded multiplexed envelopes, or include projector state (open TEXT/TOOL streams, baseline text) in the compaction snapshot. Test compaction mid-segment.

**I7 — Smaller consistency and packaging gaps**
- **Fence scope (02, 03):** After cascade barge-in on an opaque driver, the native run keeps producing text. State that later text from the fenced segment is caption-only unless the user explicitly asks for a repeat; otherwise the agent "resumes talking."
- **Idle close during long tasks (02 idle; 05 long-task):** A completion arriving after the 5 min idle close has no provider epoch. State that it is recorded and shown as text, and spoken only after an explicit resume within the logical cap. Add a fixture.
- **Brokerage contradiction (07 OP2 vs 05):** OP2 says "provider keys/client-secret brokerage," but 05 defers ephemeral-secret brokerage. Change OP2 to "host-brokered SDP and sideband control."
- **Worklet packaging (06):** `audioWorklet.addModule` needs a standalone module URL with no bare imports. Export a self-contained worklet subpath file. `verify-package` should check that it is in the tarball and contains no bare specifiers, and that OpenPane's bundler emits it as an asset.
- **Aura limit provenance (01 Aura paragraph):** Limits are labelled "from supplied research," but the verified evidence confirms them in the official guide as of 2026-12-11. Cite that, and keep injected limits in tests.

## Verdict

Blockers remain: **B1** (heard-versus-generated message ownership) and **B2** (tool grant delivery). Both have one-paragraph corrections in 05 plus matching fixtures in 06, and neither changes scope or topology. After those edits and the I1–I4 corrections, I see no further material correctness or executability blockers. The plan can move to Ready once final review dispositions and the packet SHA-256 are recorded, per 08.
