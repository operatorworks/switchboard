No safe architecture change is needed, but the snapshot is **not ready**. I found five blocking corrections and five improvements, listed below. Four of the blockers are interface and sequencing gaps where the plan promises something the session-to-adapter path at f86ed3f can't deliver as written. The fifth is a broken traceability table, plus committed-file hygiene violations. All six snapshot hashes match the manifest. I did not edit, commit or run any live call.

## Requirement coverage map

| # | Requirement | Plan location | Acceptance criterion | Status |
|---|---|---|---|---|
| 1 | One reducer with phases idle/preparing/creating/active/interrupting; pure (state, event) | 01 "Phase, event and effect types"; 02 | Discriminated `LanePhase`; `reduceRealtime` reads no clock or I/O; source review; model comparison | Covered; see B4 and B5 |
| 2 | One ordered queue for every input; no mutation outside it | 02 "One synchronous pump" and "Queue bounds" | Held-callback tests; "queue is the only adapter state writer" | Covered at the adapter API only; **B3, B4** |
| 3 | Provider-deadline UTC kept apart from host timestamps, as a type error | 01 "Clock ownership" | Negative `@ts-expect-error` fixtures; anchor and retirement probes | Covered |
| 4 | Restart turns in-flight work into unknown/reconcile via the existing gap path; no durable resume | 03 "Recovery and epoch replacement" | Zero re-prepare, zero resent create, one `response-create-unknown` gap | Covered; I5 |
| 5 | Seeded interleaving fuzz with the listed invariants | 04 "Deterministic interleaving" | 64 seeds × 128 choices, invariant list, leak checks | Covered; missing a reentrant-callback family (B4) |
| 6 | Statechart or TLA+ check, cheap enough for CI | 04 statechart BFS, 100k-state ceiling, mutation checks | Exhaustive BFS; TLA+ deferred | Covered |
| 7a | Every round-4 finding → named regression | 04 "Round 4" | 13/13 rows; I confirmed opus 1 + sol 7 + agy 5 against the JSON | Covered |
| 7b | Every TRIAGE/TRIAGE2/TRIAGE3 root → named regression | 04 "Triage history" | — | **Broken (B1)** |
| 7c | docs/reviews/live-voice roots | 04 "Original review roots" | 109 `H-*` rows = 109 entries in prior-roots.json | Covered |
| 8 | Neutral contracts stable; every change listed | 01 contract table | Deepgram/worklet/AG-UI scenarios still pass | Mostly covered; one change not listed (I4) |
| 9 | Small live tests with existing credentials | 05 "Small live gate" | One turn per strategy, 60 s cap, no secrets | Covered (credentials absent; correctly not claimed as passing) |
| 10 | Full serialized gate | 05 | Exact command list via `$OP_CI_ENV` | Covered |
| 11 | Note the parallel `dist/` race | 05 | Stated | Covered |
| 12 | Heavy runs local; no ssh | 05 | Stated | Covered |
| 13 | No workflow, publishing or secrets changes | 00, 05 | Final diff review | Covered |
| 14 | No hostnames, IPs or home paths in committed files | — | — | **Violated (B2)** |
| 15 | Application-context assumptions stated | 00 | JSON block plus prose | Covered |
| 16 | Plan only; commit; external summary file | 00, 05 | Caller-owned | Covered |

## Findings

### B1 — blocking — Triage traceability table is corrupted; about 36 roots have no named regression

- **Where:** 04, lines 29–905.
- **Evidence:**
  - The table's rows contain raw TRIAGE markdown pasted into cells, which breaks the table.
  - Between lines 29 and 905 there are 72 `## n.` section headings; 36 of them are duplicates, so each section appears twice.
  - Only three triage IDs exist anywhere in the file: `T1-01`, `T2-01`, `T3-01` (lines 271, 604, 801).
  - Everything else has no named regression: TRIAGE.md §2–22, TRIAGE2.md §2–8 and TRIAGE3.md §2–9. That includes core Realtime roots such as TRIAGE2 §2–4 (expired preparation, deletion grace, ACK window) and TRIAGE3 §2–5 (interrupt identity, deferred scope bypass, pre-write expiry, clock leakage).
- **Failure mode:** The implementing agent can't fill in `realtime-regression-map.mjs` with a complete set, so "every root maps to an executed case" fails or gets satisfied by hand-waving.
- **Correction:**
  - Rebuild the table as one row per section: `T{1,2,3}-{nn}` → regression name → required observation, with a link to the evidence anchor instead of pasted text.
  - Map roots that duplicate a round-4 case explicitly to the same name, e.g. TRIAGE3 §5 → `R4-shared-host-anchor`, TRIAGE3 §2 → `R4-stale-interrupt-supersession`.
  - Give "Gates and final state" sections no row.
  - Add an acceptance check: every `^## [0-9]+\.` heading in the three TRIAGE files has exactly one row.

### B2 — blocking — Committed plan files contain home paths and a hostname

- **Where:**
  - 04 lines 255, 264, 493, 502, 509: the op-ci env path, a home session worktree path, and the remote hostname.
  - `research/evidence/TRIAGE.md:231,240`.
  - `research/refinement-packet-1.md:19,31,33,38`.
- **Failure mode:** This breaks the user's hard rule. It also contradicts the brief's claim that the evidence is "portable". The snapshot directory sits inside the plan directory, so it would be committed too.
- **Correction:**
  - Redact to placeholders (`$OP_CI_ENV`, `<session-dir>`, "remote host") in the final plan files, the evidence copies and the refinement packet. Either redact the immutable snapshot copy as well or keep it out of the commit.
  - Add a grep for these patterns to `research/verification.md` as a pre-commit check.

### B3 — blocking — The public interrupt doesn't reach the adapter until the journal fence lock frees up

- **Where:** 02 "A clear event reduces synchronously when the caller submits it, even while earlier durable effects are pending" vs 03 session integration.
- **Evidence:**
  - `src/voice/session.ts:115` calls `effect(() => provider!.clear(...))`. Per :82 that is `withVoiceDeadline(journal.withFence(...))`.
  - The testkit's `withFence` (`src/testkit/voice.ts:28-31`) runs the writer only after `tail`, i.e. after every pending transaction.
  - The command's own intent `transact` at :88 is queued the same way.
  - So while an adapter commit is held, adapter `clear` is never called. The adapter-level guarantee is real, but `R4-clear-preempts-pending-media` run through `createVoiceSession` (which 03 requires for boundary-crossing triggers) can't pass. If the held commit is the adapter's and it needs clear to progress, it can also stall.
- **Correction:** In 03, assign this change explicitly:
  - `VoiceSession.command` calls `provider.clear(id)` directly, not inside `effect`/`withFence`, immediately after the control intent commits.
  - The adapter's own `response.cancel` and `output_audio_buffer.clear` writes take the fence through the writer-permit path.
  - Define "clear ingress" for the invariant as the adapter API call. Document that the window before the intent commits is covered only by the session's existing `stopRenderer()` and `captureStamp` bump. Replay idempotence needs the intent first, so the clear can't move before it.
  - Add a session-level variant of the R4 case with a held adapter commit.

### B4 — blocking — Reentrant host callbacks can run audio after clear under FIFO

- **Where:** 02 "Reentrant user/transport callbacks append to the same queue…" and "no callback for that interrupted generation may begin after clear ingress".
- **Failure mode:**
  - Suppose `onAudio`, `onCaption`, `stopRenderer` or `onGap` run while the pump is draining.
  - Audio events a1 and a2 are queued. Inside `onAudio(a1)` the host calls `clear`. That clear is appended after a2, so `onAudio(a2)` starts after clear ingress. This breaks the fuzz invariant.
  - The plan also says clear "emits stopRenderer before returning", which only works if that callback runs at the end of the step, not inside the drain.
- **Correction:**
  - Never invoke host callbacks while the pump is draining.
  - The reducer emits publication descriptors. After the pump goes idle, the interpreter invokes each callback only after a synchronous `PublishAdmission` dispatch: the same one-use permit pattern 02 already uses for writer entry.
  - A clear issued reentrantly from any callback then finds the pump free, reduces immediately, and refuses the next publication.
  - Split effects into two classes:
    - Synchronous end-of-dispatch callbacks: `stopRenderer`, `onGap`, media.
    - Deferred launches: journal, transport, preparation, timers.
  - Add a fuzz family in which callbacks call `clear`, `drained`, `receive`, `finishInterrupt` and `close` reentrantly.

### B5 — blocking — The interrupt plan's membership can't be captured by a synchronous reducer step

- **Where:**
  - 01 says the `interrupting` variant "carries … captured retirement IDs, immutable expected truncate keys".
  - 03 says "Realtime clear captures one authoritative immutable `VoiceInterruptPlan`".
- **Evidence:**
  - Generations are durable facts owned by the session: `issuePlayback` and `advancePlayback` (`session.ts:160-175`) and `mergePlayedAck`. They never pass through the adapter queue.
  - The current capture happens inside a transaction (`session.ts:104`; adapter `:223`).
  - A synchronous clear step has no durable generation view.
- **Failure mode:** The implementer keeps a mirror of generations in reducer state, built from stale reads. Membership goes wrong: the R4 sol#0/agy#0 drained-generation class, or new generations captured.
- **Correction:**
  - Clear ingress only closes the gates and records `interrupting{plan: pending}`.
  - The plan is computed by a pure helper inside the adapter's durable clear transaction, from the journal's current `generations`. It becomes immutable when `JournalCommitted` merges it.
  - `clear()` resolves with the plan only after that commit. A `finishInterrupt` that arrives earlier waits for it.
  - The supersession union also happens in that transaction.
  - Add "plan-pending" to the statechart abstraction.

### I1 — improvement (stop condition) — The sideband clear receipt is unnamed and unverified

- **Where:** 03 "Sideband sends response.cancel before output_audio_buffer.clear and requires its matching provider clearing receipt".
- **Evidence:**
  - Today the adapter treats a sent sideband clear as complete (`session.ts:229-231`).
  - The plan neither names the receipt event nor shows that the sideband control socket receives it. The output-audio-buffer events are WebRTC-transport behavior.
  - 05 states sideband is fixture-qualified only.
- **Failure mode:** The fixture emits the receipt, so tests pass. In production, every sideband interrupt times out and keeps its barrier.
- **Correction:**
  - Name the exact accepted server events, e.g. the buffer-cleared event and/or a `response.done` with status cancelled for the captured response.
  - Record whether each is documented for sideband delivery.
  - If it isn't documented, define a degraded completion rule, such as accepted clear send plus the captured response's terminal. Label it with its evidence level. Never leave a silent wedge.

### I2 — improvement — No concrete reconciliation exit for an interrupt barrier stuck on missing evidence

- **Where:** 03 says a finish timeout "retains the durable barrier", and a new clear "unions … unresolved targets".
- **Evidence:** `reconcileResponse` (`session.ts:431`) handles responses only.
- **Failure mode:** One lost truncate receipt carries into every later clear, so the lane is blocked until something outside this plan happens. That contradicts 03's own "concrete reconciliation path".
- **Correction:**
  - After a finish timeout with required targets still unresolved, emit an existing epoch-replacement gap code.
  - Name `replaceRealtimeEpoch` (or a typed host proof) as the only release, and model it in the statechart liveness check.
  - Also require the relay truncated receipt to match the frozen `audio_end_ms`, not just the item and content index.

### I3 — improvement — Provider `error` handling is unspecified

- **Evidence:**
  - Today any error except `input_audio_buffer_commit_empty` moves creating/cancelling to unknown (`session.ts:390`).
  - Plans 00–03 and 05 say nothing about error events.
- **Failure mode:** A benign cancel-not-active error from a cancel racing `response.done` either forces unknown and blocks the lane, or gets ignored in a way that hides a create the provider actually rejected.
- **Correction:**
  - Send a deterministic client `event_id` derived from the effect ID on every write.
  - Decode the correlated event ID in the error.
  - A correlated rejection of a create counts as positive not-created evidence (effect none). A cancel-not-active error is benign once a terminal is known. Uncorrelated errors report a gap only and change no phase.
  - Add a fuzz event and a regression row.
  - Verify the error field shape against the reference the caller already checked.

### I4 — improvement — The tool permit's expiry and process token can't be enforced in `bridge.invoke`

- **Evidence:**
  - `bridge.invoke` is a pure `journal.transact` reduction (`bridge.ts:62`). The bridge options have no clock (:10-16), and 02 forbids sampling clocks in reductions.
  - Carrying a process token would change `EligibleVoiceCall`. It is publicly exported (`src/voice/index.ts:13`), and that change is not in 01's contract table.
- **Correction:**
  - Authority ends when the adapter commits the no-execution disposition under the call key. `callWasClosed` is already enforced at `bridge.ts:67`. The bridge checks the permit's durable status, not its expiry.
  - Either drop the token or list the `EligibleVoiceCall` change in 01.

### I5 — improvement — Epoch ownership on replacement and restart

- **Where:** 03: `replaceRealtimeEpoch` submits "through … the owning live runtime when attached".
- **Evidence:**
  - No registry exists for a standalone export to find a runtime.
  - A new-epoch adapter can't hydrate before replacement: the lane epoch check at :63 rejects it.
  - The old adapter is already fenced by the epoch check at :60.
- **Correction:**
  - Keep replacement a single offline checked transaction.
  - Hydration rejects a lane that hasn't been replaced, through the reconcile gap.
  - Add a fuzz assertion that old-runtime writes fail on epoch mismatch.
  - Add `providerEpoch` and `fence` to `VoiceConnectContext`, read from the snapshot `session.connect` validated, instead of trusting the host closure's epoch.
  - Make the "authoritatively retired" delegation exception a durable predicate: `grant.revoked && grant.operation === null && grant.epoch < s.providerEpoch`.

### I6 — improvement — Retirement set for providers whose `clear` returns void is ambiguous

- **Evidence:** `session.ts:104` captures only undrained generations for truncation, while :126 retires all unretired ones. 03 says "original captured generation IDs" without saying which set.
- **Failure mode:** If the implementer picks the truncation subset, drained Deepgram generations never retire.
- **Correction:** Capture two sets at intent time: all unretired generations (to retire) and the undrained subset (to truncate).
