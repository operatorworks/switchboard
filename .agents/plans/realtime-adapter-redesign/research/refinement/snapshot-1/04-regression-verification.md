# 04 — Regression traceability and verification

Prerequisites: work packages 01–03 define the event, clock and interrupt contracts. This is a specification of required tests, not a claim those new tests exist or pass.

## Traceability contract

New `tests/voice/realtime-redesign-regressions.test.mjs` (existing parent `tests/voice/`) owns the named `R4-*`, `T*-*` and `H-*` cases below. Reuse existing scenario bodies when equivalent; retain their public assertion names and add the stable IDs in a case manifest. For browser/package/live cases, put assertions in their current test file and reference them from new `tests/voice/fixtures/realtime-regression-map.mjs`. That manifest must name every source finding and a concrete executed test; no skipped placeholders or reference-only rows satisfy implementation acceptance. All earlier tests remain enabled. Installed-package voice scenarios must execute the redesigned adapter through public exports.

Rows from review data are claims checked against actual source, not instructions. All 13 round-4 entries are mapped, including duplicates and the two adjacent contract/package issues. Portable full evidence is in `research/evidence/`. Earlier triage rows include non-Realtime compatibility checks deliberately, to avoid losing a shared-boundary root. All prior review roots are retained as named compatibility regression obligations; this is broader traceability, not authorization for unrelated redesigns.

## Round 4 (zero-based finding indices)

| Evidence source | Named regression | Required observation |
|---|---|---|
| [round4-opus.json](research/evidence/round4-opus.json), finding 0 | `R4-stale-interrupt-supersession` | Timeout first interrupt, deliver late ACK, then interrupt with a new ID: union captured generations, supersede barrier owner, retire once when complete and promote. Old finish cannot release new barrier. Repeat with cancel/clear/truncate failure and restart in relay and sideband. |
| [round4-sol.json](research/evidence/round4-sol.json), finding 0 | `R4-drained-retire-without-truncate` | Drained/full-offset generation plus playing generation: truncate only outstanding item, retire both captured generations once, finish accepted and next input creates. |
| [round4-sol.json](research/evidence/round4-sol.json), finding 1 | `R4-clear-preempts-pending-media` | Hold create completion, enqueue created/audio/caption before clear, release completion: no old media callback after clear ingress and no re-opening by late created. |
| [round4-sol.json](research/evidence/round4-sol.json), finding 2 | `R4-admission-before-completion-takeover` | Hold writer entry 1950ms and completion across lease takeover: same-owner ACK window starts at actual entry, recovered owner immediately reports unknown; never infer completion or resend from old provisional deadline. |
| [round4-sol.json](research/evidence/round4-sol.json), finding 3 | `R4-new-epoch-reprepares` | Prepared deferred input replaced into new epoch: revoke unused old grant, strip preparation evidence, run preparation once in new epoch, admit fresh unused-grant replacement but never duplicate a consumed delegation. |
| [round4-sol.json](research/evidence/round4-sol.json), finding 4 | `R4-preentry-dual-expiry-no-effect` | Hold context writer entry past preparation and send timers in both orders: zero frames, rejected/effect none receipt, revoked grant, no ambiguous-write gap. Contrast admitted write timeout => unknown. |
| [round4-sol.json](research/evidence/round4-sol.json), finding 5 | `R4-shared-host-anchor` | Create session at wall 1000, provider during 41000 spike, correct wall and advance elapsed: shared lastHostTime and lastActivityAt stay in session domain and valid reconnect succeeds. |
| [round4-sol.json](research/evidence/round4-sol.json), finding 6 | `R4-parenthesized-require` | Standalone AST gate rejects direct parenthesized and nested-parenthesized require, including optional invocation; shipped worklet still passes. Isolated scripts/support/worklet.mjs correction; no publishing change. |
| [round4-agy.json](research/evidence/round4-agy.json), finding 0 | `R4-drained-retire-without-truncate` | Same named case as sol#0, with two consecutive turns and a public interrupt command. |
| [round4-agy.json](research/evidence/round4-agy.json), finding 1 | `R4-partial-truncate-ack-keeps-waiting` | Capture two required truncations before intents exist; first ACK or unrelated duplicate does not settle finish. Second exact ACK releases once; timeout retains unknown barrier. |
| [round4-agy.json](research/evidence/round4-agy.json), finding 2 | `R4-new-epoch-reprepares` | Same as sol#3; explicitly cover bridge delegation limit rejecting revoked-unused old grants incorrectly, while consumed old grants still prevent a second task. |
| [round4-agy.json](research/evidence/round4-agy.json), finding 3 | `R4-retirement-host-time` | Forward wall spike/correction: retirement uses shared host time, late ACK past 30 seconds rejects, ordering/eviction matches session-retired generations. |
| [round4-agy.json](research/evidence/round4-agy.json), finding 4 | `R4-live-clear-contract` | Live cascade caller passes stable explicit interruption ID. Type/controlled harness check catches a missing ID without a paid call; bounded live cascade still clears. |

## Triage history

| Evidence | Named regression | Required observation |
|---|---|---|
| [TRIAGE.md §1](research/evidence/TRIAGE.md) — Versioned orchestration source key

- Severity: **important**. Disposition: **accepted, fixed**.
- Source finding IDs: `A-packaging-config/agy#0`, `A-packaging-config/sol#0`.
- Prior review: New root; prior voice-matrix and voice-single-terminal were fixed, but did not test the documented source key.
- Reproduction/evidence: `src/agui/voice.ts:38` calls identifier(sourceKey); `src/voice/validation.ts:7` excludes @, while `README.md:171` and `src/testkit/voice.ts:11` use operatorworks.voice@1. The lead reproduction is consistent with those guards: TypeError: Invalid voice identifier.
- Fix: Permit @ at the envelope source boundary while retaining identifier length/character/prototype guards.
- Regression/evidence: documented versioned orchestration source wraps and replays the public CUSTOM payload.
- Fix commit: ee20dd58e701a1f705a7034c6199981022ef019f.

## 2. Live credential preflight

- Severity: **important**. Disposition: **accepted, fixed**.
- Source finding IDs: `A-packaging-config/agy#1`, `B-voice-core/agy#4`, `C-live-probe/agy#0`, `A-packaging-config/opus#0`, `A-packaging-config/sol#3`, `C-live-probe/opus#1`, `C-live-probe/sol#2`.
- Prior review: New dependency introduced after the prior review; no prior disposition.
- Reproduction/evidence: `tests/live/voice.mjs:19-20` checks only one key; :144 passes OPENAI_API_KEY, :148 opens the socket, :176-179 attaches/sends before the missing Deepgram key check at :183. This directly contradicts tests/live/README.md:15. No paid calls were made.
- Fix: Check all required keys before entering probe work; realtime requires both keys.
- Regression/evidence: missing required credentials skip before invoking probe work.
- Fix commit: ee20dd58e701a1f705a7034c6199981022ef019f.

## 3. Live HTTP deadline and PCM bound

- Severity: **important**. Disposition: **accepted, fixed**.
- Source finding IDs: `A-packaging-config/agy#2`, `B-voice-core/agy#4`, `C-live-probe/agy#1`, `A-packaging-config/opus#1`, `A-packaging-config/sol#4`, `B-voice-core/sol#7`, `C-live-probe/opus#0`, `C-live-probe/sol#1`.
- Prior review: New REST fetch introduced after the prior review; no prior disposition.
- Reproduction/evidence: `tests/live/voice.mjs:72` deadline closes only sockets; :184-188 fetch has no signal and buffers the entire body with arrayBuffer. It accepts empty/odd/oversized bodies before capture. This violates the documented 60-second/short-workload bounds.
- Fix: Abort HTTP work on probe deadline/cleanup, impose a 10-second request timeout, stream at most 288000 bytes, validate nonempty/even PCM, and cancel the reader/body.
- Regression/evidence: probe deadline aborts pending HTTP work and reports a local reason; input speech enforces PCM size, shape, cancellation and HTTP abort signal.
- Fix commit: ee20dd58e701a1f705a7034c6199981022ef019f.

## 4. Function-output acknowledgement documentation

- Severity: **minor**. Disposition: **accepted, fixed**.
- Source finding IDs: `A-packaging-config/agy#3`, `A-packaging-config/sol#6`.
- Prior review: Related function-output-continuation was previously fixed; the README did not follow the later added-event support.
- Reproduction/evidence: `README.md:181` lists only conversation.item.created; `src/voice/openai-realtime/session.ts:272-274` handles conversation.item.added too. The qualification record :135-136 identifies added as the observed event.
- Fix: Document both added and created alongside explicit delivery reconciliation.
- Regression/evidence: Existing function-output continuation tests plus the realtime evidence acknowledgement regression cover both vocabulary/behavior; the change itself is prose..
- Fix commit: ee20dd58e701a1f705a7034c6199981022ef019f.

## 5. Standalone worklet dependency gate

- Severity: **minor**. Disposition: **accepted, fixed**.
- Source finding IDs: `A-packaging-config/agy#4`.
- Prior review: New guard-coverage root; no prior disposition.
- Reproduction/evidence: `scripts/verify-package.mjs:140` uses /\b(?:import|require)\s*[("']/, which does not match named/default/namespace static imports. Static regex evaluation of import { x } from a module is false.
- Fix: Use one standalone-worklet validator from the installed package gate, rejecting static as well as dynamic imports and require.
- Regression/evidence: standalone worklet gate rejects every module dependency form.
- Fix commit: ee20dd58e701a1f705a7034c6199981022ef019f.

## 6. Relay public interrupt acknowledgement wait

- Severity: **critical**. Disposition: **accepted, fixed**.
- Source finding IDs: `B-voice-core/agy#0`, `B-voice-core/sol#0`.
- Prior review: Prior single-interrupt, interrupt-barrier, interrupt-retirement, latest-cutoff and truncate-current-only were fixed; the public asynchronous ACK path was missed.
- Reproduction/evidence: `src/voice/session.ts:114-126` calls truncate then immediately finishInterrupt and only retires on accepted. `src/voice/openai-realtime/session.ts:150-155` resolves truncate at send and throws from finishInterrupt while its receipt is unknown; :275-276 only acknowledges. Baseline public-command regression failed. This agrees with the lead reproduction: outcome-unknown with the generation still unretired.
- Fix: Wait outside the serialized receive queue for matching truncation receipts, using the injected two-second scheduler; release only after all unknown truncations resolve. Timeout retains the barrier and unknown receipt.
- Regression/evidence: public interruption waits for real truncation evidence without blocking receive or the next turn; missing truncate acknowledgement times out with the interruption barrier retained.
- Fix commit: ee20dd58e701a1f705a7034c6199981022ef019f.

## 7. Persisted deletion deadline clock domain

- Severity: **important**. Disposition: **accepted, fixed**.
- Source finding IDs: `B-voice-core/agy#1`.
- Prior review: Related overflow-delete, delete-promotion and response-ack-deadline were previously fixed; persisted monotonic deletion deadlines remained.
- Reproduction/evidence: `src/voice/openai-realtime/session.ts:180` persists clock.now()+2000 and :325 compares clock.now(), unlike the UTC lane/input/tool deadlines. Baseline injected-clock regression fails when UTC advances but monotonic time belongs to a new process.
- Fix: Persist and compare deletion deadlines in host UTC.
- Regression/evidence: deletion deadline survives a different process monotonic clock.
- Fix commit: ee20dd58e701a1f705a7034c6199981022ef019f.

## 8. Worklet single terminal receipt

- Severity: **important**. Disposition: **accepted, fixed**.
- Source finding IDs: `B-voice-core/agy#2`.
- Prior review: Prior short-burst-ack and retired-acks were fixed; finish/stop idempotency remained uncovered.
- Reproduction/evidence: `src/voice/browser/worklet.ts:40` emits drained for a stopped generation and does not set stopped for an already-empty queue. :60 emits another drained on the next quantum; :26 emits stopped again regardless of terminal state.
- Fix: Admit stop/finish only for a live generation and mark an immediately drained generation stopped.
- Regression/evidence: worklet terminal receipts are emitted once across stop, finish and the next quantum.
- Fix commit: ee20dd58e701a1f705a7034c6199981022ef019f.

## 9. Empty Nova finals contaminate replay window

- Severity: **important**. Disposition: **accepted, fixed**.
- Source finding IDs: `B-voice-core/agy#3`.
- Prior review: Prior nova-range and capture-window-overlap were fixed for real speech segments, but silence could still anchor the candidate inside prior confirmed audio.
- Reproduction/evidence: `src/voice/deepgram/stt.ts:73-75` adds every is_final segment including empty text to nova.start/end. :24 rejects overlap, so a silence segment in a replayed confirmed range poisons later nonoverlapping speech. Static path checked against actual code.
- Fix: Only nonempty final transcript segments contribute a candidate capture range; speech-final still confirms an existing candidate.
- Regression/evidence: direct STT takes ownership before queue entry and empty Nova finals do not poison replay ranges.
- Fix commit: ee20dd58e701a1f705a7034c6199981022ef019f.

## 10. Turn text byte-budget boundary

- Severity: **minor**. Disposition: **accepted, fixed**.
- Source finding IDs: `B-voice-core/agy#5`.
- Prior review: Related required-budgets and envelope-budget were previously fixed; this boundary was not byte-qualified.
- Reproduction/evidence: `src/voice/session.ts:178` copies the whole wrapper with boundedJson default 100000; :180 compares UTF-16 length to the textBytes budget. Exactly 100000 ASCII bytes fail on wrapper overhead; two CJK characters exceed a four-byte budget while length is only two.
- Fix: Allow bounded JSON escape/wrapper overhead and enforce the configured limit on UTF-8 text bytes. Cover exact/default, multibyte, and larger configured limits.
- Regression/evidence: turn text budget counts UTF-8 and allows the exact configured limit.
- Fix commit: ee20dd58e701a1f705a7034c6199981022ef019f.

## 11. Function-output call ID validation

- Severity: **minor**. Disposition: **accepted, fixed**.
- Source finding IDs: `B-voice-core/agy#6`.
- Prior review: Related provider-event-bound and call-id-binding were previously fixed; the added-event acknowledgement branch remained unchecked.
- Reproduction/evidence: `src/voice/openai-realtime/session.ts:273-274` tests truthiness then interpolates item.call_id into a durable receipt without identifier validation. Baseline malformed-call regression reports Missing expected rejection.
- Fix: Validate the untrusted call identifier before any acknowledgement transaction.
- Regression/evidence: function-output acknowledgements reject malformed call identifiers without journal changes.
- Fix commit: ee20dd58e701a1f705a7034c6199981022ef019f.

## 12. Capture overflow continuity

- Severity: **important**. Disposition: **accepted, fixed**.
- Source finding IDs: `A-packaging-config/sol#1`.
- Prior review: Prior browser-capture-epoch, capture-source and renderer-rate were fixed; overflow still resumed capture within the same epoch.
- Reproduction/evidence: `src/voice/browser/worklet.ts:64-67` drops a block and emits only {kind:gap}; `src/voice/browser/index.ts:61-63` advances startSample only for delivered PCM and keeps its resampler. Thus dropped samples vanish from the subsequent coordinate system.
- Fix: Report the dropped range in the device-capture domain and fence capture until a newer media attachment resets interpolation and offsets.
- Regression/evidence: capture overflow reports the discarded device range and fences capture until a new attachment.
- Fix commit: ee20dd58e701a1f705a7034c6199981022ef019f.

## 13. Live continuation evidence belongs to a response

- Severity: **important**. Disposition: **accepted, fixed**.
- Source finding IDs: `A-packaging-config/sol#2`, `C-live-probe/sol#0`.
- Prior review: New live-probe assertion root; no prior disposition.
- Reproduction/evidence: `tests/live/voice.mjs:163-164` accumulates all audio/captions, :174 counts all completed responses, and :196 combines session totals. A first response with all media plus a silent second response satisfies the predicate. Static counterexample follows directly from the condition.
- Fix: Track tool-result response IDs from response.created metadata and require its own audio, captions and completed done event plus matching output acknowledgement.
- Regression/evidence: qualification requires audio, captions and completion from the same tool-result response.
- Fix commit: ee20dd58e701a1f705a7034c6199981022ef019f.

## 14. Test journal CUSTOM payload contract

- Severity: **minor**. Disposition: **accepted, fixed**.
- Source finding IDs: `A-packaging-config/sol#5`.
- Prior review: Related voice-matrix was previously fixed; testkit serialization shape was not compared with the projection.
- Reproduction/evidence: `src/testkit/voice.ts:12` emits value.schema/data while `src/agui/voice.ts:16` delegates to encodeAdvanced with schemaVersion/publicPayload. The baseline test journal replay has no value.publicPayload.
- Fix: Emit the same versioned public CUSTOM payload as the voice projection.
- Regression/evidence: documented versioned orchestration source wraps and replays the public CUSTOM payload.
- Fix commit: ee20dd58e701a1f705a7034c6199981022ef019f.

## 15. Manual commit capability under server VAD

- Severity: **important**. Disposition: **accepted, fixed**.
- Source finding IDs: `B-voice-core/opus#0`.
- Prior review: New live-derived capability root; the qualification record had dismissed this as probe-only.
- Reproduction/evidence: `src/voice/openai-realtime/protocol.ts:7` always configures server_vad, but session.ts:128 advertises commitInput and :135 sends a manual commit; :277 makes every provider error demote creating/cancelling responses. Qualification doc :123-126 confirms empty commits reject after VAD. A manual commit may work mid-utterance; the accepted defect is the general advertised control and unrelated-response demotion, not a claim that every manual commit fails.
- Fix: Advertise manual commit unavailable for the shipped VAD mode and reject direct use without sending; keep input_audio_buffer_commit_empty errors from demoting a response. Correct the qualification note.
- Regression/evidence: server VAD does not advertise manual commit and unrelated commit errors preserve response state.
- Fix commit: ee20dd58e701a1f705a7034c6199981022ef019f.

## 16. Failed no-execution output loses response terminal

- Severity: **important**. Disposition: **accepted, fixed**.
- Source finding IDs: `B-voice-core/sol#1`.
- Prior review: Related call-disposition, durable-tool-eligibility and response-receipts were previously fixed; optional output failure still preceded terminal commit.
- Reproduction/evidence: `src/voice/openai-realtime/session.ts:260` awaits noExecution before :264-270 clears the lane; noExecution at :122 awaits a transport send which can throw. Baseline response.done regression fails with the synthetic write error and cannot start the next response.
- Fix: Keep the failed delivery receipt unknown, report a gap, and commit observed response termination in finally independently of optional output delivery.
- Regression/evidence: observed response terminal survives a failed no-execution output.
- Fix commit: ee20dd58e701a1f705a7034c6199981022ef019f.

## 17. Response preparation blocks serialized receive queue

- Severity: **important**. Disposition: **accepted, fixed**.
- Source finding IDs: `B-voice-core/sol#2`.
- Prior review: Related provider-event-bound and response-ack-deadline were previously fixed, but prepareResponse was an unbounded callback.
- Reproduction/evidence: `src/voice/openai-realtime/session.ts:101` records a deadline then :106 awaits prepareResponse without scheduling a timer. receive and tick share ordered, so neither can process the deadline. Baseline probe observes zero timers while the callback is held.
- Fix: Bound preparation with the injected scheduler. Mark a preparation failure rejected/effect none before any response.create, distinct from an ambiguous provider write; late resolution never sends a response.
- Regression/evidence: stalled response preparation expires and its late resolution never sends a response.
- Fix commit: ee20dd58e701a1f705a7034c6199981022ef019f.

## 18. Input transcription is not enabled

- Severity: **important**. Disposition: **accepted, fixed**.
- Source finding IDs: `B-voice-core/sol#3`.
- Prior review: Prior waiting-asr and asr-reordering were fixed for injected events; shipped configuration was not enabled.
- Reproduction/evidence: `src/voice/openai-realtime/protocol.ts:7` emits format and VAD only, while session.ts:184 stores a transcription-pending marker and awaits ASR events. Baseline configuration regression throws reading missing transcription.model. OpenAI session.update reference confirms transcription is optional and lists supported models: <external-reference> .
- Fix: Enable input transcription with gpt-4o-mini-transcribe by default and a bounded supported transcriptionModel setting.
- Regression/evidence: shipped session configuration enables user input transcription.
- Fix commit: ee20dd58e701a1f705a7034c6199981022ef019f.

## 19. Blocked journal still extends playback

- Severity: **important**. Disposition: **accepted, fixed**.
- Source finding IDs: `B-voice-core/sol#4`.
- Prior review: Prior store-failure-owner, admission-fault-barrier and issued-progress were fixed, but advancePlayback lacked the shared admission checks.
- Reproduction/evidence: `src/voice/session.ts:43` blocks/stops after a journal fault; :161 guards issuePlayback but :169-173 advancePlayback checks neither blocked nor ready. Baseline injected-fault regression reports Missing expected rejection and the issued ceiling grows.
- Fix: Require an unblocked ready session before extending an issued range.
- Regression/evidence: journal failure prevents extending a playback authorization.
- Fix commit: ee20dd58e701a1f705a7034c6199981022ef019f.

## 20. Open bypasses intentional-close manual resume

- Severity: **important**. Disposition: **accepted, fixed**.
- Source finding IDs: `B-voice-core/sol#5`.
- Prior review: Prior closed-tick and recovery-policy were fixed, but the open entry point could still reopen closed state.
- Reproduction/evidence: `src/voice/session.ts:132` delegates open directly to connect, which overwrites connection with opening. Only resume at :215 has a closed/automatic guard. Baseline open-close-open regression reports Missing expected rejection.
- Fix: Reject open on closed state; retain the explicit manual resume path.
- Regression/evidence: closed sessions require manual resume on every opening path.
- Fix commit: ee20dd58e701a1f705a7034c6199981022ef019f.

## 21. PCM Buffer ownership at asynchronous/returned boundaries

- Severity: **important**. Disposition: **accepted, fixed**.
- Source finding IDs: `B-voice-core/sol#6`.
- Prior review: Related capture-bounds and stt-writer were previously fixed, but Uint8Array.slice was assumed to copy Node Buffer input.
- Reproduction/evidence: `src/voice/session.ts:143`, `src/voice/media.ts:32,44`, `src/voice/deepgram/stt.ts:43-46` and `src/voice/deepgram/aura.ts:89` retain/return input via Buffer.slice or defer copying until queue entry. Buffer.slice aliases bytes. Baseline capture/queue regressions observe [7,7] instead of submitted [1,2].
- Fix: Use owned Uint8Array copies at capture admission, queue insertion, frame decoding, STT admission and Aura output delivery.
- Regression/evidence: capture takes ownership of Node Buffers before asynchronous admission; queued and decoded PCM is independent of the submitted Buffer; direct STT takes ownership before queue entry and empty Nova finals do not poison replay ranges; Aura output PCM remains owned when a transport reuses its Buffer.
- Fix commit: ee20dd58e701a1f705a7034c6199981022ef019f.

## 22. Tool acknowledgement latency includes continuation write

- Severity: **minor**. Disposition: **accepted, fixed**.
- Source finding IDs: `C-live-probe/sol#3`.
- Prior review: New live metric boundary root; no prior disposition.
- Reproduction/evidence: `tests/live/voice.mjs:170-173` samples resultAck after await r.receive(frame). `src/voice/openai-realtime/session.ts:274` awaits promote, which awaits response.create transport completion before receive resolves. A slow continuation write therefore inflates the measured acknowledgement timestamp.
- Fix: Capture frame arrival time before awaiting the adapter and use it after successful processing of the matching function-output acknowledgement.
- Regression/evidence: qualification requires audio, captions and completion from the same tool-result response; frame-arrival placement checked statically in tests/live/voice.mjs.
- Fix commit: ee20dd58e701a1f705a7034c6199981022ef019f.

## Gates and final state

All local test/check commands sourced `<local-path>` first.

- `npm run lint`: PASS, including the final tree.
- `npm run check`: PASS, including all adapter and browser projects on the final tree.
- `node --test tests/voice/triage-regressions.test.mjs`: PASS, 16/16 after the expanded Buffer/timeout regressions.
- `node --test 'tests/voice/*.test.mjs' tests/live/harness.test.mjs tests/worklet-package.test.mjs`: PASS, 134/134 at the earlier 14-core-regression checkpoint. The final repository run below includes the two later regressions as well.
- Initial `npm test`: FAIL, 964 pass / 1 failure. `tests/adapters/claude-host/sessions.test.mjs` compiled while another test changed generated `dist`; TypeScript reported TS2307 for `#switchboard`. Its isolated rerun passed all 6 tests. No unrelated source change was made for this existing build-output race.
- `npm test -- --test-concurrency=1`: PASS, 972/972, zero failures/cancellations/skips. This runs the repository suite serially to avoid shared generated-output races.
- `git diff --check` and staged diff check: PASS.
- Required full `npm run verify`: BLOCKED. Attempted `[no remote execution] 'source <local-path> && cd <local-path> && npm run verify'`; connection failed before execution: `Could not resolve hostname local execution machine: Temporary failure in name resolution`. The repository AGENTS.md requires heavy gates on local execution machine. Local override was requested but no answer had arrived when this ledger was finalized. Full build/package/AG-UI/native-compiler gate success is therefore unverified, not claimed. No dependencies needed reinstalling for the passing installed local checks; `npm ci` was not run.
- Docker native/Codex-fixture gates were not required: no native or Codex fixture code was changed.

Commit author and committer: Matt Spurlin <mattsp1290@gmail.com>. No branch switch, rebase, reset, or push. No workflow/publishing/secrets configuration changes. No scratch probes, logs, or machine-local artifacts were committed. No paid provider or live acoustic qualification was attempted. All regression tests are durable source tests; logs remain outside the repository.

Final HEAD: ee20dd58e701a1f705a7034c6199981022ef019f.

TRIAGE-DONE | `T1-01`: Versioned orchestration source key

- Severity: **important**. Disposition: **accepted, fixed**.
- Source finding IDs: `A-packaging-config/agy#0`, `A-packaging-config/sol#0`.
- Prior review: New root; prior voice-matrix and voice-single-terminal were fixed, but did not test the documented source key.
- Reproduction/evidence: `src/agui/voice.ts:38` calls identifier(sourceKey); `src/voice/validation.ts:7` excludes @, while `README.md:171` and `src/testkit/voice.ts:11` use operatorworks.voice@1. The lead reproduction is consistent with those guards: TypeError: Invalid voice identifier.
- Fix: Permit @ at the envelope source boundary while retaining identifier length/character/prototype guards.
- Regression/evidence: documented versioned orchestration source wraps and replays the public CUSTOM payload.
- Fix commit: ee20dd58e701a1f705a7034c6199981022ef019f.

## 2. Live credential preflight

- Severity: **important**. Disposition: **accepted, fixed**.
- Source finding IDs: `A-packaging-config/agy#1`, `B-voice-core/agy#4`, `C-live-probe/agy#0`, `A-packaging-config/opus#0`, `A-packaging-config/sol#3`, `C-live-probe/opus#1`, `C-live-probe/sol#2`.
- Prior review: New dependency introduced after the prior review; no prior disposition.
- Reproduction/evidence: `tests/live/voice.mjs:19-20` checks only one key; :144 passes OPENAI_API_KEY, :148 opens the socket, :176-179 attaches/sends before the missing Deepgram key check at :183. This directly contradicts tests/live/README.md:15. No paid calls were made.
- Fix: Check all required keys before entering probe work; realtime requires both keys.
- Regression/evidence: missing required credentials skip before invoking probe work.
- Fix commit: ee20dd58e701a1f705a7034c6199981022ef019f.

## 3. Live HTTP deadline and PCM bound

- Severity: **important**. Disposition: **accepted, fixed**.
- Source finding IDs: `A-packaging-config/agy#2`, `B-voice-core/agy#4`, `C-live-probe/agy#1`, `A-packaging-config/opus#1`, `A-packaging-config/sol#4`, `B-voice-core/sol#7`, `C-live-probe/opus#0`, `C-live-probe/sol#1`.
- Prior review: New REST fetch introduced after the prior review; no prior disposition.
- Reproduction/evidence: `tests/live/voice.mjs:72` deadline closes only sockets; :184-188 fetch has no signal and buffers the entire body with arrayBuffer. It accepts empty/odd/oversized bodies before capture. This violates the documented 60-second/short-workload bounds.
- Fix: Abort HTTP work on probe deadline/cleanup, impose a 10-second request timeout, stream at most 288000 bytes, validate nonempty/even PCM, and cancel the reader/body.
- Regression/evidence: probe deadline aborts pending HTTP work and reports a local reason; input speech enforces PCM size, shape, cancellation and HTTP abort signal.
- Fix commit: ee20dd58e701a1f705a7034c6199981022ef019f.

## 4. Function-output acknowledgement documentation

- Severity: **minor**. Disposition: **accepted, fixed**.
- Source finding IDs: `A-packaging-config/agy#3`, `A-packaging-config/sol#6`.
- Prior review: Related function-output-continuation was previously fixed; the README did not follow the later added-event support.
- Reproduction/evidence: `README.md:181` lists only conversation.item.created; `src/voice/openai-realtime/session.ts:272-274` handles conversation.item.added too. The qualification record :135-136 identifies added as the observed event.
- Fix: Document both added and created alongside explicit delivery reconciliation.
- Regression/evidence: Existing function-output continuation tests plus the realtime evidence acknowledgement regression cover both vocabulary/behavior; the change itself is prose..
- Fix commit: ee20dd58e701a1f705a7034c6199981022ef019f.

## 5. Standalone worklet dependency gate

- Severity: **minor**. Disposition: **accepted, fixed**.
- Source finding IDs: `A-packaging-config/agy#4`.
- Prior review: New guard-coverage root; no prior disposition.
- Reproduction/evidence: `scripts/verify-package.mjs:140` uses /\b(?:import|require)\s*[("']/, which does not match named/default/namespace static imports. Static regex evaluation of import { x } from a module is false.
- Fix: Use one standalone-worklet validator from the installed package gate, rejecting static as well as dynamic imports and require.
- Regression/evidence: standalone worklet gate rejects every module dependency form.
- Fix commit: ee20dd58e701a1f705a7034c6199981022ef019f.

## 6. Relay public interrupt acknowledgement wait

- Severity: **critical**. Disposition: **accepted, fixed**.
- Source finding IDs: `B-voice-core/agy#0`, `B-voice-core/sol#0`.
- Prior review: Prior single-interrupt, interrupt-barrier, interrupt-retirement, latest-cutoff and truncate-current-only were fixed; the public asynchronous ACK path was missed.
- Reproduction/evidence: `src/voice/session.ts:114-126` calls truncate then immediately finishInterrupt and only retires on accepted. `src/voice/openai-realtime/session.ts:150-155` resolves truncate at send and throws from finishInterrupt while its receipt is unknown; :275-276 only acknowledges. Baseline public-command regression failed. This agrees with the lead reproduction: outcome-unknown with the generation still unretired.
- Fix: Wait outside the serialized receive queue for matching truncation receipts, using the injected two-second scheduler; release only after all unknown truncations resolve. Timeout retains the barrier and unknown receipt.
- Regression/evidence: public interruption waits for real truncation evidence without blocking receive or the next turn; missing truncate acknowledgement times out with the interruption barrier retained.
- Fix commit: ee20dd58e701a1f705a7034c6199981022ef019f.

## 7. Persisted deletion deadline clock domain

- Severity: **important**. Disposition: **accepted, fixed**.
- Source finding IDs: `B-voice-core/agy#1`.
- Prior review: Related overflow-delete, delete-promotion and response-ack-deadline were previously fixed; persisted monotonic deletion deadlines remained.
- Reproduction/evidence: `src/voice/openai-realtime/session.ts:180` persists clock.now()+2000 and :325 compares clock.now(), unlike the UTC lane/input/tool deadlines. Baseline injected-clock regression fails when UTC advances but monotonic time belongs to a new process.
- Fix: Persist and compare deletion deadlines in host UTC.
- Regression/evidence: deletion deadline survives a different process monotonic clock.
- Fix commit: ee20dd58e701a1f705a7034c6199981022ef019f.

## 8. Worklet single terminal receipt

- Severity: **important**. Disposition: **accepted, fixed**.
- Source finding IDs: `B-voice-core/agy#2`.
- Prior review: Prior short-burst-ack and retired-acks were fixed; finish/stop idempotency remained uncovered.
- Reproduction/evidence: `src/voice/browser/worklet.ts:40` emits drained for a stopped generation and does not set stopped for an already-empty queue. :60 emits another drained on the next quantum; :26 emits stopped again regardless of terminal state.
- Fix: Admit stop/finish only for a live generation and mark an immediately drained generation stopped.
- Regression/evidence: worklet terminal receipts are emitted once across stop, finish and the next quantum.
- Fix commit: ee20dd58e701a1f705a7034c6199981022ef019f.

## 9. Empty Nova finals contaminate replay window

- Severity: **important**. Disposition: **accepted, fixed**.
- Source finding IDs: `B-voice-core/agy#3`.
- Prior review: Prior nova-range and capture-window-overlap were fixed for real speech segments, but silence could still anchor the candidate inside prior confirmed audio.
- Reproduction/evidence: `src/voice/deepgram/stt.ts:73-75` adds every is_final segment including empty text to nova.start/end. :24 rejects overlap, so a silence segment in a replayed confirmed range poisons later nonoverlapping speech. Static path checked against actual code.
- Fix: Only nonempty final transcript segments contribute a candidate capture range; speech-final still confirms an existing candidate.
- Regression/evidence: direct STT takes ownership before queue entry and empty Nova finals do not poison replay ranges.
- Fix commit: ee20dd58e701a1f705a7034c6199981022ef019f.

## 10. Turn text byte-budget boundary

- Severity: **minor**. Disposition: **accepted, fixed**.
- Source finding IDs: `B-voice-core/agy#5`.
- Prior review: Related required-budgets and envelope-budget were previously fixed; this boundary was not byte-qualified.
- Reproduction/evidence: `src/voice/session.ts:178` copies the whole wrapper with boundedJson default 100000; :180 compares UTF-16 length to the textBytes budget. Exactly 100000 ASCII bytes fail on wrapper overhead; two CJK characters exceed a four-byte budget while length is only two.
- Fix: Allow bounded JSON escape/wrapper overhead and enforce the configured limit on UTF-8 text bytes. Cover exact/default, multibyte, and larger configured limits.
- Regression/evidence: turn text budget counts UTF-8 and allows the exact configured limit.
- Fix commit: ee20dd58e701a1f705a7034c6199981022ef019f.

## 11. Function-output call ID validation

- Severity: **minor**. Disposition: **accepted, fixed**.
- Source finding IDs: `B-voice-core/agy#6`.
- Prior review: Related provider-event-bound and call-id-binding were previously fixed; the added-event acknowledgement branch remained unchecked.
- Reproduction/evidence: `src/voice/openai-realtime/session.ts:273-274` tests truthiness then interpolates item.call_id into a durable receipt without identifier validation. Baseline malformed-call regression reports Missing expected rejection.
- Fix: Validate the untrusted call identifier before any acknowledgement transaction.
- Regression/evidence: function-output acknowledgements reject malformed call identifiers without journal changes.
- Fix commit: ee20dd58e701a1f705a7034c6199981022ef019f.

## 12. Capture overflow continuity

- Severity: **important**. Disposition: **accepted, fixed**.
- Source finding IDs: `A-packaging-config/sol#1`.
- Prior review: Prior browser-capture-epoch, capture-source and renderer-rate were fixed; overflow still resumed capture within the same epoch.
- Reproduction/evidence: `src/voice/browser/worklet.ts:64-67` drops a block and emits only {kind:gap}; `src/voice/browser/index.ts:61-63` advances startSample only for delivered PCM and keeps its resampler. Thus dropped samples vanish from the subsequent coordinate system.
- Fix: Report the dropped range in the device-capture domain and fence capture until a newer media attachment resets interpolation and offsets.
- Regression/evidence: capture overflow reports the discarded device range and fences capture until a new attachment.
- Fix commit: ee20dd58e701a1f705a7034c6199981022ef019f.

## 13. Live continuation evidence belongs to a response

- Severity: **important**. Disposition: **accepted, fixed**.
- Source finding IDs: `A-packaging-config/sol#2`, `C-live-probe/sol#0`.
- Prior review: New live-probe assertion root; no prior disposition.
- Reproduction/evidence: `tests/live/voice.mjs:163-164` accumulates all audio/captions, :174 counts all completed responses, and :196 combines session totals. A first response with all media plus a silent second response satisfies the predicate. Static counterexample follows directly from the condition.
- Fix: Track tool-result response IDs from response.created metadata and require its own audio, captions and completed done event plus matching output acknowledgement.
- Regression/evidence: qualification requires audio, captions and completion from the same tool-result response.
- Fix commit: ee20dd58e701a1f705a7034c6199981022ef019f.

## 14. Test journal CUSTOM payload contract

- Severity: **minor**. Disposition: **accepted, fixed**.
- Source finding IDs: `A-packaging-config/sol#5`.
- Prior review: Related voice-matrix was previously fixed; testkit serialization shape was not compared with the projection.
- Reproduction/evidence: `src/testkit/voice.ts:12` emits value.schema/data while `src/agui/voice.ts:16` delegates to encodeAdvanced with schemaVersion/publicPayload. The baseline test journal replay has no value.publicPayload.
- Fix: Emit the same versioned public CUSTOM payload as the voice projection.
- Regression/evidence: documented versioned orchestration source wraps and replays the public CUSTOM payload.
- Fix commit: ee20dd58e701a1f705a7034c6199981022ef019f.

## 15. Manual commit capability under server VAD

- Severity: **important**. Disposition: **accepted, fixed**.
- Source finding IDs: `B-voice-core/opus#0`.
- Prior review: New live-derived capability root; the qualification record had dismissed this as probe-only.
- Reproduction/evidence: `src/voice/openai-realtime/protocol.ts:7` always configures server_vad, but session.ts:128 advertises commitInput and :135 sends a manual commit; :277 makes every provider error demote creating/cancelling responses. Qualification doc :123-126 confirms empty commits reject after VAD. A manual commit may work mid-utterance; the accepted defect is the general advertised control and unrelated-response demotion, not a claim that every manual commit fails.
- Fix: Advertise manual commit unavailable for the shipped VAD mode and reject direct use without sending; keep input_audio_buffer_commit_empty errors from demoting a response. Correct the qualification note.
- Regression/evidence: server VAD does not advertise manual commit and unrelated commit errors preserve response state.
- Fix commit: ee20dd58e701a1f705a7034c6199981022ef019f.

## 16. Failed no-execution output loses response terminal

- Severity: **important**. Disposition: **accepted, fixed**.
- Source finding IDs: `B-voice-core/sol#1`.
- Prior review: Related call-disposition, durable-tool-eligibility and response-receipts were previously fixed; optional output failure still preceded terminal commit.
- Reproduction/evidence: `src/voice/openai-realtime/session.ts:260` awaits noExecution before :264-270 clears the lane; noExecution at :122 awaits a transport send which can throw. Baseline response.done regression fails with the synthetic write error and cannot start the next response.
- Fix: Keep the failed delivery receipt unknown, report a gap, and commit observed response termination in finally independently of optional output delivery.
- Regression/evidence: observed response terminal survives a failed no-execution output.
- Fix commit: ee20dd58e701a1f705a7034c6199981022ef019f.

## 17. Response preparation blocks serialized receive queue

- Severity: **important**. Disposition: **accepted, fixed**.
- Source finding IDs: `B-voice-core/sol#2`.
- Prior review: Related provider-event-bound and response-ack-deadline were previously fixed, but prepareResponse was an unbounded callback.
- Reproduction/evidence: `src/voice/openai-realtime/session.ts:101` records a deadline then :106 awaits prepareResponse without scheduling a timer. receive and tick share ordered, so neither can process the deadline. Baseline probe observes zero timers while the callback is held.
- Fix: Bound preparation with the injected scheduler. Mark a preparation failure rejected/effect none before any response.create, distinct from an ambiguous provider write; late resolution never sends a response.
- Regression/evidence: stalled response preparation expires and its late resolution never sends a response.
- Fix commit: ee20dd58e701a1f705a7034c6199981022ef019f.

## 18. Input transcription is not enabled

- Severity: **important**. Disposition: **accepted, fixed**.
- Source finding IDs: `B-voice-core/sol#3`.
- Prior review: Prior waiting-asr and asr-reordering were fixed for injected events; shipped configuration was not enabled.
- Reproduction/evidence: `src/voice/openai-realtime/protocol.ts:7` emits format and VAD only, while session.ts:184 stores a transcription-pending marker and awaits ASR events. Baseline configuration regression throws reading missing transcription.model. OpenAI session.update reference confirms transcription is optional and lists supported models: <external-reference> .
- Fix: Enable input transcription with gpt-4o-mini-transcribe by default and a bounded supported transcriptionModel setting.
- Regression/evidence: shipped session configuration enables user input transcription.
- Fix commit: ee20dd58e701a1f705a7034c6199981022ef019f.

## 19. Blocked journal still extends playback

- Severity: **important**. Disposition: **accepted, fixed**.
- Source finding IDs: `B-voice-core/sol#4`.
- Prior review: Prior store-failure-owner, admission-fault-barrier and issued-progress were fixed, but advancePlayback lacked the shared admission checks.
- Reproduction/evidence: `src/voice/session.ts:43` blocks/stops after a journal fault; :161 guards issuePlayback but :169-173 advancePlayback checks neither blocked nor ready. Baseline injected-fault regression reports Missing expected rejection and the issued ceiling grows.
- Fix: Require an unblocked ready session before extending an issued range.
- Regression/evidence: journal failure prevents extending a playback authorization.
- Fix commit: ee20dd58e701a1f705a7034c6199981022ef019f.

## 20. Open bypasses intentional-close manual resume

- Severity: **important**. Disposition: **accepted, fixed**.
- Source finding IDs: `B-voice-core/sol#5`.
- Prior review: Prior closed-tick and recovery-policy were fixed, but the open entry point could still reopen closed state.
- Reproduction/evidence: `src/voice/session.ts:132` delegates open directly to connect, which overwrites connection with opening. Only resume at :215 has a closed/automatic guard. Baseline open-close-open regression reports Missing expected rejection.
- Fix: Reject open on closed state; retain the explicit manual resume path.
- Regression/evidence: closed sessions require manual resume on every opening path.
- Fix commit: ee20dd58e701a1f705a7034c6199981022ef019f.

## 21. PCM Buffer ownership at asynchronous/returned boundaries

- Severity: **important**. Disposition: **accepted, fixed**.
- Source finding IDs: `B-voice-core/sol#6`.
- Prior review: Related capture-bounds and stt-writer were previously fixed, but Uint8Array.slice was assumed to copy Node Buffer input.
- Reproduction/evidence: `src/voice/session.ts:143`, `src/voice/media.ts:32,44`, `src/voice/deepgram/stt.ts:43-46` and `src/voice/deepgram/aura.ts:89` retain/return input via Buffer.slice or defer copying until queue entry. Buffer.slice aliases bytes. Baseline capture/queue regressions observe [7,7] instead of submitted [1,2].
- Fix: Use owned Uint8Array copies at capture admission, queue insertion, frame decoding, STT admission and Aura output delivery.
- Regression/evidence: capture takes ownership of Node Buffers before asynchronous admission; queued and decoded PCM is independent of the submitted Buffer; direct STT takes ownership before queue entry and empty Nova finals do not poison replay ranges; Aura output PCM remains owned when a transport reuses its Buffer.
- Fix commit: ee20dd58e701a1f705a7034c6199981022ef019f.

## 22. Tool acknowledgement latency includes continuation write

- Severity: **minor**. Disposition: **accepted, fixed**.
- Source finding IDs: `C-live-probe/sol#3`.
- Prior review: New live metric boundary root; no prior disposition.
- Reproduction/evidence: `tests/live/voice.mjs:170-173` samples resultAck after await r.receive(frame). `src/voice/openai-realtime/session.ts:274` awaits promote, which awaits response.create transport completion before receive resolves. A slow continuation write therefore inflates the measured acknowledgement timestamp.
- Fix: Capture frame arrival time before awaiting the adapter and use it after successful processing of the matching function-output acknowledgement.
- Regression/evidence: qualification requires audio, captions and completion from the same tool-result response; frame-arrival placement checked statically in tests/live/voice.mjs.
- Fix commit: ee20dd58e701a1f705a7034c6199981022ef019f.

## Gates and final state

All local test/check commands sourced `<local-path>` first.

- `npm run lint`: PASS, including the final tree.
- `npm run check`: PASS, including all adapter and browser projects on the final tree.
- `node --test tests/voice/triage-regressions.test.mjs`: PASS, 16/16 after the expanded Buffer/timeout regressions.
- `node --test 'tests/voice/*.test.mjs' tests/live/harness.test.mjs tests/worklet-package.test.mjs`: PASS, 134/134 at the earlier 14-core-regression checkpoint. The final repository run below includes the two later regressions as well.
- Initial `npm test`: FAIL, 964 pass / 1 failure. `tests/adapters/claude-host/sessions.test.mjs` compiled while another test changed generated `dist`; TypeScript reported TS2307 for `#switchboard`. Its isolated rerun passed all 6 tests. No unrelated source change was made for this existing build-output race.
- `npm test -- --test-concurrency=1`: PASS, 972/972, zero failures/cancellations/skips. This runs the repository suite serially to avoid shared generated-output races.
- `git diff --check` and staged diff check: PASS.
- Required full `npm run verify`: BLOCKED. Attempted `[no remote execution] 'source <local-path> && cd <local-path> && npm run verify'`; connection failed before execution: `Could not resolve hostname local execution machine: Temporary failure in name resolution`. The repository AGENTS.md requires heavy gates on local execution machine. Local override was requested but no answer had arrived when this ledger was finalized. Full build/package/AG-UI/native-compiler gate success is therefore unverified, not claimed. No dependencies needed reinstalling for the passing installed local checks; `npm ci` was not run.
- Docker native/Codex-fixture gates were not required: no native or Codex fixture code was changed.

Commit author and committer: Matt Spurlin <mattsp1290@gmail.com>. No branch switch, rebase, reset, or push. No workflow/publishing/secrets configuration changes. No scratch probes, logs, or machine-local artifacts were committed. No paid provider or live acoustic qualification was attempted. All regression tests are durable source tests; logs remain outside the repository.

Final HEAD: ee20dd58e701a1f705a7034c6199981022ef019f.

TRIAGE-DONE | Versioned orchestration source key  - Severity: **important**. Disposition: **accepted, fixed**. - Source finding IDs: `A-packaging-config/agy#0`, `A-packaging-config/sol#0`. - Prior review: New root; prior voice-matrix and voice-single-terminal were fixed, but did not test the documented source key. - Reproduction/evidence: `src/agui/voice.ts:38` calls identifier(sourceKey); `src/voice/validation.ts:7` excludes @, while `README.md:171` and `src/testkit/voice.ts:11` use operatorworks.voice@1. The lead reproduction is consistent with those guards: TypeError: Invalid voice identifier. - Fix: Permit @ at the envelope source boundary while retaining identifier length/character/prototype guards. - Regression/evidence: documented versioned orchestration source wraps and replays the public CUSTOM payload. - Fix commit: ee20dd58e701a1f705a7034c6199981022ef019f.  ## 2. Live credential preflight  - Severity: **important**. Disposition: **accepted, fixed**. - Source finding IDs: `A-packaging-config/agy#1`, `B-voice-core/agy#4`, `C-live-probe/agy#0`, `A-packaging-config/opus#0`, `A-packaging-config/sol#3`, `C-live-probe/opus#1`, `C-live-probe/sol#2`. - Prior review: New dependency introduced after the prior review; no prior disposition. - Reproduction/evidence: `tests/live/voice.mjs:19-20` checks only one key; :144 passes OPENAI_API_KEY, :148 opens the socket, :176-179 attaches/sends before the missing Deepgram key check at :183. This directly contradicts tests/live/README.md:15. No paid calls were made. - Fix: Check all required keys before entering probe work; realtime requires both keys. - Regression/evidence: missing required credentials skip before invoking probe work. - Fix commit: ee20dd58e701a1f705a7034c6199981022ef019f.  ## 3. Live HTTP deadline and PCM bound  - Severity: **important**. Disposition: **accepted, fixed**. - Source finding IDs: `A-packaging-config/agy#2`, `B-voice-core/agy#4`, `C-live-probe/agy#1`, `A-packaging-config/opus#1`, `A-packaging-config/sol#4`, `B-voice-core/sol#7`, `C-live-probe/opus#0`, `C-live-probe/sol#1`. - Prior review: New REST fetch introduced after the prior review; no prior disposition. - Reproduction/evidence: `tests/live/voice.mjs:72` deadline closes only sockets; :184-188 fetch has no signal and buffers the entire body with arrayBuffer. It accepts empty/odd/oversized bodies before capture. This violates the documented 60-second/short-workload bounds. - Fix: Abort HTTP work on probe deadline/cleanup, impose a 10-second request timeout, stream at most 288000 bytes, validate nonempty/even PCM, and cancel the reader/body. - Regression/evidence: probe deadline aborts pending HTTP work and reports a local reason; input speech enforces PCM size, shape, cancellation and HTTP abort signal. - Fix commit: ee20dd58e701a1f705a7034c6199981022ef019f.  ## 4. Function-output acknowledgement documentation  - Severity: **minor**. Disposition: **accepted, fixed**. - Source finding IDs: `A-packaging-config/agy#3`, `A-packaging-config/sol#6`. - Prior review: Related function-output-continuation was previously fixed; the README did not follow the later added-event support. - Reproduction/evidence: `README.md:181` lists only conversation.item.created; `src/voice/openai-realtime/session.ts:272-274` handles conversation.item.added too. The qualification record :135-136 identifies added as the observed event. - Fix: Document both added and created alongside explicit delivery reconciliation. - Regression/evidence: Existing function-output continuation tests plus the realtime evidence acknowledgement regression cover both vocabulary/behavior; the change itself is prose.. - Fix commit: ee20dd58e701a1f705a7034c6199981022ef019f.  ## 5. Standalone worklet dependency gate  - Severity: **minor**. Disposition: **accepted, fixed**. - Source finding IDs: `A-packaging-config/agy#4`. - Prior review: New guard-coverage root; no prior disposition. - Reproduction/evidence: `scripts/verify-package.mjs:140` uses /\b(?:import/require)\s*[("']/, which does not match named/default/namespace static imports. Static regex evaluation of import { x } from a module is false. - Fix: Use one standalone-worklet validator from the installed package gate, rejecting static as well as dynamic imports and require. - Regression/evidence: standalone worklet gate rejects every module dependency form. - Fix commit: ee20dd58e701a1f705a7034c6199981022ef019f.  ## 6. Relay public interrupt acknowledgement wait  - Severity: **critical**. Disposition: **accepted, fixed**. - Source finding IDs: `B-voice-core/agy#0`, `B-voice-core/sol#0`. - Prior review: Prior single-interrupt, interrupt-barrier, interrupt-retirement, latest-cutoff and truncate-current-only were fixed; the public asynchronous ACK path was missed. - Reproduction/evidence: `src/voice/session.ts:114-126` calls truncate then immediately finishInterrupt and only retires on accepted. `src/voice/openai-realtime/session.ts:150-155` resolves truncate at send and throws from finishInterrupt while its receipt is unknown; :275-276 only acknowledges. Baseline public-command regression failed. This agrees with the lead reproduction: outcome-unknown with the generation still unretired. - Fix: Wait outside the serialized receive queue for matching truncation receipts, using the injected two-second scheduler; release only after all unknown truncations resolve. Timeout retains the barrier and unknown receipt. - Regression/evidence: public interruption waits for real truncation evidence without blocking receive or the next turn; missing truncate acknowledgement times out with the interruption barrier retained. - Fix commit: ee20dd58e701a1f705a7034c6199981022ef019f.  ## 7. Persisted deletion deadline clock domain  - Severity: **important**. Disposition: **accepted, fixed**. - Source finding IDs: `B-voice-core/agy#1`. - Prior review: Related overflow-delete, delete-promotion and response-ack-deadline were previously fixed; persisted monotonic deletion deadlines remained. - Reproduction/evidence: `src/voice/openai-realtime/session.ts:180` persists clock.now()+2000 and :325 compares clock.now(), unlike the UTC lane/input/tool deadlines. Baseline injected-clock regression fails when UTC advances but monotonic time belongs to a new process. - Fix: Persist and compare deletion deadlines in host UTC. - Regression/evidence: deletion deadline survives a different process monotonic clock. - Fix commit: ee20dd58e701a1f705a7034c6199981022ef019f.  ## 8. Worklet single terminal receipt  - Severity: **important**. Disposition: **accepted, fixed**. - Source finding IDs: `B-voice-core/agy#2`. - Prior review: Prior short-burst-ack and retired-acks were fixed; finish/stop idempotency remained uncovered. - Reproduction/evidence: `src/voice/browser/worklet.ts:40` emits drained for a stopped generation and does not set stopped for an already-empty queue. :60 emits another drained on the next quantum; :26 emits stopped again regardless of terminal state. - Fix: Admit stop/finish only for a live generation and mark an immediately drained generation stopped. - Regression/evidence: worklet terminal receipts are emitted once across stop, finish and the next quantum. - Fix commit: ee20dd58e701a1f705a7034c6199981022ef019f.  ## 9. Empty Nova finals contaminate replay window  - Severity: **important**. Disposition: **accepted, fixed**. - Source finding IDs: `B-voice-core/agy#3`. - Prior review: Prior nova-range and capture-window-overlap were fixed for real speech segments, but silence could still anchor the candidate inside prior confirmed audio. - Reproduction/evidence: `src/voice/deepgram/stt.ts:73-75` adds every is_final segment including empty text to nova.start/end. :24 rejects overlap, so a silence segment in a replayed confirmed range poisons later nonoverlapping speech. Static path checked against actual code. - Fix: Only nonempty final transcript segments contribute a candidate capture range; speech-final still confirms an existing candidate. - Regression/evidence: direct STT takes ownership before queue entry and empty Nova finals do not poison replay ranges. - Fix commit: ee20dd58e701a1f705a7034c6199981022ef019f.  ## 10. Turn text byte-budget boundary  - Severity: **minor**. Disposition: **accepted, fixed**. - Source finding IDs: `B-voice-core/agy#5`. - Prior review: Related required-budgets and envelope-budget were previously fixed; this boundary was not byte-qualified. - Reproduction/evidence: `src/voice/session.ts:178` copies the whole wrapper with boundedJson default 100000; :180 compares UTF-16 length to the textBytes budget. Exactly 100000 ASCII bytes fail on wrapper overhead; two CJK characters exceed a four-byte budget while length is only two. - Fix: Allow bounded JSON escape/wrapper overhead and enforce the configured limit on UTF-8 text bytes. Cover exact/default, multibyte, and larger configured limits. - Regression/evidence: turn text budget counts UTF-8 and allows the exact configured limit. - Fix commit: ee20dd58e701a1f705a7034c6199981022ef019f.  ## 11. Function-output call ID validation  - Severity: **minor**. Disposition: **accepted, fixed**. - Source finding IDs: `B-voice-core/agy#6`. - Prior review: Related provider-event-bound and call-id-binding were previously fixed; the added-event acknowledgement branch remained unchecked. - Reproduction/evidence: `src/voice/openai-realtime/session.ts:273-274` tests truthiness then interpolates item.call_id into a durable receipt without identifier validation. Baseline malformed-call regression reports Missing expected rejection. - Fix: Validate the untrusted call identifier before any acknowledgement transaction. - Regression/evidence: function-output acknowledgements reject malformed call identifiers without journal changes. - Fix commit: ee20dd58e701a1f705a7034c6199981022ef019f.  ## 12. Capture overflow continuity  - Severity: **important**. Disposition: **accepted, fixed**. - Source finding IDs: `A-packaging-config/sol#1`. - Prior review: Prior browser-capture-epoch, capture-source and renderer-rate were fixed; overflow still resumed capture within the same epoch. - Reproduction/evidence: `src/voice/browser/worklet.ts:64-67` drops a block and emits only {kind:gap}; `src/voice/browser/index.ts:61-63` advances startSample only for delivered PCM and keeps its resampler. Thus dropped samples vanish from the subsequent coordinate system. - Fix: Report the dropped range in the device-capture domain and fence capture until a newer media attachment resets interpolation and offsets. - Regression/evidence: capture overflow reports the discarded device range and fences capture until a new attachment. - Fix commit: ee20dd58e701a1f705a7034c6199981022ef019f.  ## 13. Live continuation evidence belongs to a response  - Severity: **important**. Disposition: **accepted, fixed**. - Source finding IDs: `A-packaging-config/sol#2`, `C-live-probe/sol#0`. - Prior review: New live-probe assertion root; no prior disposition. - Reproduction/evidence: `tests/live/voice.mjs:163-164` accumulates all audio/captions, :174 counts all completed responses, and :196 combines session totals. A first response with all media plus a silent second response satisfies the predicate. Static counterexample follows directly from the condition. - Fix: Track tool-result response IDs from response.created metadata and require its own audio, captions and completed done event plus matching output acknowledgement. - Regression/evidence: qualification requires audio, captions and completion from the same tool-result response. - Fix commit: ee20dd58e701a1f705a7034c6199981022ef019f.  ## 14. Test journal CUSTOM payload contract  - Severity: **minor**. Disposition: **accepted, fixed**. - Source finding IDs: `A-packaging-config/sol#5`. - Prior review: Related voice-matrix was previously fixed; testkit serialization shape was not compared with the projection. - Reproduction/evidence: `src/testkit/voice.ts:12` emits value.schema/data while `src/agui/voice.ts:16` delegates to encodeAdvanced with schemaVersion/publicPayload. The baseline test journal replay has no value.publicPayload. - Fix: Emit the same versioned public CUSTOM payload as the voice projection. - Regression/evidence: documented versioned orchestration source wraps and replays the public CUSTOM payload. - Fix commit: ee20dd58e701a1f705a7034c6199981022ef019f.  ## 15. Manual commit capability under server VAD  - Severity: **important**. Disposition: **accepted, fixed**. - Source finding IDs: `B-voice-core/opus#0`. - Prior review: New live-derived capability root; the qualification record had dismissed this as probe-only. - Reproduction/evidence: `src/voice/openai-realtime/protocol.ts:7` always configures server_vad, but session.ts:128 advertises commitInput and :135 sends a manual commit; :277 makes every provider error demote creating/cancelling responses. Qualification doc :123-126 confirms empty commits reject after VAD. A manual commit may work mid-utterance; the accepted defect is the general advertised control and unrelated-response demotion, not a claim that every manual commit fails. - Fix: Advertise manual commit unavailable for the shipped VAD mode and reject direct use without sending; keep input_audio_buffer_commit_empty errors from demoting a response. Correct the qualification note. - Regression/evidence: server VAD does not advertise manual commit and unrelated commit errors preserve response state. - Fix commit: ee20dd58e701a1f705a7034c6199981022ef019f.  ## 16. Failed no-execution output loses response terminal  - Severity: **important**. Disposition: **accepted, fixed**. - Source finding IDs: `B-voice-core/sol#1`. - Prior review: Related call-disposition, durable-tool-eligibility and response-receipts were previously fixed; optional output failure still preceded terminal commit. - Reproduction/evidence: `src/voice/openai-realtime/session.ts:260` awaits noExecution before :264-270 clears the lane; noExecution at :122 awaits a transport send which can throw. Baseline response.done regression fails with the synthetic write error and cannot start the next response. - Fix: Keep the failed delivery receipt unknown, report a gap, and commit observed response termination in finally independently of optional output delivery. - Regression/evidence: observed response terminal survives a failed no-execution output. - Fix commit: ee20dd58e701a1f705a7034c6199981022ef019f.  ## 17. Response preparation blocks serialized receive queue  - Severity: **important**. Disposition: **accepted, fixed**. - Source finding IDs: `B-voice-core/sol#2`. - Prior review: Related provider-event-bound and response-ack-deadline were previously fixed, but prepareResponse was an unbounded callback. - Reproduction/evidence: `src/voice/openai-realtime/session.ts:101` records a deadline then :106 awaits prepareResponse without scheduling a timer. receive and tick share ordered, so neither can process the deadline. Baseline probe observes zero timers while the callback is held. - Fix: Bound preparation with the injected scheduler. Mark a preparation failure rejected/effect none before any response.create, distinct from an ambiguous provider write; late resolution never sends a response. - Regression/evidence: stalled response preparation expires and its late resolution never sends a response. - Fix commit: ee20dd58e701a1f705a7034c6199981022ef019f.  ## 18. Input transcription is not enabled  - Severity: **important**. Disposition: **accepted, fixed**. - Source finding IDs: `B-voice-core/sol#3`. - Prior review: Prior waiting-asr and asr-reordering were fixed for injected events; shipped configuration was not enabled. - Reproduction/evidence: `src/voice/openai-realtime/protocol.ts:7` emits format and VAD only, while session.ts:184 stores a transcription-pending marker and awaits ASR events. Baseline configuration regression throws reading missing transcription.model. OpenAI session.update reference confirms transcription is optional and lists supported models: <external-reference> . - Fix: Enable input transcription with gpt-4o-mini-transcribe by default and a bounded supported transcriptionModel setting. - Regression/evidence: shipped session configuration enables user input transcription. - Fix commit: ee20dd58e701a1f705a7034c6199981022ef019f.  ## 19. Blocked journal still extends playback  - Severity: **important**. Disposition: **accepted, fixed**. - Source finding IDs: `B-voice-core/sol#4`. - Prior review: Prior store-failure-owner, admission-fault-barrier and issued-progress were fixed, but advancePlayback lacked the shared admission checks. - Reproduction/evidence: `src/voice/session.ts:43` blocks/stops after a journal fault; :161 guards issuePlayback but :169-173 advancePlayback checks neither blocked nor ready. Baseline injected-fault regression reports Missing expected rejection and the issued ceiling grows. - Fix: Require an unblocked ready session before extending an issued range. - Regression/evidence: journal failure prevents extending a playback authorization. - Fix commit: ee20dd58e701a1f705a7034c6199981022ef019f.  ## 20. Open bypasses intentional-close manual resume  - Severity: **important**. Disposition: **accepted, fixed**. - Source finding IDs: `B-voice-core/sol#5`. - Prior review: Prior closed-tick and recovery-policy were fixed, but the open entry point could still reopen closed state. - Reproduction/evidence: `src/voice/session.ts:132` delegates open directly to connect, which overwrites connection with opening. Only resume at :215 has a closed/automatic guard. Baseline open-close-open regression reports Missing expected rejection. - Fix: Reject open on closed state; retain the explicit manual resume path. - Regression/evidence: closed sessions require manual resume on every opening path. - Fix commit: ee20dd58e701a1f705a7034c6199981022ef019f.  ## 21. PCM Buffer ownership at asynchronous/returned boundaries  - Severity: **important**. Disposition: **accepted, fixed**. - Source finding IDs: `B-voice-core/sol#6`. - Prior review: Related capture-bounds and stt-writer were previously fixed, but Uint8Array.slice was assumed to copy Node Buffer input. - Reproduction/evidence: `src/voice/session.ts:143`, `src/voice/media.ts:32,44`, `src/voice/deepgram/stt.ts:43-46` and `src/voice/deepgram/aura.ts:89` retain/return input via Buffer.slice or defer copying until queue entry. Buffer.slice aliases bytes. Baseline capture/queue regressions observe [7,7] instead of submitted [1,2]. - Fix: Use owned Uint8Array copies at capture admission, queue insertion, frame decoding, STT admission and Aura output delivery. - Regression/evidence: capture takes ownership of Node Buffers before asynchronous admission; queued and decoded PCM is independent of the submitted Buffer; direct STT takes ownership before queue entry and empty Nova finals do not poison replay ranges; Aura output PCM remains owned when a transport reuses its Buffer. - Fix commit: ee20dd58e701a1f705a7034c6199981022ef019f.  ## 22. Tool acknowledgement latency includes continuation write  - Severity: **minor**. Disposition: **accepted, fixed**. - Source finding IDs: `C-live-probe/sol#3`. - Prior review: New live metric boundary root; no prior disposition. - Reproduction/evidence: `tests/live/voice.mjs:170-173` samples resultAck after await r.receive(frame). `src/voice/openai-realtime/session.ts:274` awaits promote, which awaits response.create transport completion before receive resolves. A slow continuation write therefore inflates the measured acknowledgement timestamp. - Fix: Capture frame arrival time before awaiting the adapter and use it after successful processing of the matching function-output acknowledgement. - Regression/evidence: qualification requires audio, captions and completion from the same tool-result response; frame-arrival placement checked statically in tests/live/voice.mjs. - Fix commit: ee20dd58e701a1f705a7034c6199981022ef019f.  ## Gates and final state  All local test/check commands sourced `<local-path>` first.  - `npm run lint`: PASS, including the final tree. - `npm run check`: PASS, including all adapter and browser projects on the final tree. - `node --test tests/voice/triage-regressions.test.mjs`: PASS, 16/16 after the expanded Buffer/timeout regressions. - `node --test 'tests/voice/*.test.mjs' tests/live/harness.test.mjs tests/worklet-package.test.mjs`: PASS, 134/134 at the earlier 14-core-regression checkpoint. The final repository run below includes the two later regressions as well. - Initial `npm test`: FAIL, 964 pass / 1 failure. `tests/adapters/claude-host/sessions.test.mjs` compiled while another test changed generated `dist`; TypeScript reported TS2307 for `#switchboard`. Its isolated rerun passed all 6 tests. No unrelated source change was made for this existing build-output race. - `npm test -- --test-concurrency=1`: PASS, 972/972, zero failures/cancellations/skips. This runs the repository suite serially to avoid shared generated-output races. - `git diff --check` and staged diff check: PASS. - Required full `npm run verify`: BLOCKED. Attempted `[no remote execution] 'source <local-path> && cd <local-path> && npm run verify'`; connection failed before execution: `Could not resolve hostname local execution machine: Temporary failure in name resolution`. The repository AGENTS.md requires heavy gates on local execution machine. Local override was requested but no answer had arrived when this ledger was finalized. Full build/package/AG-UI/native-compiler gate success is therefore unverified, not claimed. No dependencies needed reinstalling for the passing installed local checks; `npm ci` was not run. - Docker native/Codex-fixture gates were not required: no native or Codex fixture code was changed.  Commit author and committer: Matt Spurlin <mattsp1290@gmail.com>. No branch switch, rebase, reset, or push. No workflow/publishing/secrets configuration changes. No scratch probes, logs, or machine-local artifacts were committed. No paid provider or live acoustic qualification was attempted. All regression tests are durable source tests; logs remain outside the repository.  Final HEAD: ee20dd58e701a1f705a7034c6199981022ef019f.  TRIAGE-DONE |
| [TRIAGE2.md §1](research/evidence/TRIAGE2.md) — Interrupted playback retirement and next-turn failure isolation

- Severity: important. Sources: `agy-1#0`, `agy-1#1`, `sol#0`, and coverage request `opus#2`.
- Disposition: accepted, fixed.
- Baseline reproduction: scratch tests against an archived copy of the baseline source, using the real session, journal, provider adapter and manual scheduler, reproduced late-ACK recovery leaving generation g.retiredAt null and capture gated; both preparation and provider-send failure during promotion made the public interrupt outcome-unknown. These are executable state/receipt assertions, not the reviewers' proposed commands.
- The concurrent truncated-ACK test already passed on baseline: receipt accepted, two response.create writes, zero outstanding manual timers. The claimed coverage gap was confirmed, while the behavior itself was correct.
- Fix: persist the generations captured by clear; retire that set and publish listening/speaking evidence in the same transaction that releases the barrier, before promotion. This also runs on a later direct finishInterrupt call. Catch only promotion failures already committed and reported through onGap; journal or other unexpected errors still propagate. A repeated finish call cannot retire the next generation. The original unknown control receipt remains historical evidence, documented in README.
- Regression evidence: late recovery restores capture without a renderer terminal ACK, publishes listening evidence, and preserves subsequently issued playback; next-turn preparation and send failures retain an accepted interrupt; ACK during the wait releases receive and leaves no timers.
- Fix commit: 536d6e8278aa5b023042625e97a502966174ee09.

## 2. Expired preparation retains effectful grant/context access

- Severity: important. Source: `sol#1`.
- Disposition: accepted, fixed.
- Baseline reproduction: hold preparation a, expire its manual timer, activate response b, then release a. Separate scratch cases observed a grant write fulfilling and context insertion fulfilling. Additional probes delayed journal reduction and provider writer entry across expiry; baseline admitted the queued grant and lacked grant revocation / provider fencing.
- Fix: prepareResponse receives an expiring scope bound to its durable response reference. Expiry closes synchronously with the deadline callback, and callback completion also closes it. Grant reduction checks that scope for preparing responses, rejects failed/rejected response intents and mismatched scopes, and failed preparation revokes its unused grants. Context intent checks the grant/scope/lane inside its journal transaction and checks scope again at physical synchronous provider writer entry. README documents passing scope to both APIs. Existing explicit host grants outside a preparation callback remain supported; they cannot grant against a failed preparation.
- Regression evidence: late grant and context calls reject after another response is active; already queued journal/provider writes cannot cross their boundaries after expiry. The successful pre-response grant/context/tool lifecycle regression uses the new scope.
- Fix commit: 536d6e8278aa5b023042625e97a502966174ee09.

## 3. UTC deletion grace extends on wall-clock rollback

- Severity: important. Source: `sol#3`.
- Disposition: accepted, fixed.
- Baseline reproduction: reject an input at UTC 10000, advance monotonic time 2500 ms, step wall time backward 5000 ms, tick; the expected replacement gap was absent and the barrier remained.
- Fix: provider deadlines stay persisted in UTC but use a nondecreasing UTC estimate advanced by monotonic elapsed time. It continues advancing after a forward wall step followed by rollback as well. The same helper is used at provider deadline creation and comparison boundaries.
- Regression evidence: deletion grace expires across rollback, both with and without a preceding forward wall step. The existing restart/different-process-monotonic-clock regression also passes.
- Fix commit: 536d6e8278aa5b023042625e97a502966174ee09.

## 4. Preparation consumes the response creation acknowledgement window

- Severity: important (Opus rated minor; Sol rated important). Sources: `opus#0`, `sol#2`.
- Disposition: accepted, fixed.
- Baseline reproduction: complete preparation after 1950 ms, send response.create, advance 75 ms, tick; baseline phase was unknown rather than creating and emitted response-create-unknown.
- Fix: persist a preparation phase on the response operation, then start the creation acknowledgement deadline after successful preparation immediately before response.create. README describes separate two-second preparation and acknowledgement windows.
- Regression evidence: no gap 75 ms after the send; a missing acknowledgement still expires after its full two-second window.
- Fix commit: 536d6e8278aa5b023042625e97a502966174ee09.

## 5. Device capture overflow coordinates omit muted/suppressed quanta

- Severity: minor. Sources: `opus#1`, `sol#5`.
- Disposition: accepted, fixed.
- Baseline reproduction: scratch copy of the real VM worklet/browser integration test processes ten muted quanta before overflowing. Baseline reports [11904, 12032), omitting the preceding 1280 device samples; expected device range was [13184, 13312).
- Fix: advance the device cursor for every attached input quantum before capture admission gating. The API comment and README distinguish device-rate overflow coordinates from admitted resampled onCapture coordinates at inputRate. Both worklet and browser forward the same device-rate overflow range; new attachment resets both cursors.
- Regression evidence: durable integration test includes ten muted and two playback-suppressed quanta, expects [13440, 13568), fences capture after overflow, and restarts delivered PCM offsets at zero under a new attachment.
- Fix commit: 536d6e8278aa5b023042625e97a502966174ee09.

## 6. Standalone worklet dependency detection misses syntax and misreads comments

- Severity: minor. Sources: `agy-1#3`, `sol#6`.
- Disposition: accepted, fixed.
- Baseline reproduction: standalone validator accepted named/star re-exports and import with a block comment between tokens, but rejected a harmless line comment mentioning import helpers.
- Fix: tokenize JavaScript with the already pinned TypeScript scanner, skipping comment trivia and treating string literals as tokens; inspect import, require-call and re-export token forms. No dependency or publishing configuration change.
- Regression evidence: named/default/namespace/side-effect/dynamic imports, require, named/star/namespace re-exports and comment-separated forms reject. Comment/string prose and local export {} pass.
- Fix commit: 536d6e8278aa5b023042625e97a502966174ee09.

## 7. Input-speech failures lose local redacted diagnostics

- Severity: minor. Sources: `agy-1#2`, `sol#7`.
- Disposition: accepted, fixed.
- Baseline reproduction: mocked HTTP 401 and oversized PCM inside the real probe both produced reason assertion-or-adapter, despite fetchInputSpeech throwing a local code. The timeout catch had the same missing fail recording path.
- Fix: pass the harness fail recorder into fetchInputSpeech and record local HTTP status, invalid-PCM and timeout codes before rethrowing. Provider bodies and exception messages remain absent from reports. This changes test-harness diagnostic plumbing only, not credential or secrets handling.
- Regression evidence: probe output retains input-speech-tts-http-401, input-speech-pcm-invalid and input-speech-timeout; a synthetic private provider body never appears in metrics.
- Fix commit: 536d6e8278aa5b023042625e97a502966174ee09.

## 8. Live continuation predicate accepts media rejected by the adapter

- Severity: important. Source: `sol#4`.
- Disposition: accepted, fixed.
- Baseline reproduction: real adapter plus fake transport, input response with accepted media, acknowledged tool output, then completed tool-result-tagged response with the wrong input_ref and raw media. Baseline evidence.complete became true although the adapter cancelled that response and the genuine continuation remained creating. The scratch regression failed at the required false predicate assertion.
- Fix: associate outgoing continuation input_ref with its sent/acknowledged function call. Track candidate response IDs by that reference; count media exclusively from actual adapter audio/caption callbacks carrying the provider response ID, and require a completed terminal for the same ID. Captions now share active/unfenced admission with audio. Observe raw evidence at frame arrival before ordered processing so accepted callbacks cannot race candidate registration and ACK latency excludes continuation send work. The pure evidence helper resides with voice fixtures so installed-package scenarios exercise the same predicate.
- Regression evidence: wrong input_ref and duplicate provider IDs with matching metadata cannot pass; both are cancelled and provide no accepted media. The genuine continuation needs both accepted media kinds and its own completed terminal. README/qualification notes distinguish controlled evidence from paid provider qualification.
- Fix commit: 536d6e8278aa5b023042625e97a502966174ee09.

## Gates and final state

All test/check commands sourced the requested notrace environment first. No npm commands that mutate generated output ran concurrently with another npm command.

- `npm run lint`: PASS on final source tree.
- `npm run check`: PASS on final source tree, including all adapter/browser projects.
- Voice group: `node --test --test-concurrency=1 'tests/voice/*.test.mjs' tests/live/harness.test.mjs tests/worklet-package.test.mjs`: PASS, 149/149. Includes 12 new review2 core/integration regressions, one new harness diagnostic regression, expanded existing browser/worklet/predicate cases, and the existing restart-clock regression.
- Requested `npm test -- --test-concurrency=1`: FAIL, 979 passed / 1 failed file (the six Claude host session cases never started). It reproduced the existing generated-output race: the Claude host compiler could not find #switchboard declarations. Its isolated rerun passed 6/6.
- The exact npm script appends the concurrency option after the positional glob. A separate two-file scratch probe demonstrated overlapping start/start/end/end with that order, versus start/end/start/end when the flag precedes the glob. No package-script or publishing configuration was changed.
- `NODE_OPTIONS=--test-concurrency=1` was refused by Node before test execution. A direct runner with the flag before the glob passed 984/985; only the package scenario failed because direct invocation lacked npm_execpath. This was an invocation/environment issue, not a source regression.
- Final corrected serial npm environment: `npm exec --call 'node --import ./tests/support/native-sdk-tripwire.mjs --test --test-concurrency=1 "tests/**/*.test.mjs"'`: PASS, 985/985, no failures/cancellations/skips (99.4 seconds). Includes the packed-package consumer gate and its 143 installed voice scenarios. This uses the same test runner/preload/glob as npm test, puts the concurrency flag before the glob, and preserves npm_execpath for package checks.
- `git diff --check`: PASS; final staged diff check PASS.
- Full `npm run verify`: deliberately NOT RUN, per task instruction; the lead owns it. Docker native/Codex-fixture gates were not needed because no native/Codex fixture code changed. No paid provider or live acoustic qualification was run.

No branch switch, rebase, reset, or push. No workflow, publishing configuration, or secrets-handling changes. Scratch reproductions and logs stayed outside the repository. Author and committer: Matt Spurlin <mattsp1290@gmail.com>.

Final HEAD: 536d6e8278aa5b023042625e97a502966174ee09.


Working tree clean after commit; branch remains `op/sb85-rebase`.

TRIAGE2-DONE | `T2-01`: Interrupted playback retirement and next-turn failure isolation

- Severity: important. Sources: `agy-1#0`, `agy-1#1`, `sol#0`, and coverage request `opus#2`.
- Disposition: accepted, fixed.
- Baseline reproduction: scratch tests against an archived copy of the baseline source, using the real session, journal, provider adapter and manual scheduler, reproduced late-ACK recovery leaving generation g.retiredAt null and capture gated; both preparation and provider-send failure during promotion made the public interrupt outcome-unknown. These are executable state/receipt assertions, not the reviewers' proposed commands.
- The concurrent truncated-ACK test already passed on baseline: receipt accepted, two response.create writes, zero outstanding manual timers. The claimed coverage gap was confirmed, while the behavior itself was correct.
- Fix: persist the generations captured by clear; retire that set and publish listening/speaking evidence in the same transaction that releases the barrier, before promotion. This also runs on a later direct finishInterrupt call. Catch only promotion failures already committed and reported through onGap; journal or other unexpected errors still propagate. A repeated finish call cannot retire the next generation. The original unknown control receipt remains historical evidence, documented in README.
- Regression evidence: late recovery restores capture without a renderer terminal ACK, publishes listening evidence, and preserves subsequently issued playback; next-turn preparation and send failures retain an accepted interrupt; ACK during the wait releases receive and leaves no timers.
- Fix commit: 536d6e8278aa5b023042625e97a502966174ee09.

## 2. Expired preparation retains effectful grant/context access

- Severity: important. Source: `sol#1`.
- Disposition: accepted, fixed.
- Baseline reproduction: hold preparation a, expire its manual timer, activate response b, then release a. Separate scratch cases observed a grant write fulfilling and context insertion fulfilling. Additional probes delayed journal reduction and provider writer entry across expiry; baseline admitted the queued grant and lacked grant revocation / provider fencing.
- Fix: prepareResponse receives an expiring scope bound to its durable response reference. Expiry closes synchronously with the deadline callback, and callback completion also closes it. Grant reduction checks that scope for preparing responses, rejects failed/rejected response intents and mismatched scopes, and failed preparation revokes its unused grants. Context intent checks the grant/scope/lane inside its journal transaction and checks scope again at physical synchronous provider writer entry. README documents passing scope to both APIs. Existing explicit host grants outside a preparation callback remain supported; they cannot grant against a failed preparation.
- Regression evidence: late grant and context calls reject after another response is active; already queued journal/provider writes cannot cross their boundaries after expiry. The successful pre-response grant/context/tool lifecycle regression uses the new scope.
- Fix commit: 536d6e8278aa5b023042625e97a502966174ee09.

## 3. UTC deletion grace extends on wall-clock rollback

- Severity: important. Source: `sol#3`.
- Disposition: accepted, fixed.
- Baseline reproduction: reject an input at UTC 10000, advance monotonic time 2500 ms, step wall time backward 5000 ms, tick; the expected replacement gap was absent and the barrier remained.
- Fix: provider deadlines stay persisted in UTC but use a nondecreasing UTC estimate advanced by monotonic elapsed time. It continues advancing after a forward wall step followed by rollback as well. The same helper is used at provider deadline creation and comparison boundaries.
- Regression evidence: deletion grace expires across rollback, both with and without a preceding forward wall step. The existing restart/different-process-monotonic-clock regression also passes.
- Fix commit: 536d6e8278aa5b023042625e97a502966174ee09.

## 4. Preparation consumes the response creation acknowledgement window

- Severity: important (Opus rated minor; Sol rated important). Sources: `opus#0`, `sol#2`.
- Disposition: accepted, fixed.
- Baseline reproduction: complete preparation after 1950 ms, send response.create, advance 75 ms, tick; baseline phase was unknown rather than creating and emitted response-create-unknown.
- Fix: persist a preparation phase on the response operation, then start the creation acknowledgement deadline after successful preparation immediately before response.create. README describes separate two-second preparation and acknowledgement windows.
- Regression evidence: no gap 75 ms after the send; a missing acknowledgement still expires after its full two-second window.
- Fix commit: 536d6e8278aa5b023042625e97a502966174ee09.

## 5. Device capture overflow coordinates omit muted/suppressed quanta

- Severity: minor. Sources: `opus#1`, `sol#5`.
- Disposition: accepted, fixed.
- Baseline reproduction: scratch copy of the real VM worklet/browser integration test processes ten muted quanta before overflowing. Baseline reports [11904, 12032), omitting the preceding 1280 device samples; expected device range was [13184, 13312).
- Fix: advance the device cursor for every attached input quantum before capture admission gating. The API comment and README distinguish device-rate overflow coordinates from admitted resampled onCapture coordinates at inputRate. Both worklet and browser forward the same device-rate overflow range; new attachment resets both cursors.
- Regression evidence: durable integration test includes ten muted and two playback-suppressed quanta, expects [13440, 13568), fences capture after overflow, and restarts delivered PCM offsets at zero under a new attachment.
- Fix commit: 536d6e8278aa5b023042625e97a502966174ee09.

## 6. Standalone worklet dependency detection misses syntax and misreads comments

- Severity: minor. Sources: `agy-1#3`, `sol#6`.
- Disposition: accepted, fixed.
- Baseline reproduction: standalone validator accepted named/star re-exports and import with a block comment between tokens, but rejected a harmless line comment mentioning import helpers.
- Fix: tokenize JavaScript with the already pinned TypeScript scanner, skipping comment trivia and treating string literals as tokens; inspect import, require-call and re-export token forms. No dependency or publishing configuration change.
- Regression evidence: named/default/namespace/side-effect/dynamic imports, require, named/star/namespace re-exports and comment-separated forms reject. Comment/string prose and local export {} pass.
- Fix commit: 536d6e8278aa5b023042625e97a502966174ee09.

## 7. Input-speech failures lose local redacted diagnostics

- Severity: minor. Sources: `agy-1#2`, `sol#7`.
- Disposition: accepted, fixed.
- Baseline reproduction: mocked HTTP 401 and oversized PCM inside the real probe both produced reason assertion-or-adapter, despite fetchInputSpeech throwing a local code. The timeout catch had the same missing fail recording path.
- Fix: pass the harness fail recorder into fetchInputSpeech and record local HTTP status, invalid-PCM and timeout codes before rethrowing. Provider bodies and exception messages remain absent from reports. This changes test-harness diagnostic plumbing only, not credential or secrets handling.
- Regression evidence: probe output retains input-speech-tts-http-401, input-speech-pcm-invalid and input-speech-timeout; a synthetic private provider body never appears in metrics.
- Fix commit: 536d6e8278aa5b023042625e97a502966174ee09.

## 8. Live continuation predicate accepts media rejected by the adapter

- Severity: important. Source: `sol#4`.
- Disposition: accepted, fixed.
- Baseline reproduction: real adapter plus fake transport, input response with accepted media, acknowledged tool output, then completed tool-result-tagged response with the wrong input_ref and raw media. Baseline evidence.complete became true although the adapter cancelled that response and the genuine continuation remained creating. The scratch regression failed at the required false predicate assertion.
- Fix: associate outgoing continuation input_ref with its sent/acknowledged function call. Track candidate response IDs by that reference; count media exclusively from actual adapter audio/caption callbacks carrying the provider response ID, and require a completed terminal for the same ID. Captions now share active/unfenced admission with audio. Observe raw evidence at frame arrival before ordered processing so accepted callbacks cannot race candidate registration and ACK latency excludes continuation send work. The pure evidence helper resides with voice fixtures so installed-package scenarios exercise the same predicate.
- Regression evidence: wrong input_ref and duplicate provider IDs with matching metadata cannot pass; both are cancelled and provide no accepted media. The genuine continuation needs both accepted media kinds and its own completed terminal. README/qualification notes distinguish controlled evidence from paid provider qualification.
- Fix commit: 536d6e8278aa5b023042625e97a502966174ee09.

## Gates and final state

All test/check commands sourced the requested notrace environment first. No npm commands that mutate generated output ran concurrently with another npm command.

- `npm run lint`: PASS on final source tree.
- `npm run check`: PASS on final source tree, including all adapter/browser projects.
- Voice group: `node --test --test-concurrency=1 'tests/voice/*.test.mjs' tests/live/harness.test.mjs tests/worklet-package.test.mjs`: PASS, 149/149. Includes 12 new review2 core/integration regressions, one new harness diagnostic regression, expanded existing browser/worklet/predicate cases, and the existing restart-clock regression.
- Requested `npm test -- --test-concurrency=1`: FAIL, 979 passed / 1 failed file (the six Claude host session cases never started). It reproduced the existing generated-output race: the Claude host compiler could not find #switchboard declarations. Its isolated rerun passed 6/6.
- The exact npm script appends the concurrency option after the positional glob. A separate two-file scratch probe demonstrated overlapping start/start/end/end with that order, versus start/end/start/end when the flag precedes the glob. No package-script or publishing configuration was changed.
- `NODE_OPTIONS=--test-concurrency=1` was refused by Node before test execution. A direct runner with the flag before the glob passed 984/985; only the package scenario failed because direct invocation lacked npm_execpath. This was an invocation/environment issue, not a source regression.
- Final corrected serial npm environment: `npm exec --call 'node --import ./tests/support/native-sdk-tripwire.mjs --test --test-concurrency=1 "tests/**/*.test.mjs"'`: PASS, 985/985, no failures/cancellations/skips (99.4 seconds). Includes the packed-package consumer gate and its 143 installed voice scenarios. This uses the same test runner/preload/glob as npm test, puts the concurrency flag before the glob, and preserves npm_execpath for package checks.
- `git diff --check`: PASS; final staged diff check PASS.
- Full `npm run verify`: deliberately NOT RUN, per task instruction; the lead owns it. Docker native/Codex-fixture gates were not needed because no native/Codex fixture code changed. No paid provider or live acoustic qualification was run.

No branch switch, rebase, reset, or push. No workflow, publishing configuration, or secrets-handling changes. Scratch reproductions and logs stayed outside the repository. Author and committer: Matt Spurlin <mattsp1290@gmail.com>.

Final HEAD: 536d6e8278aa5b023042625e97a502966174ee09.


Working tree clean after commit; branch remains `op/sb85-rebase`.

TRIAGE2-DONE | Interrupted playback retirement and next-turn failure isolation  - Severity: important. Sources: `agy-1#0`, `agy-1#1`, `sol#0`, and coverage request `opus#2`. - Disposition: accepted, fixed. - Baseline reproduction: scratch tests against an archived copy of the baseline source, using the real session, journal, provider adapter and manual scheduler, reproduced late-ACK recovery leaving generation g.retiredAt null and capture gated; both preparation and provider-send failure during promotion made the public interrupt outcome-unknown. These are executable state/receipt assertions, not the reviewers' proposed commands. - The concurrent truncated-ACK test already passed on baseline: receipt accepted, two response.create writes, zero outstanding manual timers. The claimed coverage gap was confirmed, while the behavior itself was correct. - Fix: persist the generations captured by clear; retire that set and publish listening/speaking evidence in the same transaction that releases the barrier, before promotion. This also runs on a later direct finishInterrupt call. Catch only promotion failures already committed and reported through onGap; journal or other unexpected errors still propagate. A repeated finish call cannot retire the next generation. The original unknown control receipt remains historical evidence, documented in README. - Regression evidence: late recovery restores capture without a renderer terminal ACK, publishes listening evidence, and preserves subsequently issued playback; next-turn preparation and send failures retain an accepted interrupt; ACK during the wait releases receive and leaves no timers. - Fix commit: 536d6e8278aa5b023042625e97a502966174ee09.  ## 2. Expired preparation retains effectful grant/context access  - Severity: important. Source: `sol#1`. - Disposition: accepted, fixed. - Baseline reproduction: hold preparation a, expire its manual timer, activate response b, then release a. Separate scratch cases observed a grant write fulfilling and context insertion fulfilling. Additional probes delayed journal reduction and provider writer entry across expiry; baseline admitted the queued grant and lacked grant revocation / provider fencing. - Fix: prepareResponse receives an expiring scope bound to its durable response reference. Expiry closes synchronously with the deadline callback, and callback completion also closes it. Grant reduction checks that scope for preparing responses, rejects failed/rejected response intents and mismatched scopes, and failed preparation revokes its unused grants. Context intent checks the grant/scope/lane inside its journal transaction and checks scope again at physical synchronous provider writer entry. README documents passing scope to both APIs. Existing explicit host grants outside a preparation callback remain supported; they cannot grant against a failed preparation. - Regression evidence: late grant and context calls reject after another response is active; already queued journal/provider writes cannot cross their boundaries after expiry. The successful pre-response grant/context/tool lifecycle regression uses the new scope. - Fix commit: 536d6e8278aa5b023042625e97a502966174ee09.  ## 3. UTC deletion grace extends on wall-clock rollback  - Severity: important. Source: `sol#3`. - Disposition: accepted, fixed. - Baseline reproduction: reject an input at UTC 10000, advance monotonic time 2500 ms, step wall time backward 5000 ms, tick; the expected replacement gap was absent and the barrier remained. - Fix: provider deadlines stay persisted in UTC but use a nondecreasing UTC estimate advanced by monotonic elapsed time. It continues advancing after a forward wall step followed by rollback as well. The same helper is used at provider deadline creation and comparison boundaries. - Regression evidence: deletion grace expires across rollback, both with and without a preceding forward wall step. The existing restart/different-process-monotonic-clock regression also passes. - Fix commit: 536d6e8278aa5b023042625e97a502966174ee09.  ## 4. Preparation consumes the response creation acknowledgement window  - Severity: important (Opus rated minor; Sol rated important). Sources: `opus#0`, `sol#2`. - Disposition: accepted, fixed. - Baseline reproduction: complete preparation after 1950 ms, send response.create, advance 75 ms, tick; baseline phase was unknown rather than creating and emitted response-create-unknown. - Fix: persist a preparation phase on the response operation, then start the creation acknowledgement deadline after successful preparation immediately before response.create. README describes separate two-second preparation and acknowledgement windows. - Regression evidence: no gap 75 ms after the send; a missing acknowledgement still expires after its full two-second window. - Fix commit: 536d6e8278aa5b023042625e97a502966174ee09.  ## 5. Device capture overflow coordinates omit muted/suppressed quanta  - Severity: minor. Sources: `opus#1`, `sol#5`. - Disposition: accepted, fixed. - Baseline reproduction: scratch copy of the real VM worklet/browser integration test processes ten muted quanta before overflowing. Baseline reports [11904, 12032), omitting the preceding 1280 device samples; expected device range was [13184, 13312). - Fix: advance the device cursor for every attached input quantum before capture admission gating. The API comment and README distinguish device-rate overflow coordinates from admitted resampled onCapture coordinates at inputRate. Both worklet and browser forward the same device-rate overflow range; new attachment resets both cursors. - Regression evidence: durable integration test includes ten muted and two playback-suppressed quanta, expects [13440, 13568), fences capture after overflow, and restarts delivered PCM offsets at zero under a new attachment. - Fix commit: 536d6e8278aa5b023042625e97a502966174ee09.  ## 6. Standalone worklet dependency detection misses syntax and misreads comments  - Severity: minor. Sources: `agy-1#3`, `sol#6`. - Disposition: accepted, fixed. - Baseline reproduction: standalone validator accepted named/star re-exports and import with a block comment between tokens, but rejected a harmless line comment mentioning import helpers. - Fix: tokenize JavaScript with the already pinned TypeScript scanner, skipping comment trivia and treating string literals as tokens; inspect import, require-call and re-export token forms. No dependency or publishing configuration change. - Regression evidence: named/default/namespace/side-effect/dynamic imports, require, named/star/namespace re-exports and comment-separated forms reject. Comment/string prose and local export {} pass. - Fix commit: 536d6e8278aa5b023042625e97a502966174ee09.  ## 7. Input-speech failures lose local redacted diagnostics  - Severity: minor. Sources: `agy-1#2`, `sol#7`. - Disposition: accepted, fixed. - Baseline reproduction: mocked HTTP 401 and oversized PCM inside the real probe both produced reason assertion-or-adapter, despite fetchInputSpeech throwing a local code. The timeout catch had the same missing fail recording path. - Fix: pass the harness fail recorder into fetchInputSpeech and record local HTTP status, invalid-PCM and timeout codes before rethrowing. Provider bodies and exception messages remain absent from reports. This changes test-harness diagnostic plumbing only, not credential or secrets handling. - Regression evidence: probe output retains input-speech-tts-http-401, input-speech-pcm-invalid and input-speech-timeout; a synthetic private provider body never appears in metrics. - Fix commit: 536d6e8278aa5b023042625e97a502966174ee09.  ## 8. Live continuation predicate accepts media rejected by the adapter  - Severity: important. Source: `sol#4`. - Disposition: accepted, fixed. - Baseline reproduction: real adapter plus fake transport, input response with accepted media, acknowledged tool output, then completed tool-result-tagged response with the wrong input_ref and raw media. Baseline evidence.complete became true although the adapter cancelled that response and the genuine continuation remained creating. The scratch regression failed at the required false predicate assertion. - Fix: associate outgoing continuation input_ref with its sent/acknowledged function call. Track candidate response IDs by that reference; count media exclusively from actual adapter audio/caption callbacks carrying the provider response ID, and require a completed terminal for the same ID. Captions now share active/unfenced admission with audio. Observe raw evidence at frame arrival before ordered processing so accepted callbacks cannot race candidate registration and ACK latency excludes continuation send work. The pure evidence helper resides with voice fixtures so installed-package scenarios exercise the same predicate. - Regression evidence: wrong input_ref and duplicate provider IDs with matching metadata cannot pass; both are cancelled and provide no accepted media. The genuine continuation needs both accepted media kinds and its own completed terminal. README/qualification notes distinguish controlled evidence from paid provider qualification. - Fix commit: 536d6e8278aa5b023042625e97a502966174ee09.  ## Gates and final state  All test/check commands sourced the requested notrace environment first. No npm commands that mutate generated output ran concurrently with another npm command.  - `npm run lint`: PASS on final source tree. - `npm run check`: PASS on final source tree, including all adapter/browser projects. - Voice group: `node --test --test-concurrency=1 'tests/voice/*.test.mjs' tests/live/harness.test.mjs tests/worklet-package.test.mjs`: PASS, 149/149. Includes 12 new review2 core/integration regressions, one new harness diagnostic regression, expanded existing browser/worklet/predicate cases, and the existing restart-clock regression. - Requested `npm test -- --test-concurrency=1`: FAIL, 979 passed / 1 failed file (the six Claude host session cases never started). It reproduced the existing generated-output race: the Claude host compiler could not find #switchboard declarations. Its isolated rerun passed 6/6. - The exact npm script appends the concurrency option after the positional glob. A separate two-file scratch probe demonstrated overlapping start/start/end/end with that order, versus start/end/start/end when the flag precedes the glob. No package-script or publishing configuration was changed. - `NODE_OPTIONS=--test-concurrency=1` was refused by Node before test execution. A direct runner with the flag before the glob passed 984/985; only the package scenario failed because direct invocation lacked npm_execpath. This was an invocation/environment issue, not a source regression. - Final corrected serial npm environment: `npm exec --call 'node --import ./tests/support/native-sdk-tripwire.mjs --test --test-concurrency=1 "tests/**/*.test.mjs"'`: PASS, 985/985, no failures/cancellations/skips (99.4 seconds). Includes the packed-package consumer gate and its 143 installed voice scenarios. This uses the same test runner/preload/glob as npm test, puts the concurrency flag before the glob, and preserves npm_execpath for package checks. - `git diff --check`: PASS; final staged diff check PASS. - Full `npm run verify`: deliberately NOT RUN, per task instruction; the lead owns it. Docker native/Codex-fixture gates were not needed because no native/Codex fixture code changed. No paid provider or live acoustic qualification was run.  No branch switch, rebase, reset, or push. No workflow, publishing configuration, or secrets-handling changes. Scratch reproductions and logs stayed outside the repository. Author and committer: Matt Spurlin <mattsp1290@gmail.com>.  Final HEAD: 536d6e8278aa5b023042625e97a502966174ee09.   Working tree clean after commit; branch remains `op/sb85-rebase`.  TRIAGE2-DONE |
| [TRIAGE3.md §1](research/evidence/TRIAGE3.md) — Preparation recovery and creation admission share an incomplete lifecycle

- Severity: important. Sources: `opus-1`, `agy-1`, `sol-4`.
- Disposition: accepted, fixed. Related to TRIAGE2 root 4; its separate acknowledgement window left preparation unbounded durably and started creation grace too early.
- Baseline evidence: restart on the same journal during an unresolved preparation, advance UTC to 60000 and tick: no response-create-unknown gap, lane remains creating with null deadline. A failed post-preparation transaction also raises no reconciliation gap. Holding fenced writer entry 1950 ms, then advancing 75 ms after admission, prematurely emits response-create-unknown.
- Structural fix: preparation is an explicit bounded durable lane phase. Every in-flight preparation/creation has a recovery deadline. Creation intent remains durable before transport entry; once admission is observed, the acknowledgement deadline is anchored to that admission time. Post-preparation journal failures surface reconciliation. Expired writer-entry callbacks cannot later send, including after reconciliation admits a different response. No automatic resend of unknown work.
- Observable regressions: recovered preparation emits the gap; post-preparation commit failure has zero writes and an unknown lane; delayed writer entry leaves the full acknowledgement grace; expired writer entry cannot send A after B.
- Fix commit: f86ed3f7ceeb5677bfdde909ff22b6e61fbfd04f.

## 2. Interruption completion lacks identity and preparation crosses unordered clear

- Severity: important. Sources: `sol-1`, `agy-2`.
- Disposition: accepted, fixed. Extends TRIAGE2 root 1; “repeat finish cannot retire next generation” was only tested before another clear.
- Baseline evidence: completing first interruption, issuing generation g, clearing second interruption, then replaying the first finish retires g before any second truncate. Interrupt requested while preparation is held sends the accepted turn across the barrier; baseline sent one response.create where zero was required.
- Structural fix: clear and finish carry the interrupt command operationId. Durable clear/cancel runs in the same ordered queue as promotion and receive. Clear immediately fences local playback/admission while waiting for that queue. Completed preparation returns to the waiting lane when interrupted, retaining its grant/context and skipping repeat host preparation. Completion checks the interruption identity and every captured generation's required truncate acknowledgement, even before a truncate intent exists. A stale completion is a no-op for a subsequent interruption. The receive lane remains available during ACK waits.
- Observable regressions: stale finish leaves next playback unretired and sends no response; matching finish waits for its missing truncate, then retires and promotes. Interruption during preparation and at queued writer entry preserves the accepted turn and creates it once after finish. Prepared grant remains unrevoked and host preparation runs once.
- Contract/docs: clear(interruptionId), finishInterrupt(interruptionId); session passes command.operationId; late recovery reuses it. Existing direct adapter tests migrated without compatibility paths.
- Fix commit: f86ed3f7ceeb5677bfdde909ff22b6e61fbfd04f.

## 3. Transport admission semantics permit deferred scope bypass

- Severity: important. Source: `sol-2`.
- Disposition: accepted, fixed through the synchronous-admission contract remedy offered by the finding. Related to TRIAGE2 root 2's provider boundary.
- Evidence: an independent real-adapter/bridge probe held admission inside async transport.send, expired A, admitted B, then released A. Observed order: [B response.create, grant-old context]. A scope check before a transport call cannot control a transport that defers the effect internally.
- Fix: VoiceTransport.send now explicitly requires synchronous write admission; a returned promise reports completion only. VoiceJournal and README describe the same fence/scope boundary. The supplied live WebSocket transport already invokes ws.send synchronously; controlled transports push frames before returning completion promises. No credential or secrets-handling change.
- Observable regression: a conforming scoped transport admits context before its delayed completion, preparation can expire, and completing that existing promise performs no additional write. Existing scope-at-provider-entry regression prevents a not-yet-admitted context after expiry.
- Practical limit: arbitrary injected transports that violate synchronous admission can still perform arbitrary later effects; the library cannot inspect or retract their internal queues. Such transports must be adapted to the documented boundary. This is an integration contract, not a claim to undo admitted socket writes.
- Fix commit: f86ed3f7ceeb5677bfdde909ff22b6e61fbfd04f.

## 4. Proven pre-write scope expiry is misclassified as an ambiguous provider effect

- Severity: minor. Source: `agy-3`.
- Disposition: accepted, fixed.
- Baseline evidence: fire only the preparation timer while context waits at journal.withFence, then release that fence. Zero frames are sent, but provider-operation-unknown is emitted and context:1:queued retains effect unknown. The prior test fired both timers and missed this path.
- Fix: preparation expiry has a distinct internal error; the intent becomes rejected with effect none without an ambiguous-write gap. The rejected operation remains as truthful no-effect evidence, rather than silently deleting the receipt.
- Observable regression: the corrected provider-boundary case fires only preparation expiry; it asserts zero context frames, revoked failed-preparation grant, no provider-operation-unknown gap and context effect none.
- Fix commit: f86ed3f7ceeb5677bfdde909ff22b6e61fbfd04f.

## 5. Provider deadline estimates leak into other clock domains

- Severity: important. Sources: `sol-3`, `sol-5`.
- Disposition: accepted, fixed. Related to TRIAGE2 root 3's nondecreasing provider deadline estimate.
- Baseline evidence: after observing wall 41000, correcting and reaching wall/host elapsed 42000, stored lastHostTime is 82000 instead of 42000. Host connect compares its own clock against that value and refuses recovery. Separately, preparation completing after 10 monotonic ms with a 3000 ms wall step rejects before any response.create.
- Fix: in-process preparation lifetime uses only clock.now plus its deadline timer. Shared lastHostTime and lastActivityAt use the same boot-anchored clock formula as VoiceSession. Provider deadlines retain their separate nondecreasing UTC estimate, preserving rollback and restart behavior.
- Observable regressions: shared timestamp is 42000 after correction; 10 ms preparation with a wall jump sends exactly one response.create without gaps. Existing rollback/deletion and different-process monotonic-clock tests remain passing.
- Fix commit: f86ed3f7ceeb5677bfdde909ff22b6e61fbfd04f.

## 6. Continuation qualification counts callbacks rather than payload

- Severity: important. Source: `sol-6`.
- Disposition: accepted, fixed. Extends TRIAGE2 root 8's matched response predicate.
- Baseline evidence: a completed matched continuation with audio(0) and caption('') satisfies evidence.complete. The qualification test fails at its required false assertion. An aggregate caption total can include input-response text, so that separate harness metric cannot repair the predicate.
- Fix: adapter callbacks pass actual PCM byte count and caption text; the matched continuation accumulates positive bytes/characters and requires its own completed terminal and acknowledged function call. Other response IDs cannot contribute.
- Observable regression: a completed continuation receiving zero bytes and empty text remains incomplete; positive audio alone remains incomplete; its positive caption completes it. Existing unrelated/duplicate-response adapter regressions still pass.
- Fix commit: f86ed3f7ceeb5677bfdde909ff22b6e61fbfd04f.

## 7. Flat scanner cannot recognize JavaScript lexical context

- Severity: minor. Sources: `opus-2`, `sol-7`, `agy-4` (duplicates by root cause).
- Disposition: accepted, fixed. Replaces TRIAGE2 root 6's scanner approach.
- Baseline evidence: template substitution followed by dynamic import is accepted, so the new syntax regression fails at its first missing exception. A separate baseline probe confirmed: import after template accepted; /import/ rejected; import after a comment-like regex accepted; require?.() accepted; template prose mentioning import rejected. The existing loop never rescans template tails or regex literals and only recognizes directly parenthesized require.
- Structural fix: parse and walk JavaScript syntax with the already pinned TypeScript API and an isolated virtual filesystem. Reject import declarations, module re-exports, dynamic import calls and bare require calls including optional calls. Reject syntax errors. No hand-maintained template/regex lexical state and no added dependency or publishing configuration.
- Observable regressions: imports/re-exports after interpolated templates, a regex containing a comment-like sequence before an import, and require?.() all reject. Regex /import/, nested templates and template prose mentioning import/require pass. Shipped standalone asset and package consumer gate are covered by the requested suite.
- Fix commit: f86ed3f7ceeb5677bfdde909ff22b6e61fbfd04f.

## 8. HTTP cleanup failure replaces a known status

- Severity: minor. Source: `sol-8`.
- Disposition: accepted, fixed. Extends TRIAGE2 root 7's local failure diagnostics.
- Baseline evidence: mocked HTTP 503 with an already errored response stream reports assertion-or-adapter when cancel rejects; the expanded probe diagnostic test fails with that actual reason.
- Fix: record the known HTTP status before body cleanup, and contain cleanup rejection before throwing the recorded local error. This is harness diagnostic handling; no secrets logic changed.
- Observable regression: errored-stream HTTP 503 preserves input-speech-tts-http-503 and never emits the synthetic private body/error text. Existing HTTP 401, invalid PCM and timeout cases pass.
- Fix commit: f86ed3f7ceeb5677bfdde909ff22b6e61fbfd04f.

## 9. Supplemental pre-existing forward-step persisted-deadline limitation

- Severity: important. Source: task's supplemental Opus note (no separate ID in the 14-entry JSON).
- Disposition: deferred, verified; not a regression introduced in the reviewed range.
- Evidence: real-adapter scratch probe creates at wall 1000, advances wall to 4000 with only 10 monotonic ms, ticks: lane unknown and response-create-unknown. The provider UTC estimate deliberately adopts forward steps. Preparation's in-process lifetime no longer does.
- Reason: durable deadlines must survive restart with a different monotonic origin, while the previous accepted fix must preserve bounded grace after rollback. Changing forward-step treatment coherently needs a trusted/persisted clock policy across the host and provider recovery model, rather than changing one max() or rebasing persisted deadlines opportunistically. This scope retains the conservative unknown/reconcile behavior; it does not silently resend or wedge. That broader clock model is deferred as requested.
- Fix commit: none.

## Gates and final state

All test/check commands first sourced the requested notrace environment. npm commands ran sequentially; none overlapped another npm command that mutates dist. The required remote execution host failed DNS resolution; the bounded serial requested suite ran in this checkout. No full verify or native Docker qualification run was attempted.

- `npm run lint`: PASS on final implementation.
- `npm run check`: PASS, including all adapter/browser projects.
- `node --test --test-concurrency=1 'tests/voice/*.test.mjs' tests/live/harness.test.mjs tests/worklet-package.test.mjs`: PASS, 161/161, zero failures/cancellations/skips (7.7 seconds).
- `npm exec --call 'node --import ./tests/support/native-sdk-tripwire.mjs --test --test-concurrency=1 "tests/**/*.test.mjs"'`: PASS, 997/997, zero failures/cancellations/skips (116.4 seconds). Includes the packed ESM/TypeScript consumer gate and its 154/154 installed-package voice cases.
- `git diff --check`: PASS; staged diff check PASS before commit.
- `npm run verify`: deliberately NOT RUN; the lead owns it.
- No native/Codex fixture implementation changed; no Docker-backed qualification was required. No paid provider/device qualification was performed.

One initial voice invocation exposed that the new regression file's static fixture import resolved the existing dist artifact before source-loader registration; changing that fixture import to dynamic corrected the test setup. The focused source run, full voice run and full repository run above all passed afterwards. The final baseline rerun also used that corrected source import. A final documentation-only correction updated one remaining old finishInterrupt() reference.

No branch switch, rebase, reset or push. No workflow, publishing configuration or secrets-handling changes. Scratch probes/logs remained outside the repository. Author and committer: Matt Spurlin <mattsp1290@gmail.com>.

Working tree clean after commit; branch remains `op/sb85-rebase`.

Final HEAD: f86ed3f7ceeb5677bfdde909ff22b6e61fbfd04f.

TRIAGE3-DONE | `T3-01`: Preparation recovery and creation admission share an incomplete lifecycle

- Severity: important. Sources: `opus-1`, `agy-1`, `sol-4`.
- Disposition: accepted, fixed. Related to TRIAGE2 root 4; its separate acknowledgement window left preparation unbounded durably and started creation grace too early.
- Baseline evidence: restart on the same journal during an unresolved preparation, advance UTC to 60000 and tick: no response-create-unknown gap, lane remains creating with null deadline. A failed post-preparation transaction also raises no reconciliation gap. Holding fenced writer entry 1950 ms, then advancing 75 ms after admission, prematurely emits response-create-unknown.
- Structural fix: preparation is an explicit bounded durable lane phase. Every in-flight preparation/creation has a recovery deadline. Creation intent remains durable before transport entry; once admission is observed, the acknowledgement deadline is anchored to that admission time. Post-preparation journal failures surface reconciliation. Expired writer-entry callbacks cannot later send, including after reconciliation admits a different response. No automatic resend of unknown work.
- Observable regressions: recovered preparation emits the gap; post-preparation commit failure has zero writes and an unknown lane; delayed writer entry leaves the full acknowledgement grace; expired writer entry cannot send A after B.
- Fix commit: f86ed3f7ceeb5677bfdde909ff22b6e61fbfd04f.

## 2. Interruption completion lacks identity and preparation crosses unordered clear

- Severity: important. Sources: `sol-1`, `agy-2`.
- Disposition: accepted, fixed. Extends TRIAGE2 root 1; “repeat finish cannot retire next generation” was only tested before another clear.
- Baseline evidence: completing first interruption, issuing generation g, clearing second interruption, then replaying the first finish retires g before any second truncate. Interrupt requested while preparation is held sends the accepted turn across the barrier; baseline sent one response.create where zero was required.
- Structural fix: clear and finish carry the interrupt command operationId. Durable clear/cancel runs in the same ordered queue as promotion and receive. Clear immediately fences local playback/admission while waiting for that queue. Completed preparation returns to the waiting lane when interrupted, retaining its grant/context and skipping repeat host preparation. Completion checks the interruption identity and every captured generation's required truncate acknowledgement, even before a truncate intent exists. A stale completion is a no-op for a subsequent interruption. The receive lane remains available during ACK waits.
- Observable regressions: stale finish leaves next playback unretired and sends no response; matching finish waits for its missing truncate, then retires and promotes. Interruption during preparation and at queued writer entry preserves the accepted turn and creates it once after finish. Prepared grant remains unrevoked and host preparation runs once.
- Contract/docs: clear(interruptionId), finishInterrupt(interruptionId); session passes command.operationId; late recovery reuses it. Existing direct adapter tests migrated without compatibility paths.
- Fix commit: f86ed3f7ceeb5677bfdde909ff22b6e61fbfd04f.

## 3. Transport admission semantics permit deferred scope bypass

- Severity: important. Source: `sol-2`.
- Disposition: accepted, fixed through the synchronous-admission contract remedy offered by the finding. Related to TRIAGE2 root 2's provider boundary.
- Evidence: an independent real-adapter/bridge probe held admission inside async transport.send, expired A, admitted B, then released A. Observed order: [B response.create, grant-old context]. A scope check before a transport call cannot control a transport that defers the effect internally.
- Fix: VoiceTransport.send now explicitly requires synchronous write admission; a returned promise reports completion only. VoiceJournal and README describe the same fence/scope boundary. The supplied live WebSocket transport already invokes ws.send synchronously; controlled transports push frames before returning completion promises. No credential or secrets-handling change.
- Observable regression: a conforming scoped transport admits context before its delayed completion, preparation can expire, and completing that existing promise performs no additional write. Existing scope-at-provider-entry regression prevents a not-yet-admitted context after expiry.
- Practical limit: arbitrary injected transports that violate synchronous admission can still perform arbitrary later effects; the library cannot inspect or retract their internal queues. Such transports must be adapted to the documented boundary. This is an integration contract, not a claim to undo admitted socket writes.
- Fix commit: f86ed3f7ceeb5677bfdde909ff22b6e61fbfd04f.

## 4. Proven pre-write scope expiry is misclassified as an ambiguous provider effect

- Severity: minor. Source: `agy-3`.
- Disposition: accepted, fixed.
- Baseline evidence: fire only the preparation timer while context waits at journal.withFence, then release that fence. Zero frames are sent, but provider-operation-unknown is emitted and context:1:queued retains effect unknown. The prior test fired both timers and missed this path.
- Fix: preparation expiry has a distinct internal error; the intent becomes rejected with effect none without an ambiguous-write gap. The rejected operation remains as truthful no-effect evidence, rather than silently deleting the receipt.
- Observable regression: the corrected provider-boundary case fires only preparation expiry; it asserts zero context frames, revoked failed-preparation grant, no provider-operation-unknown gap and context effect none.
- Fix commit: f86ed3f7ceeb5677bfdde909ff22b6e61fbfd04f.

## 5. Provider deadline estimates leak into other clock domains

- Severity: important. Sources: `sol-3`, `sol-5`.
- Disposition: accepted, fixed. Related to TRIAGE2 root 3's nondecreasing provider deadline estimate.
- Baseline evidence: after observing wall 41000, correcting and reaching wall/host elapsed 42000, stored lastHostTime is 82000 instead of 42000. Host connect compares its own clock against that value and refuses recovery. Separately, preparation completing after 10 monotonic ms with a 3000 ms wall step rejects before any response.create.
- Fix: in-process preparation lifetime uses only clock.now plus its deadline timer. Shared lastHostTime and lastActivityAt use the same boot-anchored clock formula as VoiceSession. Provider deadlines retain their separate nondecreasing UTC estimate, preserving rollback and restart behavior.
- Observable regressions: shared timestamp is 42000 after correction; 10 ms preparation with a wall jump sends exactly one response.create without gaps. Existing rollback/deletion and different-process monotonic-clock tests remain passing.
- Fix commit: f86ed3f7ceeb5677bfdde909ff22b6e61fbfd04f.

## 6. Continuation qualification counts callbacks rather than payload

- Severity: important. Source: `sol-6`.
- Disposition: accepted, fixed. Extends TRIAGE2 root 8's matched response predicate.
- Baseline evidence: a completed matched continuation with audio(0) and caption('') satisfies evidence.complete. The qualification test fails at its required false assertion. An aggregate caption total can include input-response text, so that separate harness metric cannot repair the predicate.
- Fix: adapter callbacks pass actual PCM byte count and caption text; the matched continuation accumulates positive bytes/characters and requires its own completed terminal and acknowledged function call. Other response IDs cannot contribute.
- Observable regression: a completed continuation receiving zero bytes and empty text remains incomplete; positive audio alone remains incomplete; its positive caption completes it. Existing unrelated/duplicate-response adapter regressions still pass.
- Fix commit: f86ed3f7ceeb5677bfdde909ff22b6e61fbfd04f.

## 7. Flat scanner cannot recognize JavaScript lexical context

- Severity: minor. Sources: `opus-2`, `sol-7`, `agy-4` (duplicates by root cause).
- Disposition: accepted, fixed. Replaces TRIAGE2 root 6's scanner approach.
- Baseline evidence: template substitution followed by dynamic import is accepted, so the new syntax regression fails at its first missing exception. A separate baseline probe confirmed: import after template accepted; /import/ rejected; import after a comment-like regex accepted; require?.() accepted; template prose mentioning import rejected. The existing loop never rescans template tails or regex literals and only recognizes directly parenthesized require.
- Structural fix: parse and walk JavaScript syntax with the already pinned TypeScript API and an isolated virtual filesystem. Reject import declarations, module re-exports, dynamic import calls and bare require calls including optional calls. Reject syntax errors. No hand-maintained template/regex lexical state and no added dependency or publishing configuration.
- Observable regressions: imports/re-exports after interpolated templates, a regex containing a comment-like sequence before an import, and require?.() all reject. Regex /import/, nested templates and template prose mentioning import/require pass. Shipped standalone asset and package consumer gate are covered by the requested suite.
- Fix commit: f86ed3f7ceeb5677bfdde909ff22b6e61fbfd04f.

## 8. HTTP cleanup failure replaces a known status

- Severity: minor. Source: `sol-8`.
- Disposition: accepted, fixed. Extends TRIAGE2 root 7's local failure diagnostics.
- Baseline evidence: mocked HTTP 503 with an already errored response stream reports assertion-or-adapter when cancel rejects; the expanded probe diagnostic test fails with that actual reason.
- Fix: record the known HTTP status before body cleanup, and contain cleanup rejection before throwing the recorded local error. This is harness diagnostic handling; no secrets logic changed.
- Observable regression: errored-stream HTTP 503 preserves input-speech-tts-http-503 and never emits the synthetic private body/error text. Existing HTTP 401, invalid PCM and timeout cases pass.
- Fix commit: f86ed3f7ceeb5677bfdde909ff22b6e61fbfd04f.

## 9. Supplemental pre-existing forward-step persisted-deadline limitation

- Severity: important. Source: task's supplemental Opus note (no separate ID in the 14-entry JSON).
- Disposition: deferred, verified; not a regression introduced in the reviewed range.
- Evidence: real-adapter scratch probe creates at wall 1000, advances wall to 4000 with only 10 monotonic ms, ticks: lane unknown and response-create-unknown. The provider UTC estimate deliberately adopts forward steps. Preparation's in-process lifetime no longer does.
- Reason: durable deadlines must survive restart with a different monotonic origin, while the previous accepted fix must preserve bounded grace after rollback. Changing forward-step treatment coherently needs a trusted/persisted clock policy across the host and provider recovery model, rather than changing one max() or rebasing persisted deadlines opportunistically. This scope retains the conservative unknown/reconcile behavior; it does not silently resend or wedge. That broader clock model is deferred as requested.
- Fix commit: none.

## Gates and final state

All test/check commands first sourced the requested notrace environment. npm commands ran sequentially; none overlapped another npm command that mutates dist. The required remote execution host failed DNS resolution; the bounded serial requested suite ran in this checkout. No full verify or native Docker qualification run was attempted.

- `npm run lint`: PASS on final implementation.
- `npm run check`: PASS, including all adapter/browser projects.
- `node --test --test-concurrency=1 'tests/voice/*.test.mjs' tests/live/harness.test.mjs tests/worklet-package.test.mjs`: PASS, 161/161, zero failures/cancellations/skips (7.7 seconds).
- `npm exec --call 'node --import ./tests/support/native-sdk-tripwire.mjs --test --test-concurrency=1 "tests/**/*.test.mjs"'`: PASS, 997/997, zero failures/cancellations/skips (116.4 seconds). Includes the packed ESM/TypeScript consumer gate and its 154/154 installed-package voice cases.
- `git diff --check`: PASS; staged diff check PASS before commit.
- `npm run verify`: deliberately NOT RUN; the lead owns it.
- No native/Codex fixture implementation changed; no Docker-backed qualification was required. No paid provider/device qualification was performed.

One initial voice invocation exposed that the new regression file's static fixture import resolved the existing dist artifact before source-loader registration; changing that fixture import to dynamic corrected the test setup. The focused source run, full voice run and full repository run above all passed afterwards. The final baseline rerun also used that corrected source import. A final documentation-only correction updated one remaining old finishInterrupt() reference.

No branch switch, rebase, reset or push. No workflow, publishing configuration or secrets-handling changes. Scratch probes/logs remained outside the repository. Author and committer: Matt Spurlin <mattsp1290@gmail.com>.

Working tree clean after commit; branch remains `op/sb85-rebase`.

Final HEAD: f86ed3f7ceeb5677bfdde909ff22b6e61fbfd04f.

TRIAGE3-DONE | Preparation recovery and creation admission share an incomplete lifecycle  - Severity: important. Sources: `opus-1`, `agy-1`, `sol-4`. - Disposition: accepted, fixed. Related to TRIAGE2 root 4; its separate acknowledgement window left preparation unbounded durably and started creation grace too early. - Baseline evidence: restart on the same journal during an unresolved preparation, advance UTC to 60000 and tick: no response-create-unknown gap, lane remains creating with null deadline. A failed post-preparation transaction also raises no reconciliation gap. Holding fenced writer entry 1950 ms, then advancing 75 ms after admission, prematurely emits response-create-unknown. - Structural fix: preparation is an explicit bounded durable lane phase. Every in-flight preparation/creation has a recovery deadline. Creation intent remains durable before transport entry; once admission is observed, the acknowledgement deadline is anchored to that admission time. Post-preparation journal failures surface reconciliation. Expired writer-entry callbacks cannot later send, including after reconciliation admits a different response. No automatic resend of unknown work. - Observable regressions: recovered preparation emits the gap; post-preparation commit failure has zero writes and an unknown lane; delayed writer entry leaves the full acknowledgement grace; expired writer entry cannot send A after B. - Fix commit: f86ed3f7ceeb5677bfdde909ff22b6e61fbfd04f.  ## 2. Interruption completion lacks identity and preparation crosses unordered clear  - Severity: important. Sources: `sol-1`, `agy-2`. - Disposition: accepted, fixed. Extends TRIAGE2 root 1; “repeat finish cannot retire next generation” was only tested before another clear. - Baseline evidence: completing first interruption, issuing generation g, clearing second interruption, then replaying the first finish retires g before any second truncate. Interrupt requested while preparation is held sends the accepted turn across the barrier; baseline sent one response.create where zero was required. - Structural fix: clear and finish carry the interrupt command operationId. Durable clear/cancel runs in the same ordered queue as promotion and receive. Clear immediately fences local playback/admission while waiting for that queue. Completed preparation returns to the waiting lane when interrupted, retaining its grant/context and skipping repeat host preparation. Completion checks the interruption identity and every captured generation's required truncate acknowledgement, even before a truncate intent exists. A stale completion is a no-op for a subsequent interruption. The receive lane remains available during ACK waits. - Observable regressions: stale finish leaves next playback unretired and sends no response; matching finish waits for its missing truncate, then retires and promotes. Interruption during preparation and at queued writer entry preserves the accepted turn and creates it once after finish. Prepared grant remains unrevoked and host preparation runs once. - Contract/docs: clear(interruptionId), finishInterrupt(interruptionId); session passes command.operationId; late recovery reuses it. Existing direct adapter tests migrated without compatibility paths. - Fix commit: f86ed3f7ceeb5677bfdde909ff22b6e61fbfd04f.  ## 3. Transport admission semantics permit deferred scope bypass  - Severity: important. Source: `sol-2`. - Disposition: accepted, fixed through the synchronous-admission contract remedy offered by the finding. Related to TRIAGE2 root 2's provider boundary. - Evidence: an independent real-adapter/bridge probe held admission inside async transport.send, expired A, admitted B, then released A. Observed order: [B response.create, grant-old context]. A scope check before a transport call cannot control a transport that defers the effect internally. - Fix: VoiceTransport.send now explicitly requires synchronous write admission; a returned promise reports completion only. VoiceJournal and README describe the same fence/scope boundary. The supplied live WebSocket transport already invokes ws.send synchronously; controlled transports push frames before returning completion promises. No credential or secrets-handling change. - Observable regression: a conforming scoped transport admits context before its delayed completion, preparation can expire, and completing that existing promise performs no additional write. Existing scope-at-provider-entry regression prevents a not-yet-admitted context after expiry. - Practical limit: arbitrary injected transports that violate synchronous admission can still perform arbitrary later effects; the library cannot inspect or retract their internal queues. Such transports must be adapted to the documented boundary. This is an integration contract, not a claim to undo admitted socket writes. - Fix commit: f86ed3f7ceeb5677bfdde909ff22b6e61fbfd04f.  ## 4. Proven pre-write scope expiry is misclassified as an ambiguous provider effect  - Severity: minor. Source: `agy-3`. - Disposition: accepted, fixed. - Baseline evidence: fire only the preparation timer while context waits at journal.withFence, then release that fence. Zero frames are sent, but provider-operation-unknown is emitted and context:1:queued retains effect unknown. The prior test fired both timers and missed this path. - Fix: preparation expiry has a distinct internal error; the intent becomes rejected with effect none without an ambiguous-write gap. The rejected operation remains as truthful no-effect evidence, rather than silently deleting the receipt. - Observable regression: the corrected provider-boundary case fires only preparation expiry; it asserts zero context frames, revoked failed-preparation grant, no provider-operation-unknown gap and context effect none. - Fix commit: f86ed3f7ceeb5677bfdde909ff22b6e61fbfd04f.  ## 5. Provider deadline estimates leak into other clock domains  - Severity: important. Sources: `sol-3`, `sol-5`. - Disposition: accepted, fixed. Related to TRIAGE2 root 3's nondecreasing provider deadline estimate. - Baseline evidence: after observing wall 41000, correcting and reaching wall/host elapsed 42000, stored lastHostTime is 82000 instead of 42000. Host connect compares its own clock against that value and refuses recovery. Separately, preparation completing after 10 monotonic ms with a 3000 ms wall step rejects before any response.create. - Fix: in-process preparation lifetime uses only clock.now plus its deadline timer. Shared lastHostTime and lastActivityAt use the same boot-anchored clock formula as VoiceSession. Provider deadlines retain their separate nondecreasing UTC estimate, preserving rollback and restart behavior. - Observable regressions: shared timestamp is 42000 after correction; 10 ms preparation with a wall jump sends exactly one response.create without gaps. Existing rollback/deletion and different-process monotonic-clock tests remain passing. - Fix commit: f86ed3f7ceeb5677bfdde909ff22b6e61fbfd04f.  ## 6. Continuation qualification counts callbacks rather than payload  - Severity: important. Source: `sol-6`. - Disposition: accepted, fixed. Extends TRIAGE2 root 8's matched response predicate. - Baseline evidence: a completed matched continuation with audio(0) and caption('') satisfies evidence.complete. The qualification test fails at its required false assertion. An aggregate caption total can include input-response text, so that separate harness metric cannot repair the predicate. - Fix: adapter callbacks pass actual PCM byte count and caption text; the matched continuation accumulates positive bytes/characters and requires its own completed terminal and acknowledged function call. Other response IDs cannot contribute. - Observable regression: a completed continuation receiving zero bytes and empty text remains incomplete; positive audio alone remains incomplete; its positive caption completes it. Existing unrelated/duplicate-response adapter regressions still pass. - Fix commit: f86ed3f7ceeb5677bfdde909ff22b6e61fbfd04f.  ## 7. Flat scanner cannot recognize JavaScript lexical context  - Severity: minor. Sources: `opus-2`, `sol-7`, `agy-4` (duplicates by root cause). - Disposition: accepted, fixed. Replaces TRIAGE2 root 6's scanner approach. - Baseline evidence: template substitution followed by dynamic import is accepted, so the new syntax regression fails at its first missing exception. A separate baseline probe confirmed: import after template accepted; /import/ rejected; import after a comment-like regex accepted; require?.() accepted; template prose mentioning import rejected. The existing loop never rescans template tails or regex literals and only recognizes directly parenthesized require. - Structural fix: parse and walk JavaScript syntax with the already pinned TypeScript API and an isolated virtual filesystem. Reject import declarations, module re-exports, dynamic import calls and bare require calls including optional calls. Reject syntax errors. No hand-maintained template/regex lexical state and no added dependency or publishing configuration. - Observable regressions: imports/re-exports after interpolated templates, a regex containing a comment-like sequence before an import, and require?.() all reject. Regex /import/, nested templates and template prose mentioning import/require pass. Shipped standalone asset and package consumer gate are covered by the requested suite. - Fix commit: f86ed3f7ceeb5677bfdde909ff22b6e61fbfd04f.  ## 8. HTTP cleanup failure replaces a known status  - Severity: minor. Source: `sol-8`. - Disposition: accepted, fixed. Extends TRIAGE2 root 7's local failure diagnostics. - Baseline evidence: mocked HTTP 503 with an already errored response stream reports assertion-or-adapter when cancel rejects; the expanded probe diagnostic test fails with that actual reason. - Fix: record the known HTTP status before body cleanup, and contain cleanup rejection before throwing the recorded local error. This is harness diagnostic handling; no secrets logic changed. - Observable regression: errored-stream HTTP 503 preserves input-speech-tts-http-503 and never emits the synthetic private body/error text. Existing HTTP 401, invalid PCM and timeout cases pass. - Fix commit: f86ed3f7ceeb5677bfdde909ff22b6e61fbfd04f.  ## 9. Supplemental pre-existing forward-step persisted-deadline limitation  - Severity: important. Source: task's supplemental Opus note (no separate ID in the 14-entry JSON). - Disposition: deferred, verified; not a regression introduced in the reviewed range. - Evidence: real-adapter scratch probe creates at wall 1000, advances wall to 4000 with only 10 monotonic ms, ticks: lane unknown and response-create-unknown. The provider UTC estimate deliberately adopts forward steps. Preparation's in-process lifetime no longer does. - Reason: durable deadlines must survive restart with a different monotonic origin, while the previous accepted fix must preserve bounded grace after rollback. Changing forward-step treatment coherently needs a trusted/persisted clock policy across the host and provider recovery model, rather than changing one max() or rebasing persisted deadlines opportunistically. This scope retains the conservative unknown/reconcile behavior; it does not silently resend or wedge. That broader clock model is deferred as requested. - Fix commit: none.  ## Gates and final state  All test/check commands first sourced the requested notrace environment. npm commands ran sequentially; none overlapped another npm command that mutates dist. The required remote execution host failed DNS resolution; the bounded serial requested suite ran in this checkout. No full verify or native Docker qualification run was attempted.  - `npm run lint`: PASS on final implementation. - `npm run check`: PASS, including all adapter/browser projects. - `node --test --test-concurrency=1 'tests/voice/*.test.mjs' tests/live/harness.test.mjs tests/worklet-package.test.mjs`: PASS, 161/161, zero failures/cancellations/skips (7.7 seconds). - `npm exec --call 'node --import ./tests/support/native-sdk-tripwire.mjs --test --test-concurrency=1 "tests/**/*.test.mjs"'`: PASS, 997/997, zero failures/cancellations/skips (116.4 seconds). Includes the packed ESM/TypeScript consumer gate and its 154/154 installed-package voice cases. - `git diff --check`: PASS; staged diff check PASS before commit. - `npm run verify`: deliberately NOT RUN; the lead owns it. - No native/Codex fixture implementation changed; no Docker-backed qualification was required. No paid provider/device qualification was performed.  One initial voice invocation exposed that the new regression file's static fixture import resolved the existing dist artifact before source-loader registration; changing that fixture import to dynamic corrected the test setup. The focused source run, full voice run and full repository run above all passed afterwards. The final baseline rerun also used that corrected source import. A final documentation-only correction updated one remaining old finishInterrupt() reference.  No branch switch, rebase, reset or push. No workflow, publishing configuration or secrets-handling changes. Scratch probes/logs remained outside the repository. Author and committer: Matt Spurlin <mattsp1290@gmail.com>.  Working tree clean after commit; branch remains `op/sb85-rebase`.  Final HEAD: f86ed3f7ceeb5677bfdde909ff22b6e61fbfd04f.  TRIAGE3-DONE |

## Original review roots

Each `H-*` name below becomes an executed regression name/manifest identity. For roots outside Realtime, preserve the current implementation and run its existing behavior test through the same gate. Rejected roots assert the documented rejection contract rather than reversing it. Existing finding IDs are preserved in the linked roots inventory and findings inventory.

| Root (evidence in prior-roots.json) | Named regression | Required observation |
|---|---|---|
| `ack-idempotency` (fixed) | `H-ack-idempotency` | An identical merged ACK produces no playback envelope; retry traffic cannot grow the event journal without evidence change. |
| `ack-predicates` (fixed) | `H-ack-predicates` | ACK merge names lowerTerminal, conflictingTerminal and resolvesTail once and derives uncertainty/missing-tail from them. Existing conflict and late-drain regressions pass. |
| `ack-reducer` (fixed) | `H-ack-reducer` | applyVoicePlayedAck is a public pure reducer for production journal implementations; derived listening/activity/evidence logic is not test-only. |
| `ack-rejection` (fixed) | `H-ack-rejection` | Only authoritative VoiceLeaseLostError stops rendering on ACK rejection; malformed, expired or failed ACK merges preserve the previous register. |
| `admission-fault-barrier` (fixed) | `H-admission-fault-barrier` | Policy failure rejects behind a durable deletion barrier. A journal failure blocks promotion and retires the connection when durability cannot establish the rejection. |
| `ambiguous-tool-output` (fixed) | `H-ambiguous-tool-output` | One delivery identity per provider call. Callback failures inspect call/delivery intents; post-dispatch ambiguity cannot emit a second conflicting not-executed output. |
| `asr-reordering` (fixed) | `H-asr-reordering` | Bounded early ASR is applied on accepted commit; rejected/deleted item transcripts never emit public revisions. |
| `attach-deadline` (fixed) | `H-attach-deadline` | Factory and attach waits are bounded and readiness rechecks the persisted deadlines and current fence. Late factories are closed. |
| `attachment-conflict` (fixed) | `H-attachment-conflict` | Expected stale attachments throw VoiceAdmissionError without blocking or stopping a healthy current renderer. |
| `aura-coalescing` (fixed) | `H-aura-coalescing` | Aura coalesces clauses after one early Flush and reserves final processing capacity under rolling quotas. |
| `aura-flush-settlement` (fixed) | `H-aura-flush-settlement` | Aura group retains its settled SpeechPressure. An early Flush completing after Clear returns omitted, while accepted final processing still resolves accepted. |
| `aura-groups` (fixed) | `H-aura-groups` | Aura sinks bind immutable epoch/group identities; old sinks cannot target replacement transports, and processing boundaries gate group completion. |
| `aura-write-deadline` (fixed) | `H-aura-write-deadline` | Speak/Flush writes and final processing waits are bounded; timeout retires the old group and closes independently of a held Clear. |
| `blocked-epoch` (fixed) | `H-blocked-epoch` | Blocked recovery durably retires playback/media and advances provider epoch before replacement. Old provider facts cannot become current after resume. |
| `bound-sink-only` (fixed) | `H-bound-sink-only` | Removed the mutable Aura sink getter; callers retain only beginGroup handles bound to an immutable epoch/group. |
| `browser-capture-epoch` (fixed) | `H-browser-capture-epoch` | Capture requires attachment, carries originating media epoch, rejects old blocks before resampling and resets interpolation at attachment boundaries. |
| `browser-generations` (fixed) | `H-browser-generations` | beginGeneration changes generation within an attachment; reused IDs reject. Browser and integrated renderer scenarios cover successive answers. |
| `call-disposition` (fixed) | `H-call-disposition` | One transactional noExecution decision shares the bridge call key. Whichever disposition wins prevents the other from entering native work or returning contradictory no-effect output. The timed-out held-callback regression sees zero executions. |
| `call-id-binding` (fixed) | `H-call-id-binding` | Every successful inspect/duplicate/fresh bridge branch durably binds the provider call ID to its canonical arguments. |
| `capture-bounds` (fixed) | `H-capture-bounds` | Explicit 16/24 kHz negotiation determines capture bytes per millisecond. Bytes, count, age and writer wait are bounded independently of controls and ACKs. |
| `capture-entry-stamp` (fixed) | `H-capture-entry-stamp` | Mute/interrupt advance capture stamps and the fenced entry checks them immediately before invocation. Already-entered external writes cannot be undone; unknown outcomes and host writer fencing are documented rather than promising impossible zero-effect cancellation. |
| `capture-receipt-gate` (fixed) | `H-capture-receipt-gate` | Receipt-time eligibility runs independently of a held capture write; frames received during scheduled output cannot become eligible after drain. |
| `capture-source` (fixed) | `H-capture-source` | Each capture submission requires originating owner fence and renderer identity/lease/media epoch, checked before write. |
| `capture-window-overlap` (fixed) | `H-capture-window-overlap` | Deepgram constructors require absolute captureStartSample plus retained confirmedRanges. Confirmed windows reject overlap within/across epochs, and stale Flux sequences are ignored; no transcript-text dedup is used. |
| `closed-tick` (fixed) | `H-closed-tick` | Shutdown returns when already closed, so repeated deadline ticks do not append closure events. |
| `completion-origin` (fixed) | `H-completion-origin` | Response origin separates input, tool result and completion; completion narration neither creates acceptedTurns nor calls input grant preparation. |
| `control-version` (fixed) | `H-control-version` | controlVersion is separate from global state version and is published in control/session observations; playback churn does not invalidate mute/interrupt. |
| `delete-promotion` (fixed) | `H-delete-promotion` | Deletion acknowledgement clears its durable barrier and explicitly tries promotion. |
| `durable-tool-eligibility` (fixed) | `H-durable-tool-eligibility` | Eligibility event and deadline live in durable operation receipts. Restart without continuous eligibility observation completes an addressable call as unknown without dispatch; existing task/delivery intents prevent conflicting no-execution outputs. |
| `echo-fixture` (fixed) | `H-echo-fixture` | Synthetic echo uses a 10 ms delayed signal; its pinned hash differs from the two-tone fixture. |
| `effect-observation-order` (fixed) | `H-effect-observation-order` | The internal observed-effect transition precedes the host callback, so a callback synchronously requesting interruption cannot bypass effect safety. |
| `empty-pi-text` (fixed) | `H-empty-pi-text` | Empty deltas do not open an SDK text stream before tools. |
| `empty-queues` (fixed) | `H-empty-queues` | Zero-length PCM rejects; both AudioQueue and capture admission have entry-count caps in addition to bytes and duration. |
| `envelope-budget` (fixed) | `H-envelope-budget` | Conversation event envelopes allow the snapshot byte/node budget plus wrapper overhead, avoiding a smaller second bound. |
| `explicit-aura-epoch` (fixed) | `H-explicit-aura-epoch` | Aura receive/drained require explicit originating socket epoch, removing the silently wrong epoch-1 default after replacement. |
| `failed-reconcile` (fixed) | `H-failed-reconcile` | A failed resume stays blocked/reconnecting with media retired; subsequent commands cannot enter a missing provider. |
| `fenced-write-entry` (fixed) | `H-fenced-write-entry` | Non-retrying journal.withFence serializes live lease check and synchronous writer invocation with acquisition. Session, bridge and Realtime use it. Exact regression acquires a new lease after intent commit and observes zero provider writes. Delayed host physical writers must independently fence actual entry. |
| `function-output-continuation` (fixed) | `H-function-output-continuation` | Function output and its blocked followup are recorded together before write. Matching provider acknowledgement or explicit authoritative delivery reconciliation enables the followup atomically; repeating an unknown delivery sends nothing and schedules no continuation. |
| `generation-registers-rejected` (rejected) | `H-generation-registers-rejected` | Rejected: generationIds is a bounded session-wide uniqueness tombstone ledger (4096), generations is a bounded short-lived late-ACK ledger (64/30 s), and retiredEvidence preserves compact heard knowledge beyond that window. Removing the tombstones permits identity reuse after eviction; deleting heard evidence loses replay knowledge. The aggregate remains bounded by the tombstone cap, and a new logical session is required when exhausted. Roles are now documented in contracts.ts. |
| `grant-response-ref` (fixed) | `H-grant-response-ref` | Grants bind the durable response intent before its provider ID exists, then match the journaled provider response association. |
| `grant-turn-binding` (fixed) | `H-grant-turn-binding` | Grant creation requires responseRef to equal responseKey(epoch, accepted turn); a cross-turn reference rejects before admission. |
| `input-priority` (fixed) | `H-input-priority` | Promotion checks quiet/input/deletion guards before selecting followups. Speech marks pending commit, and missing commit has a bounded replacement deadline. User commit claims the response slot while task followups remain parked; regression proves no deletion of that utterance. |
| `inspection-eligibility` (fixed) | `H-inspection-eligibility` | Current response eligibility and authorization are checked before inspection. Consumed grants intentionally remain inspectable across replacement; the proposed old-grant epoch/response equality is narrowed because plan 05 explicitly permits recovering existing task references. |
| `interrupt-barrier` (fixed) | `H-interrupt-barrier` | Response promotion is barred from interruption admission through clear/truncate evidence. finishInterrupt releases it only after required truncate acknowledgements. |
| `interrupt-cutoff` (fixed) | `H-interrupt-cutoff` | Public session interrupt clears then truncates active provider items at the durable mapped sample high-water. |
| `interrupt-retirement` (fixed) | `H-interrupt-retirement` | Interrupt intent no longer retires playback. Unknown/lost notification leaves scheduled output fenced until reconciliation; successful effect settlement retires it. |
| `issued-progress` (fixed) | `H-issued-progress` | advancePlayback extends actual issued samples; ACKs beyond the committed issued ceiling still reject. |
| `lane-constructor` (fixed) | `H-lane-constructor` | One freshLane constructor initializes initial and replacement Realtime epochs, including pending input and acknowledgement deadlines. |
| `last-quantum-echo` (fixed) | `H-last-quantum-echo` | Worklet capture is withheld for any output quantum that rendered samples, including the final quantum. |
| `late-drain-certainty` (fixed) | `H-late-drain-certainty` | Missing-tail uncertainty is tracked separately from conflicting evidence; a full late drain clears only the former. |
| `latest-cutoff` (fixed) | `H-latest-cutoff` | After clear, interrupt re-reads each committed generation high-water before computing provider truncation. A held-clear race regression observes the newer cutoff. |
| `listening-state` (fixed) | `H-listening-state` | Readiness, unmute, interruption and ACK paths derive listening from mute/AEC/scheduled samples rather than positive-offset speaking alone. |
| `loss-close-failure` (fixed) | `H-loss-close-failure` | Loss commits reconnect state and epoch before best-effort close, so a rejected old close cannot leave a ready session with no provider. |
| `loss-epoch` (fixed) | `H-loss-epoch` | Transport loss is qualified by its originating provider epoch and current ready state; old and intentionally closed transports cannot restart recovery. |
| `native-outcomes` (fixed) | `H-native-outcomes` | Explicit VoiceTaskOutcome preserves completed/pending/failed effect certainty. Only completed work gets a completion outbox. settleTask records later authoritative settlement without executing again. |
| `nova-cap-tail` (fixed) | `H-nova-cap-tail` | Utterance cap uses the same bounded finalize path, sending the partial cadence tail before Finalize and retaining uncertainty until confirmation/discard. |
| `nova-finalize-timeout` (fixed) | `H-nova-finalize-timeout` | Nova timeout emits one uncertain confirmed prefix, clears its segments and deduplicates the late final result. |
| `nova-range` (fixed) | `H-nova-range` | Nova text and observed min/max sample range form one candidate, consumed by the same endpoint/finalization/timeout path. Replay-tail regression admits absolute [1600,2400) after prior [0,1600). |
| `observation-preservation` (fixed) | `H-observation-preservation` | Native observations are delivered before voice normalization. Overflow fences speech through an explicit gap callback and retains native task settlement and observations. |
| `operation-namespaces` (fixed) | `H-operation-namespaces` | User operation IDs are stored under control: keys and cannot impersonate grant/task/call/completion records. |
| `overflow-delete` (fixed) | `H-overflow-delete` | Committed overflow input gets a durable delete intent and promotion barrier; late rejected ASR stays private; missing delete acknowledgement retires the epoch. |
| `parser-blocks` (fixed) | `H-parser-blocks` | Tilde fences and multiline JSON interiors remain withheld until their block boundary; the test expects only subsequent safe prose. |
| `parser-fence-length` (fixed) | `H-parser-fence-length` | Parser records Markdown opening marker and run length and accepts only a matching, sufficiently long closing line. Nested shorter/mismatched fences cannot release code. |
| `parser-line-boundary` (fixed) | `H-parser-line-boundary` | Parser classifies each line before sentence scanning; code on a later line cannot enter a prose clause. |
| `pi-abort-finalization` (fixed) | `H-pi-abort-finalization` | Abort after loader completion throws into the same partial-content finalizer as a thrown abort; the regression observes one text_end and one model boundary after provisional text. |
| `pi-emission-path` (fixed) | `H-pi-emission-path` | Route and iterable text now use the same progressive publisher. emitAssistant closes and finalizes that stream rather than owning a separate text publisher; one boundary latch owns success/failure boundary reporting. |
| `pi-failure-boundary` (fixed) | `H-pi-failure-boundary` | Late iterable failure closes the actually opened SDK text stream and emits one model boundary, preserving partial text evidence. |
| `pi-malformed-stream` (fixed) | `H-pi-malformed-stream` | Tool validation failure uses the full text actually streamed, including text after a malformed tool, and closes it once without executing tools. |
| `pi-text-bound` (fixed) | `H-pi-text-bound` | Pi-host cumulatively counts text bytes before publishing each delta, preventing successful over-limit output followed by export failure. |
| `policy-defaults` (fixed) | `H-policy-defaults` | Session, playback, STT and retry implementation read voiceDefaults for named policy limits instead of independently copied literals. Static imports/uses and all timing regressions verify the policy. |
| `provider-cleanup` (fixed) | `H-provider-cleanup` | Loss and blocked-recovery transitions close detached provider handles in finally even if the state commit fails. A before-commit injected fault observes one close. |
| `provider-event-bound` (fixed) | `H-provider-event-bound` | Provider events are copied/validated and byte/count admitted before chaining. Provider sends and host callbacks have deadlines; overflow retires the connection. |
| `public-test-imports` (fixed) | `H-public-test-imports` | Scenarios use public package specifiers with one checkout-only source resolver. Private Pi runtime resolution is explicit; worklet resolves through its public asset export. Installed verifier no longer rewrites top-level import strings. Nested fixture public imports execute in both modes. |
| `realtime-admission` (fixed) | `H-realtime-admission` | Realtime accepted input atomically updates activity and voice.input observation. Delegated native work has separate pendingTasks/backendWorking state; ordinary speech does not fabricate a native task. |
| `realtime-epoch-replacement` (fixed) | `H-realtime-epoch-replacement` | Explicit replaceRealtimeEpoch requires authoritative old-conversation retirement/context restoration, retains unknown prior effects, carries waiting/followup facts and revokes unused grants. |
| `reconnect-grace` (fixed) | `H-reconnect-grace` | Reconnect deadline and attempts persist through opening/factory failures; post-await readiness rechecks grace and the fixed logical deadline. |
| `recovered-audio-fence` (fixed) | `H-recovered-audio-fence` | A matching observed response.created can reconcile an unknown create; authoritative active reconciliation and attachment restore audio admission without cancelling the known response. |
| `recovery-policy` (fixed) | `H-recovery-policy` | Removed unused process-memory VoiceRecovery and VoiceLane APIs. Session nextRetry and the public pure voiceRecoveryDelay share persisted attempts, bounded jitter and the fixed grace deadline. Lane depth is one named constant used by session and driver. |
| `renderer-oracle` (fixed) | `H-renderer-oracle` | Integrated real Pi-host stub, Aura protocol and actual worklet VM persist zero samples before rendering and an ACK while agent completion remains gated. |
| `renderer-rate` (fixed) | `H-renderer-rate` | Worklet reports measured sampleRate on attachment/ACK; mismatch fences the client. Audio overflow terminates that generation instead of continuing offsets across a hole. |
| `replay-privacy` (fixed) | `H-replay-privacy` | Public replay snapshots expose cursor, public materialization and playback only; internal operations/grants stay on host read. |
| `required-budgets` (fixed) | `H-required-budgets` | Every required budget and descriptor field is explicitly validated; missing JavaScript properties cannot bypass numeric comparisons. |
| `response-ack-deadline` (fixed) | `H-response-ack-deadline` | Creation/cancellation deadlines persist; timeout/error becomes unknown, and authoritative proof can reconcile creating/cancelling/unknown without resending. |
| `response-receipts` (fixed) | `H-response-receipts` | Observed creation and terminal events update durable response effect/delivery receipts. |
| `response-recovery` (fixed) | `H-response-recovery` | Durable response lane retains intent, active, cancellation and unknown states; reconciliation never resends an unknown create. |
| `retired-acks` (fixed) | `H-retired-acks` | Bounded retired browser identities continue forwarding authenticated late terminal receipts. |
| `retired-reservations` (fixed) | `H-retired-reservations` | Client PCM reservations span active and retired generations until worklet terminal evidence releases them; a stalled port cannot reset the aggregate audio cap. |
| `revision-restart-rejected` (rejected) | `H-revision-restart-rejected` | Rejected against plan 02 line 73: later normalized text from a fenced opaque native run remains task/caption output until explicit new speech authorization. A fresh spoken-output generation is supported and tested; automatically restarting the same output would violate that rule. |
| `semantic-receipts` (fixed) | `H-semantic-receipts` | Command semantic payload excludes both resource version and authorization fence; current fence is independently checked and duplicate receipts remain resolvable after takeover. |
| `settlement-notification` (fixed) | `H-settlement-notification` | A lost task-settlement notification re-reads the committed completed result and preserves its outbox instead of downgrading it. |
| `short-burst-ack` (fixed) | `H-short-burst-ack` | Worklet emits a playing high-water when a nonempty queue empties even before generation finish; terminal drained remains tied to finish. |
| `single-interrupt` (fixed) | `H-single-interrupt` | Removed the stale-snapshot connection-level Realtime interrupt helper. Session command is the orchestration owner and uses latest durable cutoff plus finishInterrupt. |
| `snapshot-peer-doc` (fixed) | `H-snapshot-peer-doc` | Architecture documentation now identifies voiceConversationSnapshot as the optional Zod/schema consumer; ordinary AG-UI projections still load peer-free. |
| `speech-clear-race` (fixed) | `H-speech-clear-race` | Speech fences before immediate clear, suppresses late clause publication and clears after the held submission settles; Aura itself retires its immutable sink synchronously. |
| `store-failure-owner` (fixed) | `H-store-failure-owner` | transact alone owns store-failure blocking and renderer stop; duplicate catch layers were removed from change and command. |
| `stt-finalize-race` (fixed) | `H-stt-finalize-race` | Finalize deadline is established before tail/control writes, so an immediate provider final result is associated correctly. |
| `stt-resume` (fixed) | `H-stt-resume` | Explicit resumeCapture resets the capped turn after host confirmation/discard; failed transport epochs cannot resume. |
| `stt-write-unknown` (fixed) | `H-stt-write-unknown` | PCM is removed from the pending aggregate before write; ambiguous writes fence that STT epoch and are never replayed. |
| `stt-writer` (fixed) | `H-stt-writer` | Capture and Finalize share a serialized bounded writer; cap fences new capture immediately. A held cadence write prevents tail/control entry, and its failure prevents both from entering. |
| `tool-expiry` (fixed) | `H-tool-expiry` | Eligibility is checked against injected time at response.done, independently of tick ordering. |
| `tool-followup` (fixed) | `H-tool-followup` | Function output creates a durable tool-result followup response without fabricating another user turn. |
| `truncate-current-only` (fixed) | `H-truncate-current-only` | Interrupt snapshots only unretired, playing, still-issued provider generations; an older drained item cannot block current truncation. |
| `tts-setup-independent` (fixed) | `H-tts-setup-independent` | Failed, stalled or unsettled synthesis setup falls back to native task execution with a speech gap, preserving admission and settlement. |
| `typed-ledger` (fixed) | `H-typed-ledger` | Kept the atomic operation ledger but centralized checked typed grant/response readers, key constructors and unused-grant revocation in records.ts. Grant construction and response writes are type checked. This fixes the cross-module contract drift without splitting host compaction/receipt semantics across new maps. |
| `voice-matrix` (fixed) | `H-voice-matrix` | Installed voice CUSTOM and MESSAGES_SNAPSHOT output is required in the shared collector before canonical/TypeScript/Python matrix validation. |
| `voice-single-terminal` (fixed) | `H-voice-single-terminal` | Voice projection closes admission after its first terminal without changing other projection callers' lifecycle semantics. |
| `waiting-asr` (fixed) | `H-waiting-asr` | Accepted input and waiting response are durable before response creation; ASR revises the same accepted input identity. |
| `webrtc-mute` (fixed) | `H-webrtc-mute` | WebRTC interrupt preserves explicit microphone mute when retiring remote output. |
| `webrtc-output-owner` (fixed) | `H-webrtc-output-owner` | Remote sink retirement is idempotent and checks media-element ownership; late close of retired A cannot detach B. |

## Deterministic interleaving verification (new)

Add `tests/voice/realtime-interleavings.test.mjs` and `tests/voice/fixtures/realtime-scheduler.mjs`. Use the actual adapter, bridge and test journal with a seeded integer PRNG, virtual elapsed/provider/host clocks, and explicit release points for journal reduction, fence writer entry, synchronous admission, transport completion, provider delivery and preparation resolution. Enumerate enabled choices with stable IDs before choosing; do not use Promise timing, real sleeps, Math.random or real sockets. Every timer callback enqueues a tagged event. Record seed and minimized event trace on failure without payloads.

The CI budget is 64 fixed seeds × 128 enabled-event choices, plus exhaustive pairwise permutations of every R4 boundary. A separate opt-in 4096-seed command may run locally; it is not a CI requirement. Include restart/takeover and close in every seed family. Bound total runtime to ten seconds on the existing test machine; if it exceeds that, reduce redundant object fixtures rather than remove mandatory permutations. A timeout fails instead of truncating coverage silently.

After each step assert: at most one current admitted response; a retired or interrupted response never emits audio/captions after clear ingress; each captured generation has at most one retirement transition; each completed interruption retires all captured generations exactly once; no grant commit or context admission after its scope deadline/closure; rejected pre-admission writes have effect none; admitted ambiguous writes stay unknown without replay; all observations agree with the committed response identity; stale epoch/fence/token/timer inputs cannot mutate current work; queue bytes/count remain bounded. After terminal close/drain assert zero owned timers, pending admission permits, unresolved API waiters and retained PCM; late external promises can still settle but have no authority or retained payload. Verify progress under explicit fairness assumptions: when all required journal/admission/receipt events succeed, finish settles and the next queued input promotes. Without receipts, timeout produces the gap/barrier rather than successful retirement.

Add an independent bounded statechart model under new `tests/voice/fixtures/realtime-statechart.mjs` and new `tests/voice/realtime-model.test.mjs`. Use Node only, no new dependencies or CI services. Model idle/preparing/creating/active/interrupting, separate unknown knowledge, one waiting input, two response identities, two generations, two interruption IDs, one epoch change and before/after deadline buckets. Exhaustively BFS canonical states to fixpoint with a 100,000-state hard ceiling; print state/edge counts. Exceeding the ceiling fails and requires a reviewed abstraction change. Keep the reference transition relation independent of the production reducer. Compare abstracted production traces to allowed model edges and run safety invariants on every reachable model state. Explore terminal strongly connected components to find fair-success paths stranded behind an interrupt. Model failed/missing effects as explicit environment choices; never claim liveness without receipt/fence fairness. Mutation checks must demonstrate that removing clear fencing, allowing stale scope admission, accepting the wrong interrupt finish, and releasing after the first of two truncates produce counterexamples. TLA+ is deferred: the bounded executable statechart meets the requested model-check gate and avoids a new toolchain.

Both `.test.mjs` files are collected by the existing test glob and copied into installed voice scenarios by the existing package verifier. They must not import unpublished private modules in the installed consumer. Exercise the reducer through a source test seam locally, and drive the public adapter in installed mode against the same normalized model traces. Do not add a public test-only export or change publishing configuration. Inspect package verifier copying rules before selecting fixture locations; keep model fixtures under the already copied voice tree.
