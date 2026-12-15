I'll review the numbered plan snapshot against the checkout and the brief, then map each required outcome to a plan location and acceptance criterion. No files will be edited.

Snapshot hashes match the manifest. Next I’ll check the journal, interrupt, and epoch boundaries the design depends on.

The selected synchronous pump and guarded commit can meet the constraints. The test journal already applies a pure reduction and its commit in one synchronous turn, so a non-retried admit step fits there. Five corrections belong in that design: the writer-admission turn, stale-commit generation plus epoch registration, the exact provider receipts, the grant and tool predicates, and a portable traceability table.

## Coverage

| Requirement | Plan | Acceptance |
|---|---|---|
| No active users, no compatibility requirement, flags not applicable | `00-overview.md` application-context block | `05-execution-handoff.md` rollout: direct replacement, schema 1 discarded through reconciliation |
| One pure reducer; phases idle, preparing, creating, active, interrupting | `01` `LanePhase`; `02` `reduceRealtime`; `03` phase table. Unknown is a separate gate, not a resumed phase | `02` and `05`: the queue is the only adapter writer; source review shows no callback writes state |
| One queue for provider events, clear, finishInterrupt, preparation completion and expiry, transport admission and completion, and timers | `01` event list; `02` pump | `02`: clear and expiry reduce while a journal call is pending; `04` `R4-clear-preempts-pending-media` |
| Provider-deadline UTC and boot-anchored host time are distinct; mixing is a type error | `01` `clock.ts` brands; shared `createVoiceHostClock` | `01` negative fixtures; `05`: cross-domain assignment fails `npm run check`; `R4-shared-host-anchor`, `R4-retirement-host-time` |
| Restart of in-flight preparation or creation is unknown and reconcile; no durable resume | `01` volatile expiry, scopes, and proofs; `03` recovery | `03`: zero re-entered preparation, zero resent create, one `response-create-unknown`, one authoritative reconciliation |
| Seeded interleaving fuzz and a CI-cheap statechart. Invariants: one active response, no audio after clear, each captured generation retired once, no grant or context write after scope expiry, no timers left | `04` interleaving and statechart sections. TLA+ is explicitly deferred | `04` budgets and mutation checks; `05`: both pass with zero timer, permit, waiter, and PCM leaks |
| All 13 round-4 findings and earlier Realtime roots map to named regressions | `04` R4 table (opus 0, sol 0–6, agy 0–4) and `H-*` table | `05`: every mapped case executes in source and in the installed package. Triage IDs are incomplete; see finding 5 |
| Deepgram, worklet, and AG-UI stay stable except listed changes | `01` contract table: `connect` context, required `hostClock`, `clear` plan, scope attempt and grant capability, branded playback times, optional `transactGuarded`, provider schema 2 | `01`: existing scenario shapes pass; pause if a wider consumer change appears |
| Immutable interrupt plan, shared host clock, guarded scope commit, terminal tool permit | `01` `VoiceInterruptPlan` and `transactGuarded`; `03` one plan, sideband and relay predicate, eligibility permit | `03` and `R4-drained-retire-without-truncate`, `R4-partial-truncate-ack-keeps-waiting`, `R4-preentry-dual-expiry-no-effect`, `H-durable-tool-eligibility` |
| Small live tests and the serialized gate, on this machine, no ssh, no workflow, publishing, or secret edits, no hostnames or home paths in committed files | `05` gate and live commands; `OP_CI_ENV` is the portable environment spelling | `05` definition of done. `04` still embeds forbidden identifiers; see finding 5 |

Round-4 evidence has 1 + 7 + 5 findings. The two opus coverage gaps are notes that a full suite was not re-run; they are not additional product roots.

## Findings

### 1. Blocking — writer admission can deadlock the journal or accept `response.created` before invocation

**Location:** `02-reducer-and-queue.md`, “One synchronous pump” and “Transport admission versus completion”.

**Evidence:** `src/testkit/voice.ts` holds `tail` for the whole synchronous `transact` callback and for the synchronous part of `withFence`. A nested `transact` or `withFence` from inside that callback waits on the same `tail`. `02` says effects start only after the pump stack unwinds, and also says the interpreter must consume the permit and call `send` in that same turn, with no asynchronous gap, while synchronous provider callbacks only append until invocation is recorded.

**Failure mode:** One implementation starts `send` from a deferred effect after `withFence` has released the lock, so clear or expiry can pass a writer that already passed the permit check. The other calls `send` while the pump is idle, so a mock that emits `response.created` inside `send` drains that event before `TransportInvoked` is queued. The reducer can reject or cancel the response it just admitted, or start the acknowledgement deadline without an admission time. Running the effect list before `dispatch` returns deadlocks on `tail`.

**Correction:** Keep deferred launch for ordinary effects. Define a separate admission turn that holds the pump from `WriterEntryRequested` until `TransportInvoked` is queued: reduce the permit, call `send` only if that permit is still valid, queue invocation, then drain. Re-entrant `dispatch` only appends during that turn. The turn must not call `transact` or `withFence`. `transactGuarded` stays a synchronous admit into an idle pump; its effects stay queued until the host callback returns and the lock is released.

### 2. Blocking — a stale commit can restore phase, and epoch replacement has no single owner

**Location:** `02` persistence protocol; `03` “Recovery and epoch replacement”.

**Evidence:** `update` in `src/voice/openai-realtime/session.ts` writes the whole `providerState` from the in-flight reduction. `replaceRealtimeEpoch` commits directly on the journal and does not take a runtime. `createVoiceSession` runs `reconcile` before `provider` is assigned, so the normal restart path is offline; a later call can still arrive while a connection is attached. `02` says `JournalCommitted` must not replace newer clear, close, or expiry gates, and it tells the implementer to document the field map rather than specifying one.

**Failure mode:** The pure reduction of an in-flight create or context intent sees journal state from before a local clear or expiry, commits `creating` or `effect: unknown`, and the commit result is copied back over the local gate. A second short-lived runtime can do the same to a live epoch. Restart then either resumes work the plan forbids or loses the newer barrier. The grant guard does not cover these ordinary adapter transactions.

**Correction:** Give every adapter durable request a `safetyGeneration` captured when it is issued. Clear, close, expiry, and epoch replacement increment it. `JournalCommitted` may union monotonic receipts and host fields, and it must leave phase, permits, and operation effect unchanged when the commit’s generation is older. Use `transactGuarded` for those adapter writes as well as scoped grants, and discard the candidate when the generation or the attempt no longer matches. Register the live runtime on the journal and fence, and remove it on close. `replaceRealtimeEpoch` dispatches into that runtime when it exists; otherwise it applies one offline transition. It must not construct a second machine for a registered journal.

### 3. Blocking — sideband and relay completion do not name the receipts the wire actually produces

**Location:** `03` “One interrupt plan and exact retirement”.

**Evidence:** The client event list says `output_audio_buffer.clear` is answered by `output_audio_buffer.cleared`, and that `response.cancel` should precede it. The published property list for `cleared` is `event_id` and `type`; the example also shows `response_id`, while `started` and `stopped` document `response_id` in prose. `response.cancel` is observed as `response.done` with `status: "cancelled"`, or as an error when nothing is in progress. `conversation.item.truncated` carries `item_id`, `content_index`, and `audio_end_ms`. The checkout sends `output_audio_buffer.clear` and then sets `interrupting` false immediately (`session.ts` clear path). `receive` handles `conversation.item.truncated` by item and content index only, and it never handles `output_audio_buffer.cleared`. `protocol.ts` does not name either receipt.

**Failure mode:** An agent waits for a `response.cancelled` event, treats transport completion as the clear receipt, or requires `response_id` on `cleared`. Sideband finish then waits forever, or a drain event `output_audio_buffer.stopped` releases the barrier. On relay, a truncated item with a different `audio_end_ms` counts as the frozen cutoff. A cancel error when no response id was sent is treated as a missing `response.done`.

**Correction:** Relay evidence is `conversation.item.truncated` with the same item, content index, and frozen `audio_end_ms`. Cancellation evidence is `response.done` with `status === "cancelled"` for the admitted response id. An error for cancel-when-idle resolves that cancel as effect none. Sideband clear evidence is `output_audio_buffer.cleared` for the single admitted in-flight clear. If `response_id` is absent, that in-flight operation still completes. If it is present and differs from the cancelled id, leave the barrier unknown. `output_audio_buffer.stopped` does not satisfy the clear. A second cleared event does not complete a newer host id. Add these predicates to `R4-stale-interrupt-supersession` for both modes.

### 4. Blocking — scoped grant routing and terminal tool eligibility still use the old journal predicates

**Location:** `01` scope capability; `03` preparation, delegation, and tool permit.

**Evidence:** `bridge.grant` calls `scope.assertActive()` inside `journal.transact`. `invoke` rejects unless `activeResponseId` is `active` both for the current response and for the grant’s response. `activeResponseId` is true only while `status === "active"`. `03` says a completed response gets a short-lived permit and that `invoke` must stop requiring the response to remain active. `01` says `assertActive` queues `ScopeCheckRequested` and must not be called from a pure reduction. The one-grant rule in the same transaction counts every grant for the turn, including a revoked unused grant from a retired epoch.

**Failure mode:** Sharing today’s grant callback as the pure helper dispatches `assertActive` under the journal lock and runs it again on retry. After `response.done`, the new permit exists, but the remaining `activeResponseId` checks still reject the tool call, so the adapter keeps the response active to make the bridge work. Epoch replacement revokes the old unused grant, and the old uniqueness check then rejects the fresh grant `R4-new-epoch-reprepares` requires.

**Correction:** `reduceGrant(state, input)` takes no scope. It rechecks the accepted turn, response binding, and payload. A prior grant for that turn blocks a new one unless that grant’s epoch is retired, it is revoked, and `operation` is null. A consumed grant still blocks. Scoped `grant` only authorizes targets, then enqueues through the scope. The queue’s guarded commit runs `reduceGrant` and then admit. Admit fails unless the sampled attempt is still the live scope, covering expiry, clear, close, and epoch change, not only the elapsed timer. `invoke` authorizes with the permit, grant, and target. It does not call `activeResponseId`. The permit’s process token is not restored on hydrate; restart completes pending eligibility as unknown and does not dispatch.

### 5. Blocking — triage traceability is duplicated, and the committed text contains a hostname and home paths

**Location:** `04-regression-verification.md` triage history. Only `T1-01`, `T2-01`, and `T3-01` are stable IDs. Later sections of all three triage files are pasted more than once, including the ledgers at the `<local-path>` and `local execution machine` lines.

**Evidence:** `TRIAGE.md` has 22 numbered roots, `TRIAGE2.md` 8, and `TRIAGE3.md` 9, plus deferred root 9. The R4 table and the `H-*` table are usable. The triage body is not a table the manifest can parse, and it repeats `<local-path>` and `hostname local execution machine`. `05` already uses `OP_CI_ENV` and forbids those identifiers in committed files.

**Failure mode:** The manifest implements the three `T*-01` rows and treats the pasted ledgers as narrative. Later roots, including relay interrupt acknowledgement, scope expiry, and the deferred forward-step clock note, get no executed id. The plan commit violates the path and hostname constraint.

**Correction:** Replace the pasted ledgers with one row per numbered root, `T1-01` through `T3-09`, each naming the `R4-*` or `H-*` case that executes it, or a new case when none does. Keep the deferred forward-step root as an explicit non-resend assertion. Omit hostnames, home paths, and command transcripts.
