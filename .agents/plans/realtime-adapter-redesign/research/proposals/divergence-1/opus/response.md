The proposal is grounded in the checkout and written below. I edited no files and ran no tests or live calls.

# Divergence proposal: preparation returns declarative proposals that only the reducer commits

## Verdict
This alternative works, and once strict expiry and pure retryable journal callbacks are counted, it is simpler than keeping effectful scope callbacks. The reducer/queue baseline stays as it is. Only ownership of preparation writes moves: the host's `prepareResponse` computes data, and the Realtime reducer is the only thing that turns it into durable grant and context records and provider writes.

## 1. Central idea
Today `prepareResponse(inputId, responseRef, scope)` writes while it runs (`src/voice/openai-realtime/session.ts:33`, `:146–164`). It calls `bridge.grant(input, scope)` (`src/voice/bridge.ts:39–55`) and `connection.insertGrantContext(requestRef, context, scope)` (`session.ts:412–421`). So expiry has to be checked separately at the journal reduction, at the `withFence` writer entry and at transport admission, for each kind of write. Each boundary was a review finding (see the traceability table in §8).

In the proposal, preparation is pure data. The host promise resolves to `{ grant: { requestRef, targets, context? } | null }`. That result goes into the adapter's single ordered queue as an event, just like the expiry timer. The reducer then decides by queue order alone:
- If `PreparationResolved(token)` is dequeued before `PreparationExpired(token)`, one pure transaction commits the grant and stages the context intent.
- If it is dequeued after, it is a no-op.

A late or expired preparation never writes anything, so there is nothing left to fence. The only remaining effect boundary is the creating-phase writer, which already exists for `response.create`. Context and `response.create` are admitted together in one synchronous `withFence` writer call.

## 2. Data and state ownership
| Datum | Owner (writer) | Store |
|---|---|---|
| Lane phase, preparation token, staged and admitted markers | Realtime reducer only | `VoiceState.providerState` (journal) |
| Grant record for preparation-bound grants | Realtime reducer, through the pure `applyGrantProposal` in `records.ts` | `operations["grant:<epoch>:<requestRef>"]` |
| Context intent and receipt | Realtime reducer | `operations["context:<epoch>:<requestRef>"]` (key unchanged) |
| Authorization (`authorize(agentId)`), payload bounds | Bridge policy, run outside the reducer before enqueue | Not durable |
| Task lifecycle (`invoke`, `settleTask`, `markDelivered`, `revokeUnused`) | Bridge (unchanged; separate journal transactions; not lane state) | `operations["task:*"]`, `call:*` |
| Host-side computation (choosing the agent, composing context text) | Host `prepareResponse` | Ephemeral; must not write voice state |

## 3. Types, interfaces and module boundaries

**`src/voice/contracts.ts`**
- Delete `VoicePreparationScope` (`:11–12`).
- Add:
  ```ts
  export interface VoiceGrantProposal { requestRef: string; targets: string[]; context?: string }
  export interface VoicePreparation { grant: VoiceGrantProposal | null }
  export interface VoicePreparationRequest {
    inputId: string; responseRef: string; epoch: number; signal: AbortSignal;
  }
  /** Branded result of bridge.preparation(); only the bridge can mint it. */
  export interface VoicePreparer {
    readonly brand: unique symbol;
    (request: VoicePreparationRequest): Promise<ValidatedPreparation>;
  }
  ```
  `ValidatedPreparation` is an exported opaque type. Its runtime validity is tracked by a module-private `WeakSet` in `bridge.ts`, with an internal `isValidatedPreparation()` export that is not in the public index.

**`src/voice/records.ts`** (new symbols)
- `grantKey(epoch, requestRef) => "grant:${epoch}:${requestRef}"`.
- `findGrant(state, requestRef, epoch?)`.
- `liveOrUsedGrantForTurn(state, turn)`: counts only grants that are not revoked or have `operation !== null`.
- `applyGrantProposal(state, binding: { epoch; turn; responseRef }, draft): 'committed' | 'duplicate'`. It is pure and holds every durable check now in `bridge.grant`'s reduction:
  - the turn is in `acceptedTurns`;
  - the response op exists, is not rejected and is in preparation for this token;
  - `providerEpoch` matches;
  - one live-or-used grant per input;
  - idempotent payload.
- `VoiceResponseState` gets `preparation?: { epoch: number; attempt: number; grantKey: string | null; context: 'none' | 'staged' | 'admitted' }`. This replaces `ResponseRef.prepared?: boolean` (`session.ts:14`).

**`src/voice/bridge.ts`**
- `grant(input, scope?)` → `grant(input)`, with no scope parameter. It accepts only responses whose op has `effect === 'complete'` (active or settled). Any response still in queued, preparing or creating is rejected with "preparation grants must be proposed". This changes behaviour: today an unscoped grant against `queued`/`creating` is allowed by `bridge.ts:44–46`. It must be listed as a behaviour change.
- New `preparation(prepare: (req) => Promise<VoicePreparation>): VoicePreparer`. It wraps the host function. On resolve it runs `boundedJson`, `identifier(requestRef)`, the 1–16 target bound, `options.authorize` on each target and the 16000-character context bound (same as `hostContextItem`). It then mints a `ValidatedPreparation`. Authority is still checked at the same logical point: before any durable write, using the same `authorize`.
- `invoke`: the two `grant:${args.requestRef}` lookups (`bridge.ts:83`, `:87`) become `grantKey(call.epoch, …)` for fresh work. The operationRef path uses `findGrant(state, requestRef)` matching `operation === operationRef` across epochs.

**`src/voice/openai-realtime/session.ts`**
- Option change: `prepareResponse?: VoicePreparer` (branded; a raw function is a type error and is rejected at runtime).
- Delete `insertGrantContext`, `PreparationExpiredError` and the scope construction (`:146–164`, `:412–421`).
- New reducer events (on top of the baseline event union):
  - `PreparationResolved{ token, resolvedAt: MonoMs, preparation: ValidatedPreparation }`
  - `PreparationFailed{ token }` (host threw, validation failed, or the result was unbranded)
  - `PreparationExpired{ token }` (scheduler callback)
  - `WriterRefused{ token }` (writer entry saw a stale admission token; proven not admitted)
  - The token is `{ epoch, ref, attempt }`, where `attempt` is a durable lane counter.
- The effect executor runs `RunPreparation(token)`: it calls the preparer with an `AbortSignal` and arms the scheduler. Both completion and timer only enqueue events. Expiry also calls `abort()`, which is advisory to the host.

**`src/voice/openai-realtime/protocol.ts`**: no change. `hostContextItem` is reused.

## 4. Flow
1. **`promote` transition, `idle → preparing`.** The response op gets `preparation = { epoch, attempt, grantKey: null, context: 'none' }`. The lane records a durable recovery deadline as a provider-UTC estimate (baseline brand) and emits `RunPreparation`.
2. **`PreparationResolved`, matching token, phase `preparing` (or interrupting with this token still pending).** This is one `journal.transact` whose callback is a pure `(state, event)` function:
   - `applyGrantProposal` writes `grant:<epoch>:<requestRef>` (status accepted, effect none, event `voice.delegation {requestRef, turn}` with the same kind and data as today);
   - if `context` is present, writes `context:<epoch>:<requestRef>` as intent, effect none, `result {staged: true}`;
   - sets `preparation.grantKey`, `context = 'staged'`;
   - moves to `creating` (or stays interrupting and defers to `waiting`; see §6).

   A retry of the callback recomputes from fresh state; duplicates are idempotent.
3. **`PreparationExpired` / `PreparationFailed`, matching token.** The response op becomes rejected with `phase: 'preparation-failed'`, the lane goes idle and the `response-prepare-failed` gap is emitted. Nothing needs revoking, because a grant can't exist before Resolved. Stale-token events are no-ops.
4. **Entering `creating`.** One transaction sets the context op (if staged) and the response op to effect `unknown`, sets an in-memory `admissionToken = token` and emits `WriteCreation(token)`.
5. **`WriteCreation` executor.** A single `withFence` writer checks `admissionToken === token`. If it matches, it synchronously admits the context frame (if staged) and then `response.create`, records `enteredAt` and returns the transport completion promise. If it doesn't match, it enqueues `WriterRefused`. The reducer then marks both ops effect `none`, which is truthful no-effect evidence, and defers or fails them. A deadline that fires after admission leaves effect `unknown` with the existing gap.
6. **`clear` while `creating` before admission.** The reducer clears `admissionToken` in the same queue step, so a delayed writer entry is refused. The response returns to `waiting` with its `preparation` intact.
7. **Re-promotion, same epoch.** If `preparation.epoch === lane.epoch` and the grant isn't revoked, the reducer skips `preparing` and goes straight to `creating`. If context is `admitted`, it isn't resent.
8. **`replaceRealtimeEpoch`.** It no longer copies a `prepared` flag. It revokes unused old-epoch grants (unchanged `revokeUnusedGrants`). The waiting response's `preparation.epoch !== newEpoch`, so it is prepared again in the new conversation. The new `grant:<newEpoch>:<requestRef>` is allowed because the revoked, unused old grant doesn't count toward the per-input limit, and the old receipt stays intact.

## 5. Exact change points
- **`src/voice/contracts.ts:11–12`**: delete the scope; add the proposal types.
- **`src/voice/records.ts`**:
  - `:6–7`: `VoiceResponseState.preparation`.
  - New `grantKey`, `findGrant`, `liveOrUsedGrantForTurn`, `applyGrantProposal`.
  - `revokeUnusedGrants` is unchanged; it iterates the `grant:` prefix.
- **`src/voice/bridge.ts`**:
  - `:39–56`: unscoped `grant`, restricted to completed responses; it delegates to `applyGrantProposal` semantics for the durable checks.
  - New `preparation()`.
  - `:83`, `:87`: epoch-scoped lookups.
- **`src/voice/openai-realtime/session.ts`**:
  - `:11`, `:14`, `:33`: delete or replace.
  - `:118–123`: `revokeResponseGrants` becomes unnecessary for preparation failure (no grants exist yet). Keep it only if the baseline still revokes on a failure in the creating phase.
  - `:131–186`: `promote` becomes reducer transitions.
  - `:412–421`: delete `insertGrantContext`.
  - `:463–479`: `replaceRealtimeEpoch` stops carrying `prepared`.
- **`src/voice/index.ts`**: `export type *` drops `VoicePreparationScope` automatically. No other change, because `createVoiceToolBridge` is already exported.
- **`README.md:179`**: rewrite the preparation paragraph (proposal contract, the branded `bridge.preparation`, the context-with-create admission, epoch re-preparation).
- **Deepgram cascade, browser worklet and AG-UI**: no change. The kinds and data of `voice.delegation` and `voice.operation` events are preserved.

## 6. Dependency-ordered implementation units
These are layered on the baseline reducer and queue units.
1. **U1 – contracts and records.** Add the proposal types, `grantKey`/`findGrant`/`applyGrantProposal`, and `VoiceResponseState.preparation`. Unit tests for `applyGrantProposal` purity: the same input gives deep-equal output, and running it twice gives a duplicate.
2. **U2 – bridge.** Add `preparation()` with brand and authorize; make `grant` unscoped and restricted; epoch-scoped `invoke` lookups. Depends on U1.
3. **U3 – adapter preparation events.** Add `PreparationResolved`/`Failed`/`Expired`/`WriterRefused` transitions and the `RunPreparation`/`WriteCreation` executors (one writer for both frames). Delete the scope, `insertGrantContext` and `PreparationExpiredError`. Depends on U1, U2 and the baseline reducer.
4. **U4 – epoch replacement.** Re-prepare when `preparation.epoch` doesn't match; adjust the delegation limit. Depends on U1 and U3.
5. **U5 – migrate hosts and tests** (see §7). Depends on U2–U4.
6. **U6 – fuzz and model extensions plus the README.** Depends on U3–U5.

## 7. Compatibility and migration
There are no active users, backward compatibility is not required, and the feature-flag policy is not applicable, so this is a clean break. The current hosts all live in this repo:
- **`tests/live/voice.mjs:97`** becomes `prepareResponse: bridge.preparation(async () => ({ grant: { requestRef: 'live-grant', targets: ['echo'] } }))`. The bridge has to be constructed before the connection (reorder lines).
- **`tests/voice/regression.test.mjs:54–57`** returns `{ grant: { requestRef: 'grant', targets: ['agent'], context: 'Use the granted…' } }`. The "context before `response.create`" assertion still holds. `:69` returns `{ grant: null }`. `:80` (`bridge.grant` on an already-accepted response) still works unchanged.
- **`tests/voice/review2-regressions.test.mjs`**:
  - `:44`, `:57`: throw → `PreparationFailed`; held promise → expiry.
  - `:66–84` ("expired preparation cannot write grant/context"): rewrite as "late resolution after expiry commits nothing". Assert no `grant:1:late` or `grant:1:early` and no `grant-early` frame.
  - `:115–135` (journal and provider boundary): this test's meaning changes. "Journal boundary" becomes: `Resolved` is dequeued before the timer but its transaction is held. The grant commits (it resolved in time), and creation then follows the normal admission rules. Add the reverse case: the timer fires while `Resolved` is queued behind an earlier event, so it commits nothing. "Provider boundary" becomes `WriterRefused`, which leaves context and create both at effect none with no `provider-operation-unknown` gap.
- **`tests/voice/review3-regressions.test.mjs`**:
  - `:14`, `:33`, `:44`, `:109`: change the signature only.
  - `:69–77` (interrupt keeps the prepared grant): `preparations === 1`; `grant:1:grant` is not revoked.
  - `:96–105` (scoped transport admits context): rewritten so context and create are admitted in one writer; a delayed completion causes no second write.
- **`tests/voice/triage-regressions.test.mjs:95`**: signature change.
- **Fixtures**: `tests/voice/fixtures/realtime.mjs` passes the option through; verify the fixtures don't wrap it.
- **Durable data**: none needs migrating. Grant keys change from `grant:<ref>` to `grant:<epoch>:<ref>`, which is safe with no persisted user journals.

## 8. Failure and recovery
- **Host promise never settles.** `PreparationExpired` fires, the turn is failed and the signal is aborted. A late resolution's token is stale and it is dropped (fuzz asserts this).
- **Host throws, or returns an unbranded or unauthorized proposal.** `PreparationFailed` leaves a rejected response with no grant. This is equivalent to today's revoke path.
- **Restart during `preparing`.** The baseline gap/reconciliation converts it to unknown. Because the proposal model guarantees no grant, context or provider write in `preparing`, the reconciling host can always prove `not-created`. That is a noted simplification, but this proposal still goes through the existing gap as required.
- **Restart during `creating`.** The context and create ops are unknown, and the existing `reconcileResponse` handles it. If only context was admitted (the transport threw between frames), context is unknown and create is none, which resolves via `provider-operation-unknown`. This is unchanged in kind.
- **Lease loss mid-commit.** `transact` throws; nothing is committed; the lane stays `preparing` until expiry or restart.
- **Interrupt between Resolved and admission.** The response is deferred with its preparation kept. Same epoch: no re-preparation. New epoch: re-prepared.

## 9. Traceability on this axis (named regressions)
| Root | Regression (new or rewritten) |
|---|---|
| TRIAGE.md #17: unbounded prepare blocks the receive queue | `preparation expiry is a queue event; receive proceeds while the host promise is pending` |
| TRIAGE2 #2: expired preparation keeps effectful grant/context access | `late preparation resolution after expiry commits no grant, stages no context` |
| TRIAGE2 #4: preparation consumes the ack window | `creation deadline starts at writer admission after a commit near the preparation deadline` |
| TRIAGE3 #1: preparation recovery / creation admission | `restart in preparing reports gap; prepared state holds zero durable effects` |
| TRIAGE3 #2: preparation crosses an unordered clear (preparation part) | `clear during preparing defers; Resolved commits; finishInterrupt creates once` |
| TRIAGE3 #3: deferred admission bypasses the scope | `context and response.create admitted in one writer; refused entry admits neither` |
| TRIAGE3 #4, round-4 sol #4: expired write misclassified as unknown | `WriterRefused records effect none for context and create without provider-operation-unknown` |
| Round-4 sol #3, agy #2: epoch replacement skips preparation | `epoch replacement re-prepares the waiting input once; new-epoch grant allowed beside the revoked receipt` |
| Bridge limit counts revoked old-epoch grants | `delegation limit ignores revoked unused grants, still counts used ones` |
| Authority preservation | `unbranded preparer rejected; unauthorized target fails preparation; tool invoke requires a grant for the same epoch and active response` |

The other round-4 roots (truncation, clock, `clear` identity, worklet) stay with the baseline and are not on this axis.

## 10. Verification additions
- **Seeded fuzz** (`tests/voice/realtime-fuzz.test.mjs`, baseline file). Add actions: host-resolve (with or without grant/context), host-throw, timer-fire, journal-hold/release around `Resolved`, writer-entry delay, `clear`, `finishInterrupt`, epoch replacement. New invariants:
  - a grant exists for token T only if `Resolved(T)` was dequeued before `Expired(T)`;
  - every admitted `grant-*` frame lies in the same writer call as, and before, the `response.create` for its `responseRef` and epoch;
  - each input is prepared at most once per epoch;
  - no timers remain after close.
- **Model check.** Add `ResolveFirst`/`ExpireFirst`/`Clear`/`Replace` actions to the baseline explicit-state model with invariant `NoCommitAfterExpire`. Use a JS BFS over the real reducer, so no Java/TLA toolchain is needed in CI.
- **Commands** (serialized, on this machine):
  - Targeted: `npm run lint && npm run check && node --import ./tests/support/native-sdk-tripwire.mjs --test --test-concurrency=1 "tests/voice/**/*.test.mjs"`
  - Live (caller-run, real credentials, one turn per strategy, 60 s and 256-token caps): `npm run build && SWITCHBOARD_LIVE_VOICE=1 npm run test:live:voice`
  - Full gate exactly as in the request: source the local `op-ci/notrace.env`; `npm run lint`; `npm run check`; `npm exec --call 'node --import ./tests/support/native-sdk-tripwire.mjs --test --test-concurrency=1 "tests/**/*.test.mjs"'`; `npm run build`; `npm run verify:package`; `npm run test:codex-guarded`; `npm run verify:agui`; `npm run verify:compiler`.

## 11. Simpler with strict expiry and pure callbacks?
Yes.
- **Expiry:** the callback model enforces it at three boundaries per write kind, plus a separate classification for expiry versus ambiguous outcomes. The proposal model has one queue-order comparison and one creation-writer token check, and that check is already needed for `response.create`.
- **Pure callbacks:** `applyGrantProposal` is naturally pure and retryable. The callback model needs `scope.assertActive()`, a non-pure clock read inside the `transact` callback (`bridge.ts:45`, `session.ts:149`), which conflicts with "callbacks are pure and may retry."
- **Removed:** `VoicePreparationScope`, `PreparationExpiredError`, the scope check in `bridge.grant`, `insertGrantContext` and `ResponseRef.prepared`.
- **Added:** three record helpers, one bridge wrapper, epoch-scoped grant keys.
- **Atomicity improves:** grant and staged context commit together.

## 12. Tradeoff and rejected alternative
- **Cost.** Hosts can no longer do several durable steps during preparation (for example two grants, or an await between grant and context). The cardinality is fixed at one grant plus optional context, which is already the effective limit (`bridge.ts:50`). Context now goes out right before creation instead of during preparation. The observable order is unchanged.
- **Commit-at-dequeue semantics.** A `Resolved` held in a slow journal transaction commits even if wall time passes the deadline. The invariant is defined in queue order, which I argue is the correct linearization because nothing else can change lane state while the queue is blocked. It is still a stated semantic change from today's journal-boundary test.
- **Rejected alternative: keep effectful callbacks but route `grant` and `insertGrantContext` through the adapter queue as events.** This still needs a scope token on each queued write, still lets a write start mid-preparation and race the timer inside the queue, still needs separate classification for refused writes, and keeps the bridge reading clock state in a transaction. It is the same convergent baseline with more surface.

## 13. Uncertain facts that would change the recommendation (unverified)
1. **Embedding the context in `response.create` itself.** If GA `response.create` with a `response.input` array can add a host context item while keeping the default conversation, context could travel inside one provider write and remove the two-frame writer. I did not verify this; I believe supplying `input` may replace the conversation context, which would change model behaviour. The recommendation stays with two frames in one writer.
2. **External hosts.** If any host outside this repo needs several durable writes, or authorization that depends on data only available mid-preparation, the fixed proposal shape is too narrow, and effectful scoped writes through the queue would be the fallback. The user's confirmed context (no active users) suggests none exists.
3. **Reused item ID after re-preparation in a new epoch.** I'm assuming the provider accepts a repeated `grant-<requestRef>` item ID in a new conversation because it is a new conversation; I have not verified this. If it is rejected, the context item ID must include the epoch.
