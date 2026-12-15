I recommend replacing the adapter’s promise-chain orchestration with one synchronous reducer and an effect runner. Every input enters the same ordered queue; preparation, journal work, transport writes, timers, and host callbacks return results as new events. The queue never waits for those effects.

This proposal is grounded in checkout `f86ed3f7ceeb5677bfdde909ff22b6e61fbfd04f` on `plan/realtime-adapter-redesign`, the brief/request, all three triage ledgers, round-4 reports, and the historical roots/findings and relevant original reports under `docs/reviews/live-voice`. The portable prior roots/findings are byte-identical to those historical files. Reviewer claims were treated as evidence and cross-checked against source.

No files were edited, tests run, external requests made, or other proposals/decision files read. Runtime and live-provider outcomes below are proposed acceptance criteria, not verified results. Confirmed application context: **no active users; no backward compatibility requirement; feature flags not applicable.**

**Central design and ownership**

The current source combines durable lane state with independent mutable variables: `interruptRequests`, `fenced`, `closed`, `audioBytes`, observed calls, and truncate waiters. Preparation and transport completion are awaited inside `ordered`, while several entry points bypass it. Replace that arrangement with one `RealtimeMachine`:

```ts
type Lane =
  | { phase: 'idle' }
  | { phase: 'preparing'; attempt: PreparationAttempt }
  | { phase: 'creating'; attempt: CreationAttempt }
  | { phase: 'active'; response: ActiveResponse }
  | { phase: 'interrupting'; interruption: Interruption };

type Reconciliation =
  | { kind: 'clear' }
  | { kind: 'required'; reason: ReconcileReason; responseRef?: string };

interface Transition {
  state: RealtimeMachine;
  effects: readonly RealtimeEffect[];
}

function transition(
  state: Readonly<RealtimeMachine>,
  event: Readonly<RealtimeEvent>,
): Transition;
```

Unknown outcomes are an explicit reconciliation condition, rather than another executable lane phase. A reconciliation requirement blocks promotion regardless of phase.

Ownership is divided as follows:

| Owner | State |
|---|---|
| Host journal | Durable `VoiceState`, operation receipts, accepted turns, playback evidence, authority and budgets |
| Realtime machine | Lane, admission gates, preparation attempts, interruption identity/plan, pending effects, provider deadlines, retained-event/audio accounting |
| Effect runner | Resource handles: transport, timer cancellation functions, promise resolvers; no independent admission decisions |
| Voice session | Session lifecycle, controls, capture eligibility, and the shared boot-anchored host clock |
| Tool bridge | Grant authorization and atomic native-work admission/settlement |

Keep the existing atomic operation ledger. Extend checked record readers instead of introducing a second receipt store.

**Queue, persistence, and effect flow**

Use a synchronous queue pump. Each public call validates/copies its input, enqueues an event, and receives a promise representing that request’s eventual result.

Events include provider frames, attach/capture/cancel/clear/truncate/finish/close, drained bytes, context/output delivery, reconciliation, preparation completion/failure/expiry, policy decisions, journal completion/failure, transport entry/admission/completion/failure, and timer expiry.

The key rules are:

1. The reducer is pure. Clock samples, identifiers and effect results arrive in events.
2. Effects start after reduction. Their completion handlers only enqueue events.
3. Durable intents commit before external writes.
4. Only one adapter journal transition is submitted at a time. While it is pending, the machine can still reduce local stop, expiry, close and pressure events.
5. Journal commits apply explicit changes to the current journal state, checking provider revision, epoch and fence. They never overwrite shared host state with an old snapshot.
6. Publication and transport entry are revalidated against current machine state. A previously planned audio callback or write cannot bypass a subsequently reduced clear.
7. Retryable journal callbacks contain no sends, callbacks, timers or promise resolution.

This specifically handles round 4’s queued-created/media race: clear is reduced synchronously and closes media admission before returning its promise. A delayed journal result cannot later reopen that gate. Deferred media publication checks the current interruption revision before invoking either callback.

Maintain separate bounds for provider frames, retained PCM, capture submissions, pending calls, ASR and deletions. Reserve capacity for stop, expiry and effect-result events so provider traffic cannot prevent recovery. Overflow becomes a queued terminal fault that stops rendering, blocks admission and closes the connection.

**Preparation and write admission**

A preparation attempt has an epoch, response reference, unique attempt token and monotonic expiry. Its scope is a read-only capability over that attempt; `assertActive()` never changes state.

Preparation runs outside the queue. Grant and context requests carry the attempt token. Validate it both:

- Inside the grant/context journal reduction.
- At synchronous transport entry for context writes.

The boundary guard also compares current monotonic time with expiry, so delayed timer delivery cannot extend authority. Its result becomes an event; expiry state changes still happen through the queue.

Classify effects explicitly:

```ts
type WriteProgress =
  | { kind: 'not-invoked' }
  | { kind: 'invoked'; admittedAt: ProviderUtcTimestamp }
  | { kind: 'completed'; admittedAt: ProviderUtcTimestamp };
```

A timeout before transport invocation records rejected/no-effect evidence. Once `send` has been invoked, a throw or timeout is conservatively unknown unless positive provider evidence resolves it. Completion alone never means provider acknowledgement.

Keep `VoiceTransport.send`’s existing synchronous-admission contract. At `journal.withFence` writer entry, synchronously submit an admission event, validate the permit, invoke `send`, and record admission before observing its completion promise. Reentrant provider callbacks append events and cannot interrupt an unfinished transition.

Preparation, writer-entry and acknowledgement each have separate two-second windows. The acknowledgement deadline starts at actual admission. A late write-completion event cannot overwrite a response already observed active or terminal.

A completed preparation may be retained across an interruption **within the same live process and provider epoch**. Replace `prepared?: boolean` with a typed, epoch/attempt-bound preparation proof. Never carry that proof into a replacement conversation or reconstruct it after restart.

**One interruption plan**

Introduce a shared plan returned by Realtime `clear`:

```ts
interface VoiceInterruptPlan {
  interruptionId: string;
  providerEpoch: number;
  retirementGenerationIds: readonly string[];
  truncations: readonly {
    generationIds: readonly string[];
    item: string;
    contentIndex: number;
  }[];
}
```

Change the neutral contract to:

```ts
clear(interruptionId: string): Promise<VoiceInterruptPlan | void>;
```

Deepgram can continue returning `void`. The session uses the returned plan when present and its existing fallback when absent.

The plan separates:

- **Retirement membership:** captured unretired generations.
- **Truncation membership:** captured generations with an unheard provider tail, including partially stopped playback, excluding drained/full playback.

Deduplicate targets by provider item/content index. Compute each cutoff from the latest durable playback evidence immediately before recording its truncate intent; freeze the resulting payload afterward. Where multiple generation mappings share a target, choose the conservative cutoff supported by all mappings.

The adapter’s completion predicate uses this exact persisted plan. It never infers required targets from all generations or merely from truncate intents already present. Consequently, an acknowledgement for target one cannot complete a two-target plan before target two’s intent exists.

Completion requires distinct facts:

- The current response is terminal, or authoritative evidence establishes that no response was created.
- Every required truncation has matching observed or reconciled evidence.
- Sideband mode has matching output-buffer-clear evidence.
- No relevant operation remains unresolved.

Cancellation and truncation are separate receipts. An output-item terminal is not a response terminal.

`finishInterrupt(id)` registers a request through the queue; it does not wait inside the queue. Request timeout leaves the durable barrier intact. Late evidence can complete the interruption and retire its captured generations without replaying the control command. The original unknown control receipt remains historical.

A new clear may supersede an incomplete interruption. It inherits unresolved targets and retirement membership, advances the interruption identity, and adds newly captured work. It does not resend unknown writes. Stale finish events cannot release the new barrier.

Retirement and barrier release commit atomically, using host time, before promotion. For providers implementing this completion contract, remove the session’s subsequent retire-all operation. Providers without it retain session-owned retirement of their captured set. This prevents a delayed control settlement from retiring a newer generation.

**Clocks and restart**

Add branded `HostTimestamp`, `ProviderUtcTimestamp` and `MonotonicTimestamp` types and domain-specific arithmetic helpers.

`createVoiceSession` owns one `VoiceHostClock`. Pass it through:

```ts
interface VoiceConnectionContext {
  hostClock: VoiceHostClock;
}

interface VoiceStrategy {
  // Existing fields retained.
  connect(context: VoiceConnectionContext): Promise<VoiceProviderConnection>;
}
```

Realtime receives that same clock object. Standalone construction must supply an explicitly created host clock; it cannot silently sample another anchor.

Use host time for shared activity, ownership and retirement timestamps. Keep the nondecreasing UTC estimate solely for persisted provider deadlines, with its prior UTC/monotonic samples inside reducer state. Preparation lifetime uses monotonic time.

Retain the documented conservative forward-wall-step policy: a provider deadline may become unknown early. Changing that requires a trusted clock policy beyond this adapter redesign.

On hydration:

- In-flight preparation or creation immediately becomes reconciliation-required.
- No preparation callback, create write or prepared proof resumes.
- Pending tool eligibility loses continuous-observation authority and cannot dispatch fresh native work.
- Existing response/operation evidence remains available for reconciliation.
- A known active response reopens media only after attachment and authority checks.

`replaceRealtimeEpoch` retains its authoritative retirement/context-restoration requirement. It carries waiting input identity and eligible follow-up facts, strips preparation proofs, revokes unused old-epoch grants and preserves unresolved historical receipts.

**Tool and continuation flow**

Decode provider events into a discriminated union in `protocol.ts`, validating required identifiers, statuses, indexes, bounded strings and output structures before any journal mutation. Ignore unknown event types safely. Keep current models, session configuration, transcription default and unavailable manual commit.

Persist `response.done` immediately, independently of tool callback/output success. This requires an explicit bridge change: fresh invocation must consume a durable, short-lived eligibility permit produced from matching completed output-item **and** response-terminal evidence. It can no longer depend solely on a response receipt still saying `active`.

The permit binds epoch, response, call, arguments, expiry and current observation attempt. Bridge invocation and no-execution settlement compete atomically under the same call identity. A delayed callback cannot execute after no-execution wins. Preserve target authorization, grant/turn binding, canonical payload checks, consumed-operation inspection policy and task outcome semantics.

Record function-output intent and its blocked continuation together. Only matching added/created acknowledgement or authoritative delivery reconciliation enables the continuation. Transport completion and repeated host calls cannot enable it.

Change grant uniqueness narrowly: permit a fresh grant when every conflicting prior grant belongs to a retired epoch and was revoked **without consumption**. A consumed grant continues to enforce the original delegation limit.

**Exact change points and new files**

| Existing location | Proposed change |
|---|---|
| `src/voice/openai-realtime/session.ts:14–131` | Replace `ResponseRef`, `Lane`, mutable flags, `ordered`, `update`, `send`, `intent` and promotion orchestration |
| Same file, `:205–265` | Route connection methods through machine events; implement shared interruption plan and queued completion |
| Same file, `:268–391` | Replace provider-event branching with validated typed events and transitions |
| Same file, `:393–454` | Queue output/context delivery, reconciliation, tick and drained accounting |
| Same file, `:460` | Rework `replaceRealtimeEpoch` using checked snapshot/replacement transitions |
| `src/voice/openai-realtime/protocol.ts:16` | Typed decoder; retain bounded copy and shipped configuration |
| `src/voice/contracts.ts:10–29,111` | Clock/context types, preparation identity, interruption-plan return contract |
| `src/voice/session.ts:17–23,54–72` | Create and inject one host clock |
| Same file, `:97–127` | Consume shared interruption plan; preserve receipt-only replay; remove duplicate retirement |
| `src/voice/playback.ts:24,38` | Shared plan/target and latest-cutoff helpers; typed retirement time |
| `src/voice/records.ts:7–39` | Checked response, eligibility and write-receipt types/readers and keys |
| `src/voice/bridge.ts:37–49,62–95` | Scope validation, retired unused-grant exception, eligibility-permit admission |
| `src/voice/index.ts` | Export new neutral clock/context/plan types and explicit standalone clock constructor |
| `scripts/support/worklet.mjs:19` | Unwrap parenthesized callees before direct `require` detection |
| `tests/live/voice.mjs:66` | Supply interruption ID; migrate Realtime clock/eligibility wiring |
| `README.md:175–181`, `docs/architecture/boundaries.md` | Document ownership, admission, recovery and interruption contracts |

Explicitly new files/symbols:

| New file | Principal symbols/purpose |
|---|---|
| `src/voice/clock.ts` | `createVoiceHostClock`, branded constructors and arithmetic |
| `src/voice/openai-realtime/state.ts` | `RealtimeMachine`, lane union, events, effects, `freshRealtimeState`, checked snapshot codec |
| `src/voice/openai-realtime/machine.ts` | `transition`, interruption completion and promotion decisions |
| `src/voice/openai-realtime/runtime.ts` | `createRealtimeRuntime`, synchronous pump, effect execution and resource cleanup |
| `tests/voice/realtime-machine.test.mjs` | Public-adapter lifecycle and round-4 regressions |
| `tests/voice/realtime-interleavings.test.mjs` | Seeded scheduling against the real adapter/journal/bridge |
| `tests/voice/fixtures/realtime-scheduler.mjs` | Controlled microtasks, timers, journal entry and transport completion |
| `tests/voice/fixtures/realtime-history.json` | Explicit finding/root → file/test-name coverage manifest |
| `tests/realtime-statechart.test.mjs` | Bounded statechart exploration against the actual reducer |
| `tests/voice/fixtures/realtime-statechart.json` | Finite abstraction and permitted transition vocabulary |

Update existing fixtures, type consumers and meaningful regression cases in place. Keep internal machine modules private; installed-package scenarios exercise the public adapter.

**Dependency-ordered implementation units**

1. **Establish regression oracles.** Add round-4 cases and the traceability manifest using the real journal/manual scheduler. Record current failures without assuming every historical claim remains reproducible.
2. **Introduce shared contracts and clocks.** Add brands, host-clock injection, interruption plan and typed receipt readers. Migrate all constructors and type consumers.
3. **Build the pure machine.** Implement the five phases, pending durable transitions, tokens, gates, receipts and pure effect descriptions. Establish bounded statechart checks.
4. **Build the runtime and replace adapter orchestration.** Route every input through it; implement nonblocking effects, fenced synchronous admission, timers and close cleanup.
5. **Integrate interruption and tools.** Adopt the common plan in the session; add automatic late-evidence completion, atomic retirement, eligibility permits and mutually exclusive call dispositions.
6. **Implement hydration/replacement and consumer migration.** Reject unsupported snapshots, remove durable preparation resume, migrate fixtures/live harness/docs, and fix parenthesized `require`.
7. **Run bounded fuzz, installed scenarios, serialized gate and authorized live qualification.** Repair failures before considering the redesign complete.

**Regression traceability**

Use the following exact round-4 test names in `realtime-machine.test.mjs`, except the two indicated consumer tests. Report indexes are zero-based.

| Finding | Named regression |
|---|---|
| Opus `#0` | `interrupt-new-id-recovers-incomplete-barrier` |
| Sol `#0`, Agy `#0` | `interrupt-drained-generation-needs-no-truncate` |
| Sol `#1` | `clear-fences-queued-created-audio-and-caption` |
| Sol `#2` | `create-admission-is-independent-of-write-completion` |
| Sol `#3`, Agy `#2` | `replacement-reprepares-and-regrants-unused-turn` |
| Sol `#4` | `expired-uninvoked-context-is-proven-no-effect` |
| Sol `#5` | `provider-uses-session-host-clock-anchor` |
| Sol `#6` | `standalone-rejects-parenthesized-require` in `tests/worklet-package.test.mjs` |
| Agy `#1` | `interrupt-partial-ack-cannot-complete-declared-plan` |
| Agy `#3` | `retirement-clock-preserves-late-ack-expiry` |
| Agy `#4` | `live-cascade-clear-supplies-interruption-id` in the offline live-harness tests |

Map triage roots explicitly, including consumer findings outside the adapter:

| Evidence | Named regression families |
|---|---|
| TRIAGE 1–5 | `public-custom-payload`, `live-credential-preflight`, `live-http-bounds`, `function-output-both-ack-events`, `standalone-dependency-syntax` |
| TRIAGE 6–11 | `interrupt-public-ack-wait`, `delete-deadline-restart`, `worklet-single-terminal`, `nova-empty-final-range`, `turn-utf8-budget`, `function-output-invalid-call-id` |
| TRIAGE 12–17 | `capture-overflow-epoch`, `continuation-same-response-media`, `public-custom-payload`, `server-vad-no-manual-commit`, `terminal-survives-output-failure`, `preparation-expiry-late-completion` |
| TRIAGE 18–22 | `input-transcription-config`, `blocked-playback-extension`, `closed-requires-manual-resume`, `pcm-boundary-ownership`, `tool-ack-arrival-timestamp` |
| TRIAGE2 1–4 | `interrupt-late-retirement-and-next-turn-isolation`, `preparation-scope-both-boundaries`, `delete-deadline-wall-rollback`, `preparation-separate-create-window` |
| TRIAGE2 5–8 | `capture-overflow-suppressed-quanta`, `standalone-dependency-syntax`, `live-local-failure-reasons`, `continuation-adapter-accepted-media` |
| TRIAGE3 1–4 | `restart-inflight-requires-reconciliation`, `interrupt-identity-and-preparation-deferral`, `transport-admission-before-completion`, `expired-uninvoked-context-is-proven-no-effect` |
| TRIAGE3 5–9 | `clock-domain-separation`, `continuation-positive-payload`, `standalone-lexical-context`, `live-http-cleanup-preserves-status`, `provider-forward-step-requires-reconciliation` |

For `docs/reviews/live-voice`, retain each original source finding ID in the manifest. The following named families cover the Realtime and shared-boundary roots; they reuse and extend existing regression scenarios:

| Family | Historical roots |
|---|---|
| `history-response-lifecycle` | `response-recovery`, `response-ack-deadline`, `response-receipts`, `recovered-audio-fence` |
| `history-input-admission` | `realtime-admission`, `waiting-asr`, `asr-reordering`, `overflow-delete`, `delete-promotion`, `admission-fault-barrier`, `input-priority` |
| `history-response-origins` | `completion-origin`, `tool-followup`, `function-output-continuation` |
| `history-interruption` | `single-interrupt`, `interrupt-barrier`, `interrupt-cutoff`, `latest-cutoff`, `truncate-current-only`, `interrupt-retirement` |
| `history-delegation` | `grant-response-ref`, `grant-turn-binding`, `call-id-binding`, `inspection-eligibility`, `call-disposition`, `ambiguous-tool-output` |
| `history-tool-evidence` | `durable-tool-eligibility`, `tool-expiry`, `native-outcomes`, `settlement-notification` |
| `history-replacement` | `realtime-epoch-replacement`, `lane-constructor`, `blocked-epoch`, `loss-epoch`, `loss-close-failure`, `provider-cleanup`, `failed-reconcile` |
| `history-ownership` | `fenced-write-entry`, `semantic-receipts`, `operation-namespaces`, `control-version`, `store-failure-owner` |
| `history-recovery-policy` | `attach-deadline`, `reconnect-grace`, `closed-tick`, `recovery-policy`, `policy-defaults` |
| `history-media-admission` | `capture-source`, `capture-entry-stamp`, `capture-receipt-gate`, `capture-bounds`, `required-budgets`, `provider-event-bound` |
| `history-playback-evidence` | `ack-idempotency`, `ack-predicates`, `ack-rejection`, `late-drain-certainty`, `issued-progress`, `listening-state`, `attachment-conflict` |
| `history-storage-contract` | `typed-ledger`, `replay-privacy`, `generation-registers-rejected` |

The rejected generation-register recommendation remains a contract-preservation regression: keep uniqueness tombstones, bounded late-ACK detail and compact heard evidence.

Add a manifest check that rejects missing finding IDs, nonexistent test titles and unexplained exclusions. Existing passing labels are not substitutes for executing the mapped scenarios.

**Failure, recovery, and compatibility**

A journal failure blocks new effects and media publication, stops rendering and requests reconciliation. Lost commit notifications trigger a read-back comparison before recording uncertainty. Lease loss prevents later writer entry; already admitted external effects remain potentially effectful.

Preparation failure revokes unused attempt grants and sends no create. Unadmitted expiry is no-effect; admitted ambiguity remains unknown. Missing delete/input-commit evidence requires epoch replacement. Late completion events are matched by epoch, attempt and effect ID, so they cannot alter newer work.

Close cancels every owned timer, rejects pending request promises, invalidates permits and closes transport through effects. Late promise resolutions are safely ignored. An unknown outcome retains durable evidence, not a live timer.

Use a new internal provider snapshot schema. With no compatibility requirement, reject old schema snapshots with a clear reconciliation/new-session error; do not infer a valid preparation or interruption plan from them. Preserve historical operation receipts.

Deepgram implementation, browser worklet messaging and AG-UI payloads remain stable. Neutral changes are limited to connection clock context, clear’s optional returned plan and typed host-clock boundaries. Deepgram’s current zero-argument factory can ignore the supplied context and its clear may still return `void`.

**Acceptance and verification**

Run seeded interleavings against the actual adapter, bridge and journal, controlling preparation, policy completion, journal commit/notification, fenced writer entry, transport completion, provider receipts, ACK merges and clocks. Start with 128 fixed seeds × 200 actions; print the seed and minimized event trace on failure.

Check after every action:

- At most one admitted unresolved response creation/current response.
- No audio or caption callback after clear until a valid new response is admitted.
- Captured interrupted generations retire once; later generations remain untouched.
- No grant commit or context admission after scope expiry.
- No unknown write is automatically resent.
- Continuations require positive delivery evidence.
- All timers and request handles disappear after settlement/close.

The statechart test performs bounded breadth-first exploration over two response identities, two generations, two interruption identities and before/at/after deadline classes. Compare projected real-reducer transitions with the declared chart and check the same safety properties. Report exploration bounds; this is bounded model checking, not a proof of unbounded liveness. A sub-five-second runtime is a target, currently unverified.

Run commands sequentially on this machine. Source the supplied environment without tracing:

```sh
set +x
source "$OP_LOCAL_ROOT/op-ci/notrace.env"

node --test --test-concurrency=1 \
  'tests/voice/*.test.mjs' \
  tests/realtime-statechart.test.mjs \
  tests/live/harness.test.mjs \
  tests/worklet-package.test.mjs

npm run lint
npm run check
npm exec --call 'node --import ./tests/support/native-sdk-tripwire.mjs --test --test-concurrency=1 "tests/**/*.test.mjs"'
npm run build
npm run verify:package
npm run test:codex-guarded
npm run verify:agui
npm run verify:compiler
git diff --check
```

The explicit runner places concurrency before the glob and preserves npm’s environment. The installed-package gate is mandatory; it already copies `tests/voice` and executes its public-package scenarios. No workflow or publishing changes are needed. Native/Codex Docker qualification is unnecessary unless implementation expands into those sources.

For the caller’s separately authorized live qualification, after build:

```sh
npm run test:live:voice
SWITCHBOARD_LIVE_VOICE=1 npm run test:live:voice
```

Retain the current bounds: one workload per strategy, 60-second deadline each, one Realtime tool plus continuation, 256 tokens per response, both required provider credentials checked before work, no retries or model fallback. Require the continuation’s own positive accepted PCM, caption text, completed terminal and matching output acknowledgement. Add an in-workload interruption receipt check without another response. Live entitlement, sideband receipt behavior, acoustic silence and device performance remain unverified.

**Tradeoff and rejected alternative**

This approach adds explicit event/effect types and intermediate durable states. In return, interruption, expiry and response creation share one ordering model that deterministic tests can explore.

A credible alternative is to retain the promise chain and add cancellation tokens around every awaited operation. That is smaller initially, but still requires separate gates while the chain waits and leaves the same preparation/clear/admission boundaries distributed across callbacks. I reject it for this redesign.

The uncertain integration fact most likely to change the recommendation is whether production journals actually release `withFence` after synchronous invocation, before transport completion. The supplied test journal does; no production durable-store qualification was established here. A host that cannot satisfy that contract would need a different fenced-admission API before this runtime could safely ship.
