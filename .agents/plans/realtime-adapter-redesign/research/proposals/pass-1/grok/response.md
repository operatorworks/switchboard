I'll ground one implementation proposal in the checkout, the brief, and the historical review evidence. First I'll read the request and the adapter source those reviews name.

The OpenAI Realtime adapter should become one mailbox and one pure reducer. Every input is an event. The only durable writes happen inside `journal.transact`. Provider-deadline instants and boot-anchored host instants are different types, so the mixes behind the last four review rounds fail typechecking.

Application context: `has_active_users=false`, `backward_compatibility_required=false`, feature-flag policy is not applicable. No flag, no schema-1 reader, no compatibility shim.

Reviewer probe output was not re-run. The races below were confirmed by reading the current source. `src/testkit/voice.ts` is the only `withFence` implementation in this checkout.

## Central idea

Replace the promise chain and the side flags in `src/voice/openai-realtime/session.ts` with an actor:

1. A single mailbox accepts every input: provider events, `clear`, `finishInterrupt`, `cancel`, `truncate`, `capture`, preparation completion and expiry, transport admission and completion, input-admission results, tool-dispatch results, `deliverFunctionOutput`, `insertGrantContext`, `reconcileResponse`, `reconcileFunctionOutput`, `completeAtQuietBoundary`, `drained`, timers, `tick`, and the first-event `recover`.
2. `reduceRealtime(state, event)` is a pure function of `(state, event)`. It returns the next durable lane, the next ephemeral actor fields, journal events, and a list of effects. It does not read clocks, call the transport, or invoke host callbacks. Clock samples are fields of the event, taken when the event is enqueued.
3. The mailbox applies that decision with `journal.transact`, then runs effects. Effects may perform a synchronous transport admission or start host work. They report back by enqueueing. They do not write the lane.
4. Host callbacks `prepareResponse` and `onTool` are started off the mailbox. The mailbox stays free so `clear`, provider events, and `deliverFunctionOutput` can run while those callbacks are in flight. The mailbox does wait for synchronous `transport.send` admission, so client-event order matches reducer order. It does not wait for the send promise. That promise is completion only, which is already the `VoiceTransport` contract at `src/voice/contracts.ts`.

The lane phase set is exactly `idle | preparing | creating | active | interrupting`. There is no `cancelling` phase and no `unknown` phase. An in-flight preparation or creation whose provider outcome is not known stays in `preparing` or `creating` with `reconcile` set and the operation `outcome-unknown`. Promotion and resend stay blocked until `reconcileResponse`. Restart uses that path. It does not resume a callback or resend `response.create`.

## Data and state ownership

**Host clock, one anchor per session.** `createVoiceSession` in `src/voice/session.ts` already samples `bootWall` and `bootMono` at lines 19–24 and refuses reconnect when `lastHostTime` is ahead of that anchor (line 58). The adapter samples a second anchor at `session.ts` lines 45–46 and writes it to `lastHostTime` and `lastActivityAt`. Those anchors diverge when the wall clock steps between the two constructions. The session owns the only `HostClock`. `VoiceStrategy.connect(host)` receives it. `createRealtimeConnection` takes that same object and does not sample its own boot anchor.

**Provider deadline clock, adapter-owned and not durable.** The existing nondecreasing UTC estimate (lines 37–44) remains the provider-deadline clock: it adopts a forward wall step and then advances by monotonic elapsed time, including across a later rollback. It lives in the actor closure. Only enqueued events carry the sampled `ProviderInstant`. A new process starts a new estimate. Persisted deadlines are absolute instants. This keeps the deferred forward-step behavior from TRIAGE3 root 9: a large forward wall step with almost no monotonic elapsed time still makes the creation deadline expire into reconcile, and nothing is resent.

**Preparation lifetime** uses `MonoInstant` from `clock.now()` only, inside the in-process scope. It is not written to `lastHostTime`, `retiredAt`, or lane deadlines.

**Durable lane** (`VoiceState.providerState`, schema 2) plus the existing `operations` ledger. The journal remains the atomic store. `transact` callbacks stay pure and retryable, as `VoiceJournal` requires.

**Ephemeral actor fields**, changed only by the reducer result after a successful commit: `audioBytes`, armed timer ids, preparation generation, silence token, observed tool-call ids for this process, and the actor’s `ownerId`. `drained` is an event that subtracts `audioBytes`. Restart resets `audioBytes` and the observed-call set. A restarted eligibility receipt with no in-process observation stays unknown and is not dispatched. That is the current `durable-tool-eligibility` rule.

**Queue admission policy**, not lane state. Enqueue of `clear`, `cancel`, audio overflow, or close increments a silence token and calls `stopRenderer()` immediately. Media effects captured under an older token are dropped at effect time. This is what makes “no audio after `clear`” true for events already sitting in the mailbox. The lane’s `media: 'open' | 'closed'` is still updated only by the reducer, so a later `response.created` cannot reopen output.

**One writer.** The lane stores `ownerId` and `incarnation`. A new actor’s first event is `recover`. If `ownerId` differs, `recover` sets `ownerId`, increments `incarnation`, and, when the phase is `preparing` or `creating`, sets `reconcile` and emits `response-create-unknown`. Later events from the previous owner see the mismatch, write nothing, send nothing, and reject their command promises. `journal.transact` retries see the committed owner, so two racing recovers leave the last committed owner in place.

`src/testkit/voice.ts` lines 28–34 release the journal chain when `write()` returns a promise. A nested `transact` cannot commit during the synchronous part of `send`. The admission instant therefore cannot be made durable before `send` returns under this contract. The creation deadline is stored as writer budget plus acknowledgement budget (2000 + 2000 ms) before `withFence`. `AdmissionObserved` then tightens it to admission time plus 2000 ms. A new owner that reads the journal before that tighten still has a deadline that covers the acknowledgement window. The round-4 case (writer held to 1950 ms, tick 75 ms after admission, deadline already at 2000) no longer expires early.

## Types, boundaries, and flow

New brands in `src/voice/clock.ts`. They are `number` intersections with distinct brands. `HostInstant` is not assignable to `ProviderInstant` or `MonoInstant`.

- `createHostClock(clock: VoiceClock): HostClock` with `instant(): HostInstant`. Called once from `createVoiceSession`.
- `createProviderDeadlineClock(clock: VoiceClock): { instant(): ProviderInstant }`. Called once per Realtime actor.
- `monoInstant(clock: VoiceClock): MonoInstant` for preparation scope checks.

`VoiceState.lastHostTime`, `lastActivityAt`, `retiredAt`, and `reconnectExpiresAt` stay JSON numbers. The functions that write them take `HostInstant`: `retirePlayback`, `applyVoicePlayedAck`, and the session clock. A `ProviderInstant` cannot be passed. That is the type error at today’s `retirePlayback(s, utcNow(), …)` on line 258. Persisted lane deadline fields are `ProviderInstant` and are branded only in `decodeRealtimeLane`.

`VoiceStrategy` in `src/voice/contracts.ts`:

```ts
connect(host: HostClock): Promise<VoiceProviderConnection>
```

`clear` gains the truncation plan the session already computed:

```ts
clear(interruptionId: string, truncateGenerationIds?: readonly string[]): Promise<void>
```

`src/voice/session.ts` line 104 snapshots generations with `retiredAt === null && status !== 'drained' && offset < issued && providerItem !== null`. That snapshot is passed into `clear`. `src/voice/playback.ts` exports `needsProviderTruncate` with that same predicate. The session filter and the adapter both call it. The adapter’s retire list remains every generation with `retiredAt === null`, including drained ones. The truncate list is the snapshot union any truncate operations already `effect: 'unknown'`. A drained generation is retired once and is not waited on. `finishInterrupt` of a different id is a no-op. A newer `clear` replaces `interruptionId`, unions the retire ids, and replaces the truncate set as above. It does not throw `Interruption already in progress.`

Lane schema 2:

- `phase`: the five phases above
- `current`, `waiting`: `{ ref, origin, preparedEpoch?: number }`. `preparedEpoch` replaces the boolean `prepared`. Same-epoch interrupt-during-prepare keeps it so host preparation runs once. `replaceRealtimeEpoch` copies `{ ref, origin }` only.
- `responseId`, `deadline: ProviderInstant | null`, `createAdmitted: boolean`
- `media: 'open' | 'closed'`
- `interruption: null | { id, barrier: 'playback' | 'provider', retireGenerations, truncateGenerations, from }`
- `reconcile: null | { ref, reason }`
- `ownerId`, `incarnation`
- existing `asr`, `userSpeaking`, `inputPending`, `inputDeadline`, `deletions`
- no `interrupting` boolean

`barrier: 'playback'` is `clear` / `finishInterrupt`. The phase stays `interrupting` through `response.done` until the matching finish sees `truncationsComplete`. `barrier: 'provider'` is `connection.cancel()` and audio overflow. `response.done` returns that lane to `idle` without `finishInterrupt`. `cancel` has no in-repo caller today; the method stays because it is on `VoiceProviderConnection`.

`truncationsComplete` is: no truncate operation for this epoch has `effect: 'unknown'`, and every id in `truncateGenerations` has a completed truncate receipt. A captured id with no receipt yet is incomplete. `conversation.item.truncated` wakes a waiting finish only when that whole predicate is true. Cancel receipts and truncate receipts stay different operation ids. `response.output_item.done` only stores eligibility. `response.done` is the only dispatch point.

Main transitions:

| From | Event | To |
| --- | --- | --- |
| `idle` | guards clear and a response is waiting | `preparing`, arm a 2000 ms provider deadline, effect `startPrepare` |
| `preparing` | prepare succeeded, silence token unchanged | `creating`, deadline = now+4000, effect admit `response.create` |
| `preparing` | prepare failed or expired | `idle`, unused grants for that ref revoked, gap `response-prepare-failed` |
| `preparing` | `clear` | `interrupting` playback barrier; current returns to `waiting` with `preparedEpoch` set |
| `creating` | admission observed | stay `creating`, `createAdmitted`, deadline = admission+2000 |
| `creating` | matching `response.created`, silence token current | `active`, `media: 'open'`, deadline cleared |
| `creating` or `active` | `clear` or `cancel` | `interrupting`, `media: 'closed'`; cancel when a response id exists |
| `creating` | same-actor transport not admitted | `reconcile.reason = 'create-not-admitted'`, effect `none`, no resend |
| `creating` or `preparing` | deadline after admission, provider error, or `recover` | `reconcile` set, operation `outcome-unknown`, gap `response-create-unknown`, no resend |
| `active` | `response.done` | terminal receipt; stay `active` with media closed while a tool dispatch is outstanding, otherwise `idle` and promote |
| `interrupting` | matching `response.created` | stay `interrupting`, record id, effect `response.cancel`, media stays closed |
| `interrupting` | matching finish and truncations complete | `idle`, `retirePlayback(hostInstant, retireGenerations)` once, then promote |
| `interrupting` | sideband `output_audio_buffer.clear` admitted | `idle` without a truncate wait |
| any in-flight phase | `recover` by a new owner | same phase plus `reconcile` when preparing or creating |

`reconcileResponse` is the only exit from `reconcile`. `not-created` returns `idle` with effect `none`. `active` and `settled` record the proof. Nothing in the reducer sends `response.create` again for that ref.

Grant and context writes use the same admission split. The scope’s generation increments when preparation starts and when it expires or completes. `insertGrantContext` carries the generation it observed. The reducer rejects a mismatch, a revoked grant, or a lane whose current ref is not that response. The synchronous section of `send` checks the generation and the mono deadline again and skips `transport.send` when either has failed. If `send` was not entered, the context operation is `rejected` / effect `none` and the gap `provider-operation-unknown` is not emitted. If `send` returned and the completion then fails or times out, the operation stays `outcome-unknown` and that gap is emitted. A deadline before admission and a timeout after admission are different results.

Tool dispatch: `response.done` keeps `result.status === 'active'` until `bridge.invoke` has committed, because `activeResponseId` in `src/voice/records.ts` requires that status. Media is already closed. `onTool` runs off the mailbox, so its `deliverFunctionOutput` can enqueue. When the dispatch effect settles, a follow-up event stores the provider terminal status and returns the phase to `idle`. Ineligible and unobserved calls still take the existing `noExecution` path: one `call:` and one `delivery:` operation, then `conversation.item.create` of `function_call_output`. A failed send leaves the delivery unknown and still commits the response terminal.

`src/voice/bridge.ts` line 48 currently rejects a second grant when any grant operation has the same turn, including a revoked grant from the previous epoch. The check becomes: one non-revoked grant per turn per epoch. Revoked grants and other epochs stay in the ledger and do not count. Authority, budgets, and historical receipts stay. `grant-turn-binding` is unchanged: `responseRef` must still equal `responseKey(epoch, turn)`.

Provider events are parsed in `protocol.ts` into a discriminated union before they enter the reducer. `session.update` stays the GA Realtime 2.1 server-VAD configuration already built there: `create_response: false`, `interrupt_response: false`, input transcription default `gpt-4o-mini-transcribe`. `commitInput` stays unavailable and throws. `input_audio_buffer_commit_empty` still does not demote a response. Unknown event types are ignored after the byte bound. Client commands `response.create`, `response.cancel`, `conversation.item.truncate`, `conversation.item.delete`, and `output_audio_buffer.clear` stay the effects they are today. No new endpoint, model, or version.

Gap strings kept exactly: `response-create-unknown`, `response-prepare-failed`, `provider-operation-unknown`, `tool-delivery-unknown`, `tool-not-executed`, `tool-eligibility-unknown`, `provider-error`, `realtime-audio-overflow`, `provider-event-overflow-replace-epoch`, `input-admission-unknown-replace-epoch`, `input-commit-unconfirmed-replace-epoch`, `input-delete-unconfirmed-replace-epoch`.

## Files and symbols

New:

- `src/voice/clock.ts` — `HostInstant`, `ProviderInstant`, `MonoInstant`, `HostClock`, `createHostClock`, `createProviderDeadlineClock`, `monoInstant`
- `src/voice/openai-realtime/lane.ts` — `RealtimeLane`, `freshRealtimeLane`, `decodeRealtimeLane`, `replaceRealtimeEpochState`
- `src/voice/openai-realtime/events.ts` — `RealtimeEvent`, `RealtimeEffect`
- `src/voice/openai-realtime/machine.ts` — `reduceRealtime`, `MachineState`
- `src/voice/openai-realtime/actor.ts` — mailbox, effect interpreter, timer table
- `tests/voice/realtime-model.test.mjs` — exhaustive check of `reduceRealtime`
- `tests/voice/realtime-interleave.test.mjs` — seeded mailbox permutations
- `tests/voice/realtime-traceability.test.mjs` — root id to test title registry

Change:

- `src/voice/contracts.ts` — `connect(host)`, optional `truncateGenerationIds` on `clear`, export the clock types. `VoiceState` timestamp fields stay `number`.
- `src/voice/session.ts` — build one `HostClock` at the existing boot sample and pass it to `strategy.connect`. Pass `admission.playback` ids to `clear`. Call `needsProviderTruncate` for that snapshot. Command replay at lines 107–108 stays cache-only.
- `src/voice/playback.ts` — `needsProviderTruncate`. `retirePlayback` and `applyVoicePlayedAck` take `HostInstant`.
- `src/voice/bridge.ts` — per-epoch non-revoked grant uniqueness at line 48.
- `src/voice/records.ts` — no new lane phase. `VoiceResponseState` keeps `preparation-failed`.
- `src/voice/openai-realtime/protocol.ts` — typed server-event parser. Session configuration body unchanged.
- `src/voice/openai-realtime/session.ts` — `createRealtimeConnection` becomes the actor facade. `replaceRealtimeEpoch` calls `replaceRealtimeEpochState`. Delete the local `ordered` chain, `fenced`, `interruptRequests`, `enteredAt`, `truncateWaiters`, `audioBytes` closure writes, and the second boot anchor.
- `src/voice/openai-realtime/index.ts` — export `reduceRealtime` and `decodeRealtimeLane` so the model test and the packed package run the same function.
- `src/voice/index.ts` — export the clock constructors and `needsProviderTruncate`.
- `tests/voice/fixtures/realtime.mjs` — pass `createHostClock(clock)`.
- Existing voice tests that read `providerState.phase === 'unknown'` or `providerState.interrupting`. Those fields go away. The restart and expiry tests assert `reconcile.reason === 'response-create-unknown'` and a phase of `preparing`, `creating`, or `interrupting`. Confirmed sites: `tests/voice/review-regressions.test.mjs`, `review3-regressions.test.mjs`, `maintainability-regressions.test.mjs`, `triage-regressions.test.mjs`.
- `scripts/support/worklet.mjs` — unwrap `SyntaxKind.ParenthesizedExpression` before the `require` identifier check. Pinned TypeScript 7.0.2 defines that kind at `ParenthesizedExpression = 218` and the node has `expression`.
- `tests/worklet-package.test.mjs` — reject `(require)("pkg")` and `((require))("pkg")`.
- `tests/live/voice.mjs` — `cascade.connection.clear('live-barge-in')` at line 66, and pass `host: createHostClock(clock)` into the Realtime constructor. The live `send` wrapper may keep awaiting socket completion. Admission is the synchronous prefix before that await, which already calls `base.send` before yielding.
- `README.md` and `docs/qualification/live-voice.md` — one writer mailbox, the two clocks, schema 2, `connect(host)`, and the truncation snapshot argument. The README sentence that every deadline is an ambiguous provider effect is updated so a deadline before admission is effect `none`.

Unchanged behavior, no source edit expected: `src/voice/deepgram/*` (`clear: () => aura.clear()` remains assignable because the new parameter is optional), `src/voice/browser/*`, `src/agui/voice.ts`. `package.json` scripts stay as they are.

## Implementation order

1. **Clocks and session injection.** Add `clock.ts`, thread `HostClock` through `VoiceStrategy.connect` and `createVoiceSession`. Facade accepts `host` and ignores it until unit 4. Update `makeRealtimeFixture` and the direct `createRealtimeConnection` call sites, including `tests/live/voice.mjs`.
2. **Shared truncate predicate.** Add `needsProviderTruncate`. Point the session snapshot at it and pass those ids to `clear`. Cascade source stays. Existing interrupt tests should pass before the actor exists.
3. **Grant uniqueness.** Change the bridge predicate. Add the epoch-replacement re-grant regression.
4. **Pure machine.** Land `lane.ts`, `events.ts`, and `machine.ts` with the model test. No I/O. Schema 2 decode rejects schema 1 with the existing error `Provider reconciliation required.`
5. **Typed parser.** `realtimeEvent` returns the union the reducer consumes. `realtimeSessionUpdate` output is unchanged.
6. **Actor.** Move the connection body into `actor.ts`. `session.ts` keeps the public exports. Update phase assertions. Existing review, triage, and maintainability tests run against the actor.
7. **Interleave fuzz and traceability registry.**
8. **Worklet parentheses, live `clear` argument, README and qualification paragraphs.**

Each unit is one commit of implementation when the caller asks for code. This proposal does not change the tree.

## Compatibility and migration

Schema 1 lanes throw `Provider reconciliation required.` The host retires the old conversation, restores waiting-input context, and calls `replaceRealtimeEpoch`, which writes a schema 2 lane. Waiting input is copied without `preparedEpoch`. Unused grants for the old epoch are revoked. Follow-up operations are rekeyed to the new epoch. The old current response, if any, is marked `outcome-unknown`. There is no automatic migration and no feature flag.

`createRealtimeConnection` requires `host`. In-repo JavaScript `connect: async () => provider` still matches `connect(host)` because the extra argument can be ignored. Deepgram, the browser worklet, and AG-UI projections keep their current behavior. The public connection methods stay: `attach`, `capture`, `commitInput`, `cancel`, `clear`, `finishInterrupt`, `truncate`, `close`, `receive`, `deliverFunctionOutput`, `reconcileFunctionOutput`, `insertGrantContext`, `completeAtQuietBoundary`, `reconcileResponse`, `tick`, `drained`.

## Failure and recovery

- **Journal retry.** The reducer reads only its arguments. Effects are taken from the committed return value once.
- **Lease loss.** `withFence` throws `VoiceLeaseLostError`. The actor enqueues nothing further and rejects the command. It does not send.
- **Preparation failure or expiry.** Operation `rejected`, effect `none`, unused grants for that response revoked, gap `response-prepare-failed`, phase `idle`. A late callback completion is an event with a stale preparation generation and does not send.
- **Create not admitted in this process.** `reconcile.reason = 'create-not-admitted'`, effect `none`, no `response.create`.
- **Create admitted, or this process cannot prove it was not admitted.** Including `recover`, a lost completion, and a deadline after admission. Operation `outcome-unknown`, gap `response-create-unknown`, no resend. `reconcileResponse` is the exit.
- **Context or function-output write.** Not admitted: effect `none`, no `provider-operation-unknown`. Admitted then failed: `outcome-unknown` and that gap. Response terminal state is still committed if the provider already sent `response.done`.
- **Interrupt timeout.** The finish promise rejects with `Error('Voice write deadline.')`, the same string `withVoiceDeadline` uses in `src/voice/recovery.ts`. The playback barrier and the captured retire list stay. A later `clear` with a new operation id supersedes that barrier. Session replay of the old control id still does not re-enter effects.
- **Deletion or input-commit deadline.** Existing replace-epoch gaps, then close.
- **Queue overflow.** Existing overflow gap, `stopRenderer`, close, and a rejected `receive` promise.
- **Close.** `closed` is ephemeral. Timers are cancelled from the armed-timer set. A later event is ignored.
- **Sideband.** After `output_audio_buffer.clear` is admitted, the playback barrier releases without truncate. Relay waits for the snapshot’s truncate receipts.

## Acceptance checks

Model-check `reduceRealtime` by BFS over a finite alphabet: commit, prepare ok/fail/expire, admit, created, done, audio, clear, finish, truncated, drained, tick, recover, replace-epoch, context admission, tool output-item versus response terminal. Cap the explored state count and fail if the cap is hit. Invariants on every edge:

- phase is one of the five
- at most one `current` response
- an audio or caption effect is emitted only for `phase === 'active'`, `media === 'open'`, a matching response id, and the event’s silence token
- each interruption id retires its generation list in at most one effect
- a context or grant effect is absent once the preparation generation has expired
- a terminal state with phase `idle` and `reconcile === null` has an empty armed-timer set
- a truncate receipt does not complete a cancel operation id
- `replace-epoch` output has no `preparedEpoch`
- `recover` during `preparing` or `creating` sets `reconcile` and does not emit `response.create`

Seeded interleave test, seeds 1 through 200, mulberry32, manual `VoiceScheduler`, scripted transport that delays admission and completion independently. After each seed settles: at most one active response, no `onAudio` after `clear`, each interrupted generation’s `retiredAt` transitions from null once, no context frame after scope expiry, and the manual scheduler’s pending set is empty. Also one scripted trace for the forward wall step: creation still ends in `reconcile` with `response-create-unknown` and a single `response.create`.

Named round-4 regressions:

- A timed-out finish leaves the barrier up; `clear` of a new id supersedes it; the old finish is a no-op; the new finish retires once and promotes.
- A drained generation plus a playing generation: truncate is sent only for the playing item; finish retires both; the next input creates one response.
- `clear` while `response.created`, audio, and a caption are already queued: `stopRenderer` has run, and `onAudio` / `onCaption` are not called afterward; `response.cancel` is sent.
- Writer held to 1950 ms, admission, completion still pending, new owner ticks 75 ms later: no gap. The acknowledgement gap appears only after the full 2000 ms from admission.
- Interrupt during prepare, then `replaceRealtimeEpoch`: the new epoch runs `prepareResponse` once, the old unused grant is revoked, and a new-epoch grant for that turn succeeds.
- Context `withFence` held past both timers, then released: zero frames, context effect `none`, no `provider-operation-unknown`.
- Session and adapter share one `HostClock`. A wall step during connect, then a correction, leaves `lastHostTime` and `retiredAt` on the host anchor, and automatic resume is not rejected for an inflated timestamp.
- Two captured undrained items: the first `conversation.item.truncated` does not reject finish; finish waits until the second receipt or the 2000 ms deadline.
- `(require)("pkg")` fails `assertStandaloneWorklet`.

Historical Realtime roots map onto these existing titles. They stay, with assertions updated where they read `phase === 'unknown'` or the `interrupting` boolean.

| Root | Named regression |
| --- | --- |
| TRIAGE 6 relay interrupt wait | `public interruption waits for real truncation evidence without blocking receive or the next turn` |
| TRIAGE 6 timeout | `missing truncate acknowledgement times out with the interruption barrier retained` |
| TRIAGE 7 deletion clock | `deletion deadline survives a different process monotonic clock` |
| TRIAGE 11 call id | `function-output acknowledgements reject malformed call identifiers without journal changes` |
| TRIAGE 15 manual commit | `server VAD does not advertise manual commit and unrelated commit errors preserve response state` |
| TRIAGE 16 terminal vs no-execution | `observed response terminal survives a failed no-execution output` |
| TRIAGE 17 preparation bound | `stalled response preparation expires and its late resolution never sends a response` |
| TRIAGE 18 transcription | `shipped session configuration enables user input transcription` |
| TRIAGE 4 added/created | `Realtime item.added acknowledges function output and duplicate ACKs start one continuation` |
| TRIAGE 13 and 22, TRIAGE2 8, TRIAGE3 6 continuation evidence | `qualification requires audio, captions and completion from the same tool-result response` and `qualification rejects unrelated tool-result media and requires adapter accepted continuation media` |
| TRIAGE2 1 retirement | `late truncation recovery retires interrupted playback and restores capture`; `interrupt settles independently of next response prepare failure`; `interrupt settles independently of next response send failure` |
| TRIAGE2 1 timer | `truncation arriving during finishInterrupt releases the wait and cancels its timer` |
| TRIAGE2 2 grant/context expiry | `expired preparation cannot write grant while another response is active`; `expired preparation cannot write context while another response is active`; `preparation expiry fences a write already waiting at the journal boundary`; `preparation expiry fences a write already waiting at the provider boundary` |
| TRIAGE2 3 rollback | `deletion grace expires across a backward wall step after forward step 0`; `deletion grace expires across a backward wall step after forward step 10000` |
| TRIAGE2 4 windows | `preparation leaves a full creation acknowledgement window` |
| TRIAGE3 1 restart and admission | `restart during preparation exposes a bounded unknown response`; `creation acknowledgement window begins at fenced transport admission`; `failed post-preparation journal commit surfaces bounded reconciliation`; `expired creation writer entry cannot send after reconciliation starts another response` |
| TRIAGE3 2 interrupt identity | `interrupt during preparation preserves the accepted turn until completion`; `old interrupt completion cannot retire the next playback before its truncate`; `interrupt preserves prepared grants without repeating host preparation`; `interrupt at queued writer entry defers creation until that interrupt completes` |
| TRIAGE3 3 sync admission | `scoped transport admits context immediately while its promise reports delayed completion` |
| TRIAGE3 4 pre-admission classification | the provider-boundary case above, asserted as effect `none` and zero frames |
| TRIAGE3 5 clocks | `preparation lifetime uses elapsed time across a forward wall step`; `provider deadline estimate does not contaminate host timestamps after wall correction` |
| TRIAGE3 9 forward step, preserved | new interleave trace `forward wall step reconciles creation and does not resend` |
| `admission-fault-barrier` | `admission faults reject provider input behind deletion barrier; rejected ASR never becomes public` |
| `ambiguous-tool-output` | `ambiguous function-output send never produces a second no-execution result` |
| `asr-reordering`, `waiting-asr` | `ASR arriving before commit is retained only when its input is accepted` |
| `call-disposition` | `timed-out delayed callback loses the atomic call claim and cannot dispatch later` |
| `completion-origin` | `completion narration leaves accepted input and grant preparation unchanged` |
| `delete-promotion`, `overflow-delete` | `waiting inputs and early ASR survive reconstruction; overflow waits on durable deletion` |
| `durable-tool-eligibility`, `tool-expiry` | `tool eligibility survives restart as unknown without dispatch or lost provider call`; `expired tool arguments never execute even if response.done beats tick` |
| `fenced-write-entry` | `a lease acquired after intent commit prevents the former owner entering provider effect` |
| `function-output-continuation`, `tool-followup` | `function-output acknowledgement enables exactly one continuation after an ambiguous write` |
| `grant-response-ref` | `a provider-assigned response ID binds the prior grant, and tool continuation grants no fresh input` |
| `grant-turn-binding` | `grant turn and durable response reference must identify the same input` |
| `input-priority` | `user input takes priority over a tool follow-up parked during speech` |
| `interrupt-barrier` | `response promotion waits for interruption truncation evidence` |
| `interrupt-cutoff`, `latest-cutoff` | `public interruption truncates from committed ACK and supports successive issued ranges`; `interrupt cutoff includes an ACK committed while clear is pending` |
| `interrupt-retirement` | `unknown interrupt intent keeps scheduled audio fenced until reconciliation` |
| `truncate-current-only` | the new drained-generation regression |
| `lane-constructor`, `realtime-epoch-replacement` | `explicit Realtime epoch replacement preserves pending tasks and waiting input, revokes unused grants` |
| `provider-event-bound` | `stalled provider write cannot retain unbounded incoming events` |
| `realtime-admission` | covered by the input-priority and waiting-input tests; accepted turns update `lastActivityAt` through `HostInstant` |
| `recovered-audio-fence`, `response-recovery`, `response-ack-deadline`, `response-receipts` | `lost response-create notification reconciles from the observed matching response and restores audio`; `unacknowledged response creation expires into reconcilable unknown without replaying its write`; `late response ID and audio overflow share a bounded cancellation transition`; `cancel before response creation settles its original lane and promotes the waiting input` |
| `single-interrupt` | session command remains the only public interrupt owner; the removed connection-level helper stays absent |
| `typed-ledger` | grant and response reads stay `grantOf`, `activeResponseId`, and the key constructors in `records.ts` |
| `effect-observation-order` | `synchronous observation callback cannot interrupt after an observed effect` |
| `call-id-binding` | `grant consumption is durable: duplicate new call IDs inspect, changed payload and no-grant reject` |
| round-4 worklet | new case on `standalone worklet gate rejects every module dependency form` |
| round-4 live `clear()` | `tests/live/voice.mjs` passes an interruption id; cascade behavior unchanged |

`tests/voice/realtime-traceability.test.mjs` lists these ids and fails if the title string is missing from the voice, live-harness, or worklet test sources.

## Verification commands

Run these in order from the repository root, after sourcing the preconfigured local `op-ci/notrace.env`. Do not print that file. Do not use `npm test` or `npm run verify`: `package.json`’s `test` script puts the glob before any concurrency flag, and a parallel run already races `dist` between `tests/adapters/claude-host/sessions.test.mjs` and `tests/package.test.mjs`.

```sh
npm run lint
npm run check
node --test tests/voice/realtime-model.test.mjs tests/voice/realtime-interleave.test.mjs tests/voice/realtime-traceability.test.mjs
npm exec --call 'node --import ./tests/support/native-sdk-tripwire.mjs --test --test-concurrency=1 "tests/**/*.test.mjs"'
npm run build
npm run verify:package
npm run test:codex-guarded
npm run verify:agui
npm run verify:compiler
```

Live qualification is separate, builds first, and is skipped unless both provider credentials are already in the environment. One turn per strategy, 60 seconds each, Realtime max 256 tokens, one forced tool plus one continuation. Do not print keys or provider payloads.

```sh
npm run build
npm run test:live:voice
SWITCHBOARD_LIVE_VOICE=1 npm run test:live:voice
```

This seat did not run those commands.

## Tradeoff, rejected alternative, what would change this

The mailbox makes every interleaving a state transition the model checker can see. The cost is that `response.create`, context writes, and tool output each become admission and completion events, and the pre-admission creation deadline is 4000 ms until `AdmissionObserved` commits. A crashed process can sit in reconcile for up to one extra writer budget. That window is what stops a new owner from declaring the create unknown 75 ms after a real admission.

The credible alternative is to patch the current chain in place: supersede a stale interruption id, share the truncate predicate, drop audio when `interruptRequests` is set, persist the admission time after `send`, strip `prepared` on epoch replacement, classify a pre-admission timeout as effect `none`, share the session boot anchor, pass `hostNow()` to `retirePlayback`, wake finish only from `truncationsComplete`, and unwrap parenthesized `require`. Each of those matches a round-4 remedy, and each previous round shipped that kind of patch. The next bug came from state the chain does not own: `fenced`, `interruptRequests`, `enteredAt`, `audioBytes`, `prepared`, `truncateWaiters`, and the second boot anchor. Another local patch leaves that structure standing.

A separate TLA+ spec checked by TLC is not the CI gate. `package.json` has no TLC or Java model-checker dependency. Whether a TLC binary is installed was not probed. The reducer that ships is the model.

What would change the deadline recommendation: this checkout’s journal contract releases the fence before awaiting `write()`’s promise, and the only implementation is the test journal. If the host journal contract were changed so a synchronous nested commit is allowed inside the held fence before `transport.send` returns, the admission instant should be committed there and the conservative 4000 ms deadline should be removed. What would change the clock recommendation: a persisted trusted offset shared by the session and the provider, which TRIAGE3 root 9 deferred. Until that offset exists, forward wall steps still expire into reconcile and are not rebased inside the adapter.
