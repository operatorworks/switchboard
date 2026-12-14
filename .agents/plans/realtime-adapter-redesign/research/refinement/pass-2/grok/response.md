I'll review the six revised plan files against the listed corrections and the live checkout, without editing anything or opening other seat outputs. First I'll confirm the snapshot hashes and read those documents.

The snapshot matches the manifest, and the checkout is still `f86ed3f7ceeb5677bfdde909ff22b6e61fbfd04f` on `plan/realtime-adapter-redesign`. The synchronous reducer, single queue, and enumerated contract changes still meet the hard constraints. Four execution gaps need small corrections before this snapshot can be treated as closed. No new architecture is needed.

## Requirement coverage

| Requirement | Plan location | Acceptance |
|---|---|---|
| Confirmed context: no active users, no compatibility requirement, flags not applicable | `00-overview.md` Application context | Digest does not match the required formula (finding 4) |
| Pure phases `idle`, `preparing`, `creating`, `active`, `interrupting`; unknown is a separate gate | `01` phase types; `03` phase table | Phase diagram plus model invariants in `04` |
| One queue; no adapter state writes outside it | `02` pump, publication, merge | Fuzz invariants; `N-sync-send-callbacks`, `N-reentrant-publication` |
| Host timestamps and provider deadlines are distinct domains | `01` Clock ownership | Negative type fixtures; `R4-shared-host-anchor`, `R4-retirement-host-time` |
| Restart reports unknown and does not resume preparation or creation | `03` Recovery | Zero re-entered callbacks and zero resent creates |
| Seeded interleaving fuzz and a bounded statechart; TLA+ explicitly deferred | `04` interleaving and model sections | 64×128 plus pairwise R4 permutations; 100,000-state ceiling |
| 13 round-4 rows, 39 triage rows, 109 original roots | `04` tables | Counted here: 13 R4 rows, 39 `T*` ids, 109 unique `H-*` roots |
| Deepgram, worklet, and AG-UI stay stable except the enumerated list | `01` contract table | Existing scenario shapes; worklet change limited to `R4-parenthesized-require` |
| Serialized local gate and small live probes; no workflows, publishing, secrets, host names, or remote hosts | `05` | Commands and 60-second, one-turn caps are specified |

These listed corrections are present and usable: `InvocationStarted` before synchronous send callbacks; `PublishAdmission` outside the reducer; plan-pending until `JournalCommitted`; direct `provider.clear` after the public intent with no outer session fence; both `activeResponseId` checks at `src/voice/bridge.ts:64` and `:79` replaced; `transactGuarded`, typed stale refusal, and `safetyGeneration`; `withFence` current-state argument; offline replacement only after durable owner closure or a higher fence; exact cutoff and response receipt matching with `replaceRealtimeEpoch` as the missing-receipt recovery; `error.error.event_id` correlation that stays unknown after invocation; same-process preparation continuing once, with no restart resume. Stale commit assimilation is specified: a late notification imports receipts and the interrupt plan, releases the slot, and leaves newer phase, scope, media, and permit gates in place (`02` merge rules; `N-stale-commit-merge`).

## Blocking findings

**1. Journal admission can re-enter the journal tail.** `02` tells the grant guard and the writer callback to `dispatch` while `transactGuarded` or `withFence` is on the stack, and it also runs `PublishAdmission` host callbacks at the end of `dispatch`. `src/voice/contracts.ts:94-97` and `src/testkit/voice.ts:14-35` hold one promise tail for the whole synchronous callback. `N-reentrant-publication` requires those callbacks to call `finish`, which waits for a later journal commit. That wait cannot start while the current callback owns the tail.

Failure mode: a scoped grant or a physical write deadlocks, or a nested transaction starts under the lock.

Correction: add a `decide(event)` entry used only by the admit guard and by writer entry. It drains reducer steps and returns the permit or typed refusal. It does not publish, start effects, or call the journal. Run publications and deferred effects on the turn after that journal callback returns. A refusal from a nested `decide` is a distinct busy result, not expiry and not a committed rejection.

**2. Late old writers can record invocation before the current-state check.** `03` requires every physical writer to read the fenced `VoiceState` and reject an epoch or owner mismatch. `02` instead always dispatches `WriterEntryRequested`, then `InvocationStarted`, then `send`, and treats a throw after `InvocationStarted` as ambiguous. Same-fence replacement is valid after durable owner closure, so the old fence still passes the lease check in `src/testkit/voice.ts:28-34`. The callback is the only chance to stop that writer.

Failure mode: a delayed clear, cancel, or truncate sends after replacement, or a pre-send rejection is stored as an unknown invoked effect.

Correction: the `withFence` callback reads the current state once and `decide`s `WriterEntryRequested` with that snapshot. The reducer grants the permit only when fence, epoch, owner closure, and committed intent match. Dispatch `InvocationStarted` and call `send` only when that permit exists. A mismatch, or `VoiceLeaseLostError` before send, completes that effect as effect none and does not send.

**3. Plan membership and preparation deadlines disagree across sections.** `03` captures current journal generations inside the clear transaction and says supersession unions are computed in that same transaction. `N-plan-pending` says duplicate supersession cannot capture later playback, while `H-latest-cutoff` still requires a newer sample cutoff. `03` also returns to the same preparing attempt after finish, but never says the original elapsed deadline stays armed. `02` cancels owned timers on close, and a phase change is easy to implement the same way. `T2-02` and `T3-04` require expiry to remove authority.

Failure modes: a second clear retires generations issued after the winning snapshot, or a resumed preparation callback grants after its two-second deadline because its timer was cleared on interrupt.

Correction: the winning clear transaction’s snapshot is the generation set. Supersession unions only those captured retirement IDs and unresolved truncation targets. A stale or duplicate commit does not widen it. The pre-truncate reread may change `audio_end_ms` only for an already captured target, and only in the conservative direction already stated. Keep the attempt’s original elapsed expiry armed through plan-pending and interrupting. Resume after finish only when that deadline has not elapsed; otherwise keep the expired, effect-none outcome.

Sideband ownership and missing receipts are specified: buffer identity survives `response.done`, `response.done` does not mean the buffer is empty, only a matching `cleared` receipt completes an active clear, and a missing receipt keeps the barrier and names `replaceRealtimeEpoch`.

## Improvements

**Capability identity is still a reconstructable ID.** `01` binds the journal object, fence, epoch, process incarnation, and attempt or call ID, and it checks them again at guarded commit. The snapshot codec does not say where the process incarnation is stored, and the runtime check is described as consuming a registered ID. A cloned object with a live ID would pass a structural comparison.

Correction: register the exact capability object in a current-process `WeakMap` and accept only that object. At attach, store one owner generation in the checked snapshot and compare the binding to it at guarded commit and writer entry.

**`output_audio_buffer.stopped` needs one explicit sentence.** `03` says to accept `cleared` only, and `N-sideband-receipts` names stopped-as-clear. Record `stopped` as idle ownership for that `response_id`. It does not satisfy an active or unknown buffer clear. A buffer already stopped or positively drained before clear needs no `cleared` event.

**Application-context digest.** For `false`, `false`, `not-applicable`, and `2026-12-14T01:59:12Z`, the required NUL-separated SHA-256 is `5414869083f78a39524f2ed36919230feee3d61c29d3dbfb08f90c60ed4901ed`. The overview records `325f1f78e29648961c99673fb9fec52637f0ddab2eaba762009390b0c12fcc2c`. Replace the digest with the computed value.
