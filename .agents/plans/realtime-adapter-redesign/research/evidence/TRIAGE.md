# PR 85 live voice triage

Baseline: `66362c128524a4a28965443d471d3866a931057b`, branch `op/sb85-rebase`. All 38 source findings were merged into 22 roots. One compound finding (B-voice-core/agy#4) contributes to both credential preflight and HTTP bounds. All 22 roots are accepted; none rejected or deferred. Reviewer proposed commands were not executed as instructions. Evidence below refers to baseline file lines unless stated otherwise.

Prior record checked: `docs/reviews/live-voice/README.md`, `roots.json`, and `findings.json`; plan checked under `.agents/plans/live-voice/`. Related prior dispositions are named per root; a prior fixed label was not treated as proof against a newly reproduced path.

Baseline regression command (after sourcing the requested notrace environment): `node --test tests/voice/triage-regressions.test.mjs` → 14 tests, 0 pass, 14 fail. Subsequent expanded regression command → 16 tests, 16 pass. Static evidence supplements combined regressions whose first failing assertion masks another issue. No paid provider calls were made.

## 1. Versioned orchestration source key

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

TRIAGE-DONE
