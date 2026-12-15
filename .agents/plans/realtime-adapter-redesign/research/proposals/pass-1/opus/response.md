I've written one complete proposal, based on the checkout at `f86ed3f` and all the evidence files. I didn't read `decision.md` or other seats' proposals, edited nothing and ran no reviewer commands. "Unverified" marks claims I couldn't confirm locally.

---

# Proposal: realtime-adapter-redesign

**Application context (confirmed by Matt):** `has_active_users=false`, `backward_compatibility_required=false`, feature-flag policy not applicable. There are no compatibility shims, no flag and no migration of stored lanes: a schema bump rejects old `providerState`, and the host reconciles it the same way it does today.

## 1. Central idea

Today the adapter's state is spread across durable `Lane` fields and roughly ten closure variables: `fenced`, `interruptRequests`, `audioBytes`, `admissionBlocked`, `observedCalls`, `truncateWaiters`, retained counters, `closed`. These are changed from three places: inside `ordered()`, before `ordered()` (in `clear`, `receive` overflow and `drained`), and from API methods that never enter `ordered()` (`deliverFunctionOutput`, `insertGrantContext`). External callbacks (`prepareResponse`, `admitInput`, `onTool`, transport completion) are awaited inside the queue, which blocks it. Each of the four review rounds fixed one of these interleavings and exposed the next.

The replacement has three layers:

1. **A pure reducer.** `realtimeStep(state, event, stamp) → { state', journalEvents, commands }`. It has no I/O, no clocks and no promises. Time arrives inside the event stamp.
2. **One mailbox.** Every input becomes a typed event in a single FIFO queue: provider frames, every host API call, results of preparation, admission, tools and transport admission/completion, timer firings and ticks. Callbacks are *started* by commands, and their results come back as events. Nothing waits on a callback while holding the queue.
3. **A thin interpreter.** For each event it:
   - runs the reducer inside `journal.transact` (the callback is pure, so retries are safe);
   - adopts the committed result as an in-memory mirror;
   - executes the returned commands.

The only state that changes outside the reducer belongs to the mailbox itself: its length and byte count, and `controlPending`, the number of queued `clear`/`close` events. Media delivery and writer-entry checks read `controlPending` but never write anything. This closes the round-4 race where a `response.created` queued ahead of `clear` reopened media, without reordering the FIFO.

Clock domains get distinct branded types, so passing a provider-deadline estimate where a host timestamp is expected fails `tsc`.

## 2. Verified current change points (line numbers at `f86ed3f`)

The brief's line numbers are slightly off. The actual positions in `src/voice/openai-realtime/session.ts`:

| Item | Line |
|---|---|
| `Lane` | :15 |
| `freshLane` | :20 |
| provider-UTC `utcNow` | :38 |
| independent `bootWall`/`hostNow` | :45–46 |
| closure state | :47–51 |
| `ordered` | :57 |
| `update` | :66 |
| `send` | :76 |
| `intent` | :86 |
| `promote` | :131 |
| `cancel` | :213 |
| `clear` | :218 (mutates `interruptRequests`/`fenced` before the queue) |
| `truncate` | :235 |
| `finishInterrupt` | :241 (waits outside the queue at :252) |
| `close` | :265 |
| `receive` | :268 (overflow mutation at :270) |
| `committed` (awaits `admitInput` inside the queue) | :280 |
| `response.created` (writes `fenced`) | :316/:326 |
| `response.done` (awaits `onTool` inside the queue) | :357 |
| `truncated` (wakes on `!hasUnknownTruncation`) | :389 |
| `deliverFunctionOutput` (outside the queue) | :393 |
| `insertGrantContext` (outside the queue) | :412 |
| `reconcileResponse` | :431 |
| `tick` | :440 |
| `drained` (mutation outside the queue) | :454 |
| `replaceRealtimeEpoch` (copies `waiting.prepared`) | :460–480 |

Other files:
- **`src/voice/contracts.ts`:** `VoiceClock` :10, `VoicePreparationScope` :12, `VoiceTransport` :13, `VoiceProviderConnection` :19 (`clear` :25, `finishInterrupt` :27), `VoiceJournal` :92, `VoiceStrategy.connect()` with no arguments :113.
- **`src/voice/session.ts`:** its own boot anchor :19–24; the interrupt playback snapshot :104 (excludes drained generations); clear, truncate and finish :114–120.
- **`src/voice/bridge.ts`:** scope check :43; delegation limit :48, which counts revoked grants from older epochs.
- **`src/voice/playback.ts`:** `retirePlayback(state, now: number)` :24.
- **`scripts/support/worklet.mjs`:** the require predicate at :17–19 does not unwrap a `ParenthesizedExpression`.
- **`tests/live/voice.mjs`:** :66 calls `cascade.connection.clear()` without an ID.

Tests read `providerState.phase` and `providerState.interrupting` directly in seven regression files (17 assertions). These must move to the new readers.

AG-UI CUSTOM event names the adapter emits today, and which must stay identical: `voice.operation`, `voice.input`, `voice.input.rejected`, `voice.transcript.revised`, `voice.playback`, `voice.provider.replaced`.

## 3. Data and state ownership

| State | Owner | Where | Changed by |
|---|---|---|---|
| Durable lane (`providerState`, schema 2) | Realtime runtime, single writer under the fence | `VoiceState.providerState` | `realtimeStep` inside `transact` only |
| Response, cancel, truncate, delete, delivery, context, eligibility and followup receipts | Realtime runtime | `VoiceState.operations` (existing keys) | `realtimeStep` only |
| Grants | Bridge (`grant:`), revoked by the runtime | `operations` | bridge transaction (checks the durable preparation token); runtime step (revokes) |
| Generations, retirement, `lastHostTime`, `lastActivityAt` | Shared; written as `HostTime` only | `VoiceState` | `VoiceSession`; Realtime step only through `retirePlayback(s, HostTime)` |
| Volatile machine state: `audioBytes`, `mediaOpen`, preparation token and monotonic expiry, armed-timer set, pending reply ids, `observedCalls` | Realtime runtime | Process memory, as part of `MachineState.volatile` | `realtimeStep` only |
| Mailbox: queue, bytes, `controlPending`, `poisoned` | Interpreter | Process memory | `post()` and dequeue only |
| Live timers and their cancel handles; the in-flight outbox frame | Interpreter | Process memory | Commands only; firings become events |
| Boot-anchored host clock | `createVoiceSession` | Constructed once | Passed into `strategy.connect(context)` |

## 4. Types, interfaces and module boundaries

### New `src/voice/clock.ts`

```ts
declare const clockBrand: unique symbol;
export type HostTime     = number & { readonly [clockBrand]: 'host' };         // boot-anchored, shared VoiceState stamps
export type ProviderUtc  = number & { readonly [clockBrand]: 'provider-utc' }; // persisted provider deadlines (nondecreasing estimate)
export type MonoTime     = number & { readonly [clockBrand]: 'mono' };         // in-process lifetimes only
export interface VoiceHostClock { now(): HostTime; mono(): MonoTime; readonly schedule: VoiceScheduler; }
export function createVoiceHostClock(clock: VoiceClock): VoiceHostClock;       // moved from session.ts:19-24
export function createProviderDeadlineClock(clock: VoiceClock): { now(): ProviderUtc }; // moved from realtime :37-44
export const providerDeadline: (at: ProviderUtc, ms: number) => ProviderUtc;
export const monoDeadline: (at: MonoTime, ms: number) => MonoTime;
```

`retirePlayback`, `applyVoicePlayedAck` and `mergePlayedAck` take `now: HostTime`. Persisted `VoiceState` fields stay `number`, since JSON has no brand. Lane fields are typed through the checked reader in `lane.ts`.

### `contracts.ts` changes

- `VoiceStrategy.connect(context: VoiceConnectContext)`, where `VoiceConnectContext = { hostClock: VoiceHostClock; epoch: number; fence: number }`. The session owns the anchor; the provider receives it and never copies one.
- `VoicePreparationScope` gains `readonly token: string`. `assertActive()` stays; it reads the mirror and the monotonic expiry without writing anything.
- `clear(interruptionId: string): Promise<VoiceInterruptPlan>`, where `VoiceInterruptPlan = { readonly truncate: readonly { generation: string; providerItem: string; contentIndex: number }[] }`.
- `finishInterrupt(interruptionId)` doc: completion happens as soon as evidence is complete, or immediately once the host requested it. A superseded ID resolves as a no-op.
- `VoiceTransport` stays the same: synchronous admission, and a returned promise reports completion only.

### `playback.ts`

New `interruptTruncationTargets(state)` and `interruptRetirementSet(state)`. These are the single source for the "unretired, playing, `offset < issued`, has `providerItem`" rule now duplicated at `session.ts:104`. Both the session and the reducer use them.

### New `src/voice/openai-realtime/lane.ts`

The durable lane, schema 2:

```ts
type Certainty = 'known' | 'unknown';
type Slot = { ref: string; origin: Origin; preparedEpoch: number | null };
type Phase =
  | { phase: 'idle' }
  | { phase: 'preparing';   slot: Slot; token: string; deadline: ProviderUtc }
  | { phase: 'creating';    slot: Slot; opId: string; admission: 'pending' | 'admitted'; deadline: ProviderUtc; certainty: Certainty; cancelOnCreate: boolean }
  | { phase: 'active';      slot: Slot; responseId: string; cancel: null | { deadline: ProviderUtc; certainty: Certainty }; terminal: null | TerminalHold }
  | { phase: 'interrupting'; interrupt: Interrupt; inner: Exclude<Phase, { phase: 'interrupting' }> };
interface Interrupt { id: string; superseded: string[]; plan: TruncateTarget[]; retire: string[]; finishRequested: boolean }
interface DurableLane { schema: 2; epoch: number; owner: string; lane: Phase; waiting: Slot | null;
  input: { userSpeaking: boolean; pending: boolean; deadline: ProviderUtc | null; admitting: string[]; asr: Record<string,string> };
  deletions: Record<string, ProviderUtc>; }
```

Exactly five phases. `unknown` is now `certainty: 'unknown'` on `creating` or on the cancel record, rather than a sixth phase. `interrupting` wraps the in-flight response stage (`inner`), so a preparation or creation interrupted mid-flight keeps its identity.

The module also provides:
- `freshLane(epoch, waiting)`: one constructor; `waiting.preparedEpoch` is cleared on replacement.
- `readLane(state, epoch)`: a checked reader that replaces the `as unknown as Lane` cast.
- A rewritten `replaceRealtimeEpoch`.

### New `src/voice/openai-realtime/machine.ts`

- **`RealtimeEvent`**, a discriminated union of:
  - provider events: one typed union from `protocol.ts`;
  - host calls: `api.clear`, `api.finish`, `api.cancel`, `api.truncate`, `api.capture`, `api.deliverOutput`, `api.grantContext`, `api.quietCompletion`, `api.reconcileResponse`, `api.reconcileOutput`, `api.drained`, `api.attach`, `api.close`;
  - callback results: `prep.settled`, `admit.decided`, `tool.settled`;
  - transport results: `tx.admitted`, `tx.rejected`, `tx.completed`, `tx.failed` (each carries `admitted: boolean`);
  - timers and time: `timer.fired{id}`, `tick`;
  - internal: `restart.recovered`, `media.overflow`.
- Each event carries `stamp = { host: HostTime; provider: ProviderUtc; mono: MonoTime }`, sampled by the interpreter at dequeue, so the reducer stays pure.
- **`RealtimeCommand`**:
  - writes and lifecycle: `send{opId, frame, guard}`, `closeTransport`;
  - timers: `arm{id, ms}`, `disarm{id}`;
  - callbacks: `prepare{token, inputId, responseRef}`, `admitInput{item}`, `invokeTool{call}`;
  - media and reporting: `audio{…}`, `caption{…}`, `stopRenderer`, `gap{reason}`;
  - replies: `reply{requestId, ok | error}`.
- `realtimeStep(input: { state: MachineState; event: RealtimeEvent }): StepResult`.
- `REALTIME_TRANSITIONS`: a statechart table of (phase, event kind) → allowed target phases, exported for the model check and documentation.
- `realtimeInvariants(state): string[]`.

### New `src/voice/openai-realtime/runtime.ts`

- **Mailbox:** bounded by count and bytes (today's 256-event and `maxAudioBytes + 256000` limits). `post(event)` returns a reply promise. Control events increment `controlPending`. Overflow poisons the mailbox and uses one reserved slot for `api.close`.
- **Interpreter loop:**
  1. Dequeue and stamp the event.
  2. If the event kind is volatile-only (`audio.delta`, `transcript.delta`, `api.drained`, `api.capture`), step against the mirror synchronously.
  3. Otherwise call `transact(fence, s => realtimeStep(...))`, then set mirror = committed state and volatile = the committed run's volatile state.
  4. Run internal follow-up events produced by the step before the next mailbox item (run to completion).
  5. Execute commands in order. For `send`, await `withFence` admission (bounded at 2000 ms), never completion. The writer runs `guard()` synchronously and then calls `transport.send`, recording whether `transport.send` was actually reached. Completion is wired to a posted `tx.completed`/`tx.failed`.
  6. `audio` and `caption` commands are dropped if `controlPending > 0` or the mirror no longer allows media.
- **Timers:** use `hostClock.schedule`, never a raw `setTimeout` fallback, and are disarmed on close.

### `protocol.ts`

- `parseRealtimeServerEvent(raw): RealtimeServerEvent` covers the handled types with validated ids, indices and base64. Everything else becomes `{ type: 'other' }`. It replaces the weakly typed `realtimeEvent` record access.
- Client builders: `responseCreate`, `responseCancel`, `itemTruncate`, `itemDelete`, `functionCallOutput`, `inputAudioAppend`, `outputAudioClear`.
- `realtimeSessionUpdate` is unchanged.

### `session.ts` (Realtime)

Becomes a facade of about 80 lines. `createRealtimeConnection(options & { hostClock })` maps each public method onto `mailbox.post`. Public method names stay. `drained` now returns `Promise<void>` and rejects on overdrain.

## 5. Key transition semantics

How each round's root cause is handled:

- **Promote.** Only from `idle` with no queued control, no deletions, quiet input and the mailbox not poisoned.
  - `idle → preparing` arms `prep:<token>` (2000 ms monotonic) and emits `prepare`. The durable response operation records `{phase:'preparing', token}`.
  - `prep.settled ok` → `creating{admission:'pending', deadline = now + 2000 (max writer wait) + 2000 (acknowledgement)}`, persisted before writer entry. Then `send(response.create)` with a guard that requires `controlPending === 0` and that the mirror shows this `opId`.
  - `tx.admitted{at}` tightens the deadline to `at + 2000`. A new owner after a crash therefore sees a conservative deadline, never an early one (round-4 sol#2).
  - `tx.rejected` (guard) → back to `waiting` with `preparedEpoch = epoch`.
  - `tx.failed{admitted:false}` → effect none, no "unknown" gap (round-4 sol#4).
  - `tx.failed{admitted:true}` → certainty unknown plus the gap.
- **Preparation expiry or failure.** A `timer.fired prep:<token>` or `prep.settled fail` revokes unused grants for that response reference, rejects the response operation, emits `response-prepare-failed` and returns to `idle`. A late settlement with a stale token is ignored.
- **Scope.**
  - `assertActive()` requires the mirror's token to equal this scope's token and `mono < expiry`.
  - The bridge grant transaction also checks that the durable response operation shows `phase === 'preparing' && token === scope.token`. That is airtight under journal serialization, even during the microtask gap before the mirror updates.
  - `api.grantContext` checks the same condition in its step, and again in the send guard at writer entry.
- **Clear (`api.clear`).**
  - The synchronous part only calls `stopRenderer()` and posts; `controlPending++` happens in the mailbox.
  - The step captures `plan = interruptTruncationTargets(s)` and `retire = interruptRetirementSet(s)`.
  - If already `interrupting` under another ID, the step **supersedes**: it takes the union of plan and retire sets, pushes the old ID onto `superseded` and adopts the new ID (round-4 opus#0).
  - It wraps the current phase as `inner`. If there is an `active` or admitted `creating` response, it marks cancel and sends `response.cancel`. Otherwise it sets `cancelOnCreate`.
  - In sideband mode it sends `output_audio_buffer.clear` with an empty plan.
  - It replies with the plan, which the session uses for truncation, so the two plan lists can never drift apart (round-4 sol#0, agy#0).
- **Finish (`api.finish{id}`).**
  - If the ID is superseded or unknown, reply with a no-op.
  - Otherwise set `finishRequested = true`, record the reply ID in volatile state and arm `finish:<requestId>` (2000 ms).
  - After *every* step, `interruptComplete(s)` is checked: every plan entry has a complete truncate receipt (one predicate, round-4 agy#1). When it is true and `finishRequested` is set:
    1. `retirePlayback(s, stamp.host, retire)` runs exactly once, and the interrupt is removed;
    2. the lane becomes `inner` (a prepared slot goes back to `waiting` with `preparedEpoch`);
    3. pending finish replies resolve;
    4. timers are disarmed;
    5. promotion runs.
  - If the timer fires first, the reply rejects but `finishRequested` stays set, so a late `conversation.item.truncated` completes the interrupt without the host calling again. This removes the wedge.
- **`response.created`.**
  - Matching `creating` → `active`. Media opens only if the lane is not interrupting, has no `cancelOnCreate`, and the mailbox has `controlPending === 0` at execution time.
  - Under interrupt or `cancelOnCreate` → cancel.
  - A mismatch is rejected and cancelled.
  - A matching `creating{certainty:'unknown'}` recovers the response (existing `recovered-audio-fence` behavior).
- **`response.done`.**
  - If eligible tool calls exist, enter `active.terminal = {status, pendingTools}`, emit `invokeTool` and arm a 2000 ms timer. The response stays durably `active`, so `bridge.invoke`'s `activeResponseId` check still passes.
  - When `tool.settled` arrives for every tool, or the timer fires, commit the terminal (no-execution for the rest), go `idle` and promote.
  - `noExecution` send failures keep the delivery receipt unknown and never block the terminal (TRIAGE root 16).
- **`committed`.** Appended to `input.admitting`. Only the head of the list has an outstanding `admitInput` (2000 ms timer), and decisions apply in commit order. Rejection uses the existing deletion barrier. ASR handling is unchanged.
- **`restart.recovered`** (`api.attach` with `owner !== nonce`): `preparing` becomes `creating{certainty:'unknown'}` (no write is possible, but grants or context may exist), and admitted or pending `creating` becomes unknown. Both emit `response-create-unknown`, revoke unused grants of the stale token, and are resolved by the existing `reconcileResponse`. `interrupting` is kept, including `finishRequested`. Nothing resumes automatically.
- **Epoch replacement.** `waiting.preparedEpoch` is reset to `null`, so the new epoch prepares again (round-4 sol#3, agy#2). `bridge.ts:48` counts only grants that were used (`operation !== null`) or not revoked, so a fresh grant for the same turn in the new epoch is admitted. A reused `requestRef` is still rejected by the `grant:${requestRef}` payload check. Hosts must issue a fresh `requestRef` per preparation; this goes in the README.
- **Clocks.** Every lane deadline is `ProviderUtc`. `lastHostTime`, `lastActivityAt` and `retiredAt` are written only from `stamp.host`, which is the session's own anchor via `context.hostClock` (round-4 sol#5, agy#3). The TRIAGE3 #9 forward-step limitation stays deferred and documented: forward wall-clock jumps can still expire provider deadlines early (they convert to unknown and reconcile; nothing is resent).

### Invariants checked after every step (by tests and the model check)

- **I1:** At most one response operation per epoch with status `active`, and at most one in-flight `response.create` not yet created or terminal.
- **I2:** No `audio` or `caption` command executes after `clear()` is called. An interrupted response never reopens media.
- **I3:** Each generation in `retire` is retired exactly once, and only by its interrupt or by session paths. A superseded or stale finish retires nothing.
- **I4:** No `grant:` is committed and no context frame is admitted after the scope's token is cleared or its monotonic expiry passes. Expiry leaves no unused, unrevoked grant for that response reference.
- **I5:** The armed-timer set equals the set the state requires. After close it is empty.
- **I6:** No operation id with an unknown effect is ever sent again.
- **I7:** No `response.create` is sent while interrupting, while `controlPending > 0` or while deletions are pending.
- **I8:** Shared host stamps are never greater than `hostClock.now()`.

## 6. Implementation units (in dependency order)

| # | Unit | Depends on | Files |
|---|---|---|---|
| U0 | Traceability ledger and red round-4 regressions (written against the baseline and recorded failing) | — | new `tests/voice/round4-regressions.test.mjs`, new `tests/voice/fixtures/realtime-traceability.json`, new `tests/voice/realtime-traceability.test.mjs` |
| U1 | Clock brands and host-clock ownership | — | new `src/voice/clock.ts`; `contracts.ts` (connect context); `session.ts:19-24,71`; `playback.ts`; `deepgram/cascade.ts` (accepts context); `tests/voice/types.test.ts` negative `@ts-expect-error` fixtures |
| U2 | Typed protocol parser and client builders | — | `openai-realtime/protocol.ts` |
| U3 | Lane schema 2, checked reader, `replaceRealtimeEpoch`, bridge changes (grant limit and durable token), `records.ts` (`token` in `VoiceResponseState`) | U1 | new `openai-realtime/lane.ts`; `bridge.ts:43-48`; `records.ts` |
| U4 | Pure reducer and transition table | U1–U3 | new `openai-realtime/machine.ts`; `playback.ts` (`interruptTruncationTargets`, `interruptRetirementSet`) |
| U5 | Mailbox and interpreter | U4 | new `openai-realtime/runtime.ts` |
| U6 | Facade and contract changes: `clear` returns a plan; session truncates from the plan; cascade `clear` validates the ID and returns an empty plan | U5 | `openai-realtime/session.ts` (rewrite); `openai-realtime/index.ts`; `contracts.ts`; `voice/session.ts:104-120`; `deepgram/cascade.ts:32` |
| U7 | Exhaustive model check, statechart doc and its sync check | U4 | new `tests/voice/realtime-model.test.mjs`; new `docs/architecture/realtime-lane.md` (Mermaid generated from `REALTIME_TRANSITIONS`, compared by the test) |
| U8 | Seeded interleaving fuzz | U6 | new `tests/voice/fixtures/realtime-sim.mjs`; new `tests/voice/realtime-interleaving.test.mjs` |
| U9 | Migrate existing tests from raw `providerState.*` to `readLane`/phase; worklet gate; live caller | U6 | the seven test files from §2; `scripts/support/worklet.mjs:17-19` (unwrap Parenthesized and comma callees) and cases in `tests/worklet-package.test.mjs`; `tests/live/voice.mjs:66` and the Realtime `hostClock` |
| U10 | Docs, live probe, full gate | all | `README.md:167-189`; `docs/qualification/live-voice.md`; `tests/live/README.md`; `tests/live/voice.mjs` |

U1, U2 and the worklet part of U9 can run in parallel. U4 and U5 should be written by one author, since they share types. Each unit should land as its own commit with a passing focused suite.

## 7. Verification design

### Model check (U7, cheap enough for CI)

A breadth-first search over the **real** `realtimeStep` (no separate model, so nothing can drift), with:

- an abstract environment: 2 inputs, interrupt IDs `i1` and `i2` (allowing supersede), 1 tool call, 1 restart, clock jumps from {0, +1000, +2001};
- nondeterministic provider replies: ack, drop, duplicate, reorder;
- nondeterministic preparation (ok, fail, expire), admission (ok, guard-reject, fail before admission, fail after admission) and timer firings;
- state hashed with `canonical()`.

It checks:
- I1–I8 on every reachable state;
- that every `REALTIME_TRANSITIONS` edge is reached, and that no transition happens outside the table;
- **no wedge:** from every reachable state, a cooperative environment (provider acknowledges, host finishes or reconciles) can reach `idle` with an empty `waiting`. Backward reachability on the explored graph catches the round-4 wedges (opus#0, sol#0, agy#0).

Target: at most about 50k states and at most 15 s (unverified until implemented; reduce the bounds if needed).

### Seeded fuzz (U8)

`realtime-sim.mjs` provides:
- the real `createVoiceTestJournal` wrapped with seeded delays on `transact` and `withFence`;
- the manual scheduler;
- a transport with separately controllable admission and completion;
- a reactive provider model;
- a seeded PRNG.

Each seed permutes host calls (commits, `clear`/`truncate`/`finishInterrupt` the way `VoiceSession` uses them, `deliverFunctionOutput`, grant and context calls, ticks, `drained`, restart and epoch replacement) against provider events and completions.

It asserts I1–I8 from outside the adapter:
- I2: callback log versus clear call times;
- I3: transitions of `retiredAt`;
- I4: frame admission versus the mono expiry of the scope;
- I5: `scheduler.pending === 0` after close.

It also asserts that every API promise settles within bounded virtual time. CI runs a fixed set of 256 seeds. Locally, `SWITCHBOARD_REALTIME_FUZZ_SEEDS=<n>` widens the run. Failures print the seed and the shortest event trace.

### Traceability test

`realtime-traceability.test.mjs` loads the ledger and asserts that each mapped title exists as a `test('…')` in `tests/voice`. The ledger lists every round-4 finding, every TRIAGE, TRIAGE2 and TRIAGE3 Realtime root, and the 30 Realtime-related roots from `docs/reviews/live-voice`.

## 8. Traceability (named regressions)

### Round 4

| Finding | Regression (new tests in `round4-regressions` unless noted) |
|---|---|
| opus#0 | `a superseding interrupt releases a timed-out prior interrupt and later turns create once` and `late truncation completes a requested finish without host retry`; plus model-check no-wedge |
| sol#0, agy#0 | `interrupt after fully drained playback waits only for planned truncations` |
| sol#1 | `response.created queued before clear never reopens audio or captions`; fuzz I2 |
| sol#2 | `recovered owner keeps the conservative creation deadline until admission is journaled` |
| sol#3, agy#2 | `epoch replacement re-prepares a deferred input and admits a fresh grant after revoked unused grant` |
| sol#4 | `context write expiring before writer entry records no effect without an unknown gap` |
| sol#5 | `provider uses the session host clock for shared timestamps across a wall step` |
| agy#1 | `an earlier truncation ack cannot complete an interrupt before every planned truncation` |
| agy#3 | `interrupt retirement stamps retiredAt with host time after wall correction`; plus `@ts-expect-error` in `types.test.ts` |
| agy#4 | `cascade clear requires an interruption identifier` (in `providers.test.mjs`); live call fixed |
| sol#6 (worklet) | `standalone worklet gate rejects parenthesized and comma-wrapped require` (in `tests/worklet-package.test.mjs`) |

### TRIAGE (round 1)

All existing titles stay:
- root 4 → documentation only, plus the item.added regression;
- 6 → `public interruption waits for real truncation evidence…` and `missing truncate acknowledgement times out…`;
- 7 → `deletion deadline survives a different process monotonic clock`;
- 11 → `function-output acknowledgements reject malformed call identifiers…`;
- 13 and 22 → `qualification rejects unrelated tool-result media…` (with `realtime-evidence.mjs`);
- 15 → `server VAD does not advertise manual commit…`;
- 16 → `observed response terminal survives a failed no-execution output`;
- 17 → `stalled response preparation expires and its late resolution never sends a response`;
- 18 → `shipped session configuration enables user input transcription`.

### TRIAGE2

- 1 → `late truncation recovery retires interrupted playback…` and `truncation arriving during finishInterrupt releases the wait and cancels its timer`;
- 2 → the review2 scope test (the `scoped transport admits context immediately…` family), plus I4;
- 3 → the rollback deletion test;
- 4 → `preparation leaves a full creation acknowledgement window`;
- 8 → the qualification predicate tests.

### TRIAGE3

The eleven review3 titles listed in §2 cover roots 1–6:
- `restart during preparation exposes a bounded unknown response`;
- `creation acknowledgement window begins at fenced transport admission`;
- `interrupt during preparation preserves the accepted turn…`;
- `old interrupt completion cannot retire the next playback…`;
- `interrupt preserves prepared grants…`;
- `expired creation writer entry cannot send after…`;
- `scoped transport admits context immediately…`;
- `failed post-preparation journal commit…`;
- `interrupt at queued writer entry defers creation…`;
- `preparation lifetime uses elapsed time…`;
- `provider deadline estimate does not contaminate host timestamps…`.

Root 9 stays deferred, recorded as such in the ledger.

### `docs/reviews/live-voice` Realtime roots (mapped to existing titles)

| Root | Existing test |
|---|---|
| admission-fault-barrier | `admission faults reject provider input behind deletion barrier…` |
| ambiguous-tool-output | `ambiguous function-output send never produces a second no-execution result` |
| asr-reordering | `ASR arriving before commit is retained only when…` |
| call-disposition | `timed-out delayed callback loses the atomic call claim…` |
| completion-origin | `completion narration leaves accepted input…` |
| delete-promotion, overflow-delete, waiting-asr | `waiting inputs and early ASR survive reconstruction; overflow waits on durable deletion` |
| durable-tool-eligibility | `tool eligibility survives restart as unknown…` |
| fenced-write-entry | `a lease acquired after intent commit prevents…` and `lease handover fences actual effect entry…` |
| function-output-continuation | `function-output acknowledgement enables exactly one continuation…` and `Realtime item.added acknowledges…` |
| grant-response-ref, tool-followup | `a provider-assigned response ID binds the prior grant…` |
| grant-turn-binding | `grant turn and durable response reference must identify the same input` |
| input-priority | `user input takes priority over a tool follow-up…` |
| interrupt-barrier | `response promotion waits for interruption truncation evidence` |
| interrupt-cutoff | `interrupt cutoff includes an ACK committed while clear is pending` |
| latest-cutoff, single-interrupt | `public interruption truncates from committed ACK…` |
| interrupt-retirement | `unknown interrupt intent keeps scheduled audio fenced…` |
| truncate-current-only | `local stopped ACK before host interrupt still truncates…` plus the round-4 drained test |
| lane-constructor, realtime-epoch-replacement | `explicit Realtime epoch replacement preserves pending tasks…` |
| provider-event-bound | `stalled provider write cannot retain unbounded incoming events` |
| realtime-admission | `Realtime committed audio admits without ASR…` |
| recovered-audio-fence | `lost response-create notification reconciles…` |
| response-ack-deadline, response-recovery | `unacknowledged response creation expires into reconcilable unknown…` |
| response-receipts | `cancel before response creation settles its original lane…` |
| tool-expiry | `expired tool arguments never execute…` |
| typed-ledger | `grant consumption is durable…` plus the checked `readLane` |

Every row also names the relevant model-check invariant.

## 9. Contract changes for Deepgram, browser and AG-UI (enumerated)

- **Deepgram cascade:**
  - `connect(context)` accepts the context and ignores the clock it doesn't need;
  - `clear(id)` now validates `identifier(id)` and resolves to `{ truncate: [] }`.
- **Browser and worklet:** no API change. Only the worklet *gate* script changes.
- **AG-UI:**
  - The six event names listed in §2 and their payloads are unchanged. A new assertion in `realtime-interleaving` compares the set of emitted names.
  - `src/agui/voice.ts` is unchanged.
- **Public type breaks** (allowed, since compatibility is not required):
  - `VoiceStrategy.connect` signature;
  - `clear` return type;
  - `VoicePreparationScope.token`;
  - `HostTime` parameters on the playback helpers;
  - `drained` returns a promise;
  - lane schema 2.

## 10. Failure and recovery

| Failure | Behavior |
|---|---|
| Journal `transact` rejects | Mailbox is poisoned, the renderer stops, gap `journal-unknown-replace-epoch`, close. Same intent as today's `admissionBlocked`. |
| Lease lost | `withFence` refuses the writer, so nothing is admitted; the send becomes `tx.failed{admitted:false}`. |
| Transport throws after admission | Certainty unknown, then the existing reconcile path. |
| Process restart | `restart.recovered` (§5). Deadlines persisted as `ProviderUtc` are still honoured by `tick`. |
| Mailbox overflow | Poisoned, close, gap `provider-event-overflow-replace-epoch` (unchanged). |
| Close | Disarm every timer, reject outstanding replies, ignore late callback results by token mismatch. |

## 11. Acceptance checks and exact commands

**Local loop:**

```sh
npm run lint && npm run check
node --test --test-concurrency=1 tests/voice/realtime-model.test.mjs tests/voice/realtime-interleaving.test.mjs tests/voice/round4-regressions.test.mjs tests/voice/realtime-traceability.test.mjs
node --test --test-concurrency=1 'tests/voice/*.test.mjs' tests/live/harness.test.mjs tests/worklet-package.test.mjs
```

**Full serialized gate** (as given in the request, run on this machine, each step checked separately):

```sh
source <preconfigured local op-ci>/notrace.env
npm run lint
npm run check
npm exec --call 'node --import ./tests/support/native-sdk-tripwire.mjs --test --test-concurrency=1 "tests/**/*.test.mjs"'
npm run build
npm run verify:package
npm run test:codex-guarded
npm run verify:agui
npm run verify:compiler
```

`verify:package` copies `tests/voice/**` and `types.test.ts`, so the new tests also run against the installed package.

**Live** (paid; needs Matt's authorization; both keys required):

```sh
npm run build
SWITCHBOARD_LIVE_VOICE=1 npm run test:live:voice
```

This runs the existing Realtime probe on the new runtime (one tool call and one continuation, at most 256 tokens each, 60 s).

I also propose one new bounded `realtime-interrupt` probe: one input turn, then clear, truncate and finish at the first audio delta. It asserts `response.cancel` and `conversation.item.truncated` are seen, no `onAudio` after clear, the finish resolves, and there are no gaps. It runs only with `--test-name-pattern=realtime-interrupt`. Because it adds a second paid Realtime turn, it needs separate owner authorization.

**Done means:**
- the model check and the 256-seed fuzz pass;
- the round-4 tests are red at `f86ed3f` and green after;
- the ledger test passes;
- the full gate passes;
- the live probe passes, or is reported as skipped with the reason.

## 12. Tradeoffs, rejected alternatives and uncertain facts

**Tradeoff.** All provider writes, including `capture` frames, are serialized behind each step's fenced admission (up to 2 s). This is the price of a single total order, and it matches the behavior today, where every `send` already awaits `withFence`. Moving callbacks out of the queue adds `admitting` and `terminal` holds to durable state, which costs some reducer complexity.

**Rejected: patch the round-4 roots in place** (supersede in `clear`, single plan, persisting the admission time). It is cheaper, but it leaves closure state mutated in three places and callbacks blocking the queue, which is exactly what produced a new race each round.

**Rejected: TLA+/TLC as the model check.** Java is installed, but there is no `tla2tools.jar` in the repo or its dependencies. Adding a download would touch CI/workflows, which is off-limits, and a separate spec drifts from the code. Checking the real reducer avoids both problems.

**Rejected: XState or a similar library.** It would add a new runtime dependency and packaging surface for little gain over a small table plus a reducer.

**Uncertain facts that would change the recommendation:**

1. **(Unverified)** Whether `VoiceJournal.withFence` admission is FIFO in hosts other than the test journal. If it isn't, the interpreter needs its own outbox sequencing in front of `withFence`.
2. **(Unverified)** The OpenAI error code for cancelling a response that has already finished (believed to be `response_cancel_not_active`). The reducer would exempt it from demoting a response to unknown. If the code differs or errors can't be told apart, cancel races need `event_id` correlation in the error handler.
3. **(Unverified)** The model check's state-space size. If it exceeds the CI budget, reduce the bounds and put the wider exploration behind an environment variable.
4. Whether Matt authorizes the extra paid interrupt probe. If not, interrupt behavior stays fixture-qualified only.
