## Focused follow-up on snapshot-2

I read all six numbered files and their hashes match the manifest. I checked them against source at `f86ed3f`. I did not open `dispositions.md`, any other seat's output, `proposals` or `decision.md`, and I ran no reviewer commands.

### Requirement coverage

| Requirement | Status |
|---|---|
| Reducer with five lane phases plus a separate unknown gate | Covered (01, 03) |
| One synchronous queue for every input; effects deferred | Covered (02), with one boundary gap (B2) |
| Separate host, provider-UTC and elapsed time types | Covered (01): shared host clock passed in through `VoiceConnectContext`; negative type fixtures |
| Restart turns in-flight preparation or creation into unknown, with no resume | Covered (03 Recovery) |
| Seeded fuzz plus a bounded statechart model; TLA+ deferred | Covered (04), including the required invariants and timer, permit and payload leak checks |
| Traceability | Covered. Counted: 13 R4 rows, 39 triage rows (22/8/9, matching the section counts in `TRIAGE*.md`), 109 `H-*` rows and 13 `N-*` cases |
| Neutral contract changes listed; Deepgram, worklet and AG-UI kept stable | Covered (01 table) |
| Serialized gate, live tests, no ssh, no workflow/secrets changes, portable paths | Covered (05) |
| Correlated errors keyed on `error.error.event_id`; invoked writes stay unknown | Covered (03) |
| Plan-pending and exact matching of truncate cutoffs and receipts | Covered (03) |

Answers to the five questions:

1. **Can journal guards enter the queue without a nested lock or effect launch?** Mostly yes. Effects are deferred, and in the testkit `transact`/`withFence` run their callbacks from `tail.then`, after the pump's call stack has unwound (`src/testkit/voice.ts:14-35`). One gap remains (B2).
2. **Can stale commits be absorbed without old authority?** Yes. The field-level merge rule, slot release, `safetyGeneration`, and "evidence only, authority recomputed" (02) close this. One improvement remains (I2).
3. **Are grant and tool capabilities bound and unforgeable?** Yes. They bind the journal object, fence, epoch, process instance and attempt ID. The reducer registers and consumes their IDs, a private symbol routes them, and the guarded commit plus `withFence` current state recheck them. Both `activeResponseId` checks in `src/voice/bridge.ts:64,79` are explicitly replaced.
4. **Does offline replacement shut out late old writers?** The current-state epoch check does. The new owner-closure precondition, however, conflicts with the session's teardown order (B1).
5. **Are plan-pending, sideband ownership after `response.done`, missing receipts and scope deadlines specified?** Plan-pending, sideband ownership after `response.done` and missing-receipt recovery are specified. How preparation authority behaves while an interruption is in progress is not (I1).

## Blocking findings

### B1. The offline-replacement "owner closure" precondition can wedge ordinary reconnects

**What the plan says.** 03 Recovery says the host first closes the prior runtime, which durably records owner closure. Replacement then requires either that closure marker at the same fence or a higher fence. 01 (the `replaceRealtimeEpoch` row) and `N-offline-replacement-owner` repeat this.

**What the source does.** Every session teardown path advances `providerEpoch` durably at the same fence before the old provider's close runs, and two of them don't wait for that close:
- `src/voice/session.ts:206-207` (`transportLost`): `s.providerEpoch++` in a `change(...)`, then `finally { void prior?.close()... }`. The close is fire-and-forget.
- `src/voice/session.ts:222-223` (blocked resume): same pattern, followed immediately by `await connect()`.
- `src/voice/session.ts:78-79` (shutdown): advances the epoch, then awaits close.

02's persistence protocol also requires every adapter transaction to "recheck the fence/provider epoch". So an old runtime's closure transaction either fails that recheck (the epoch has already moved) and the marker never commits, or is exempt and races the host's replacement call. A faulted or blocked runtime may not be able to commit anything at all. Neither path acquires a higher fence.

**Result.** Following the plan as written, ordinary transport-loss recovery at the same fence can't replace the epoch. It stays blocked until something acquires a higher fence. The marker also adds no safety: the plan's own current-state checks already reject every old writer once `providerEpoch` has advanced. The existing adapter already pins this (`src/voice/openai-realtime/session.ts:60`: `if (s.providerEpoch !== options.epoch) throw`).

**Smallest correction.** Make the durable invalidation predicate this: `current.providerEpoch > lane.epoch`, committed under the current fence by the provider-neutral session teardown transaction, OR a higher fence than the snapshot's owner fence. That matches what `replaceRealtimeEpoch` already checks at `src/voice/openai-realtime/session.ts:464-466`.
- Every adapter `transact`/`transactGuarded` helper and every `withFence` writer must require `current.providerEpoch === boundEpoch && current.fence === boundFence`.
- The old runtime's closure record becomes optional diagnostic evidence, not a precondition.
- Amend `N-offline-replacement-owner` to add: after `transportLost` and after a blocked resume, hold the old `close()` (or let its transaction fail). Same-fence replacement must still succeed, and a held old preparation, writer entry or adapter commit must be rejected by the epoch check.

### B2. A dispatch made inside a host boundary can run host callbacks between the decision and the commit or send

**What the plan says.** 02: "After a dispatch drains, each publication descriptor obtains a one-use `PublishAdmission` decision… then invokes its host callback synchronously," and publication callbacks may reentrantly call `clear` or `close`. Separately, the commit guard, `WriterEntryRequested` and `InvocationStarted` are synchronous dispatches made inside the host's `transactGuarded` guard or the `withFence` writer turn.

**Counterexample.**
1. A scoped grant's guard dispatches its admission event. The reducer admits it.
2. The same queue drain also reduces an earlier event that produces an `onGap` publication. The dispatch flushes that publication before returning.
3. The host's `onGap` handler calls `close()`. Scopes are invalidated and `safetyGeneration` advances.
4. Control returns to the guard, which already holds "admit". The host commits the grant after scope closure. That breaks the fuzz invariant "no grant commit … after its scope deadline/closure".

The same sequence between `InvocationStarted` and `send` invokes the transport after `clear`/`close`. 02 forbids that ("cannot send A after … clear, close").

**Smallest correction.** Define boundary dispatches (commit admission, `WriterEntryRequested`, `InvocationStarted`, scope check) as decide-only:
- They reduce the queued events and return the decision.
- Publication flushing and effect launch happen only from the deferred top-level launcher, which should be named concretely (for example a `queueMicrotask` drain with a re-entrancy flag). They never run inside a host guard, a `withFence` writer or a `send` call stack.
- Synchronous provider callbacks from `send` likewise only enqueue and reduce; their publications are deferred.
- Add to `N-sync-send-callbacks` and `N-reentrant-publication`: no host callback runs inside a guard or writer turn, and a `close` from a publication callback can't follow an admit inside the same commit.

## Improvement findings

### I1. Preparation authority while an interruption is in progress is unspecified

T3-02 requires that a turn interrupted during preparation is created once after finish, with the "prepared grant unrevoked and host preparation run once". 03 lets an in-process preparation continue across an interruption. But 02 discards a guarded positive candidate whose `safetyGeneration` changed and then "re-evaluates" it, without saying whether a scoped grant, or a context write (`conversation.item.create` in `insertGrantContext`, `src/voice/openai-realtime/session.ts:412-420`), is admissible while the lane is interrupting.

If the grant is refused, the preparation callback probably fails and T3-02 regresses. If the context write is admitted, a provider write lands inside the interrupt barrier.

**Correction.** State it explicitly:
- `clear` does not close a live preparation scope.
- A re-evaluated scoped grant (journal-only) commits if the attempt is live and unexpired.
- Scoped context transport writes park, rather than being refused, until release. If the scope expires while parked, record rejected/effect none.
- Add both to the model abstraction and to `N-finish-before-preparation`.

### I2. A create intent that committed but was never invoked has no defined fate across clear or finish

A create intent can commit, then `clear` closes its permit before writer entry. The plan says the turn is created once after finish (T3-02) but doesn't say whether that reuses the old effect ID or replaces it. As written, the durable record stays `intent`, so a restart during the barrier reports a spurious unknown.

**Correction.** The interrupt release transaction durably marks the old create effect rejected/effect none (proven by permit refusal before invocation) and requeues the input with a fresh create effect ID. The old ID's late writer entry is refused by both the permit check and the current-state check. Add a trace to `N-stale-commit-merge`.

### I3. The session's truncate path is still wrapped and identity-free

`src/voice/session.ts:126-129` calls `provider.truncate(item, contentIndex, ms)` inside `effect(...)`, which is an outer `withFence` plus a 2 s deadline. The plan unwraps only `clear`. `truncate` carries no interruption ID, and the plan's deduplicated targets and frozen `audio_end_ms` depend on the adapter matching each call to a plan target.

**Correction.**
- Apply the direct-call rule to `truncate` and `finishInterrupt` too.
- Specify that the adapter accepts a truncate only for an unresolved `(item, contentIndex)` target in the current confirmed plan. A repeat call with a different cutoff for a frozen target, or a call for a target outside the plan, is rejected without a send.
- Cover both in `N-plan-pending`.

**Verdict.** The selected architecture holds; no new architecture is warranted. B1 and B2 are narrow changes to the specification and its named tests. Until both are applied, the plan should stay Blocked.
