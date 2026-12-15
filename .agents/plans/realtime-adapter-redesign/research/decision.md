# Selection criteria (declared before proposals)

Hard constraints: pure reducer and one ordered queue; five explicit lane phases; separate host/provider clocks; restart unknown without durable resume; complete historical traceability; deterministic fuzz plus CI-cheap model check; stable consumer contracts unless justified; plan-only scope and environment privacy.

Score 1–5 each, equal weight:
1. Single ownership and mechanically enforced state/event types.
2. Correct admission, expiry, interruption and recovery linearization with least hidden state.
3. Small coherent migration and explicit public contract cost.
4. Executable verification: real shell traces, independent model oracle, exhaustive bounded checks and regression mapping.
5. Implementation clarity and operational gates without extra platform layers.

## Source and context freshness

Before selection the source remains at the requested revision/branch. Proposal helper verification and divergence verification both report unchanged=true with no changed paths or index entries. Context answers are unchanged. Corrected line numbers below change navigation only, not requirements or source facts; proposals need no regeneration.

## Hard-constraint check and comparison

All three seats produced usable complete independent proposals. Required reducer/five-phase/queue baseline naturally converged; they did not produce three wholly distinct architectures. The material differences are synchronous pump versus journal-blocking actor, the location of media gates, who supplies the interrupt plan, and how tool terminal eligibility is preserved. Each proposal needed corrections; none was accepted verbatim.

| Approach | Ownership/types | Boundary correctness | Coherent migration | Verification | Executability | Total |
|---|---:|---:|---:|---:|---:|---:|
| Sol: synchronous pump, journal effects, explicit tool permits | 5 | 4 | 3 | 5 | 4 | 21 |
| Opus: journal-authoritative actor, pending-control gate, terminal hold | 4 | 3 | 4 | 3 | 4 | 18 |
| Grok: journal actor, ingress silence token, session-supplied truncate IDs | 3 | 2 | 4 | 3 | 3 | 15 |

Scores reflect source-backed correction cost. Sol separates pending journal effects from immediate queue-owned safety state and distinguishes terminal tool eligibility, but scoped grants still need an explicit queued commit boundary. Opus's mailbox controlPending is independent protocol state and its journal/admission awaits can delay expiry. Grok's silence token and deadline estimator mutate outside the reducer; its non-revoked-per-epoch grant rule could permit a second task from an already consumed old grant. Both journal actors preserve a false active response receipt during tool callbacks. Model checks solely against the implementation reducer need an independent oracle.

Hard-constraint dispositions for selected base: use exactly five phases and a separate reconciliation record; route *all* adapter and scoped-write inputs through the queue; keep provider estimator state inside the reducer; no side gate or durable preparation resume. Required corrections are specified in 01–03 before refinement. No hard constraint was relaxed.

## Bounded divergence pass

Opus received the same source/request and a concrete alternative axis: declarative preparation results instead of effectful scope writes. Its complete independent response is in proposals/divergence-1/opus/response.md. This is a real data-ownership alternative, not another label for the same actor. Reject it because it explicitly permits a queued PreparationResolved transaction to commit grants after elapsed expiry and rewrites the earlier journal-boundary regression to accept that behavior. Combining context and create in one fence also cannot make two provider writes atomic. The request requires the stronger existing scope boundary; queue order cannot redefine it. Record unavoidable architectural convergence around a reducer and an effect shell rather than claiming three distinct designs.

## Selected design and adopted ideas

Select Sol's responsive pump as the base. Adopt Opus's explicit immutable expected-truncation plan and captured retirement set, and its bounded no-wedge exploration under cooperative evidence. Adopt the shared session clock that all seats independently identified. Keep Sol's immediate observed response terminal plus separate short-lived tool permit; do not mix in the alternatives' durable active-terminal hold. Preserve exact operation keys and authority/consumed-grant rules instead of broad per-epoch relaxation.

Caller corrections: introduce optional host transactGuarded with a non-retried synchronous commit-admission guard for scoped grants, retain pure reductions, explicitly refuse unsupported hosts, and describe queue-owned pending durable requests/results without stale-snapshot overwrite. No independent media flag/controlPending is allowed. Retain context/create as separately receipted provider effects, not an atomic batch. Use an independent bounded statechart oracle plus real-adapter scheduled traces, not a self-consistency-only model test.

Main tradeoff: a narrow journal integration extension and more explicit event/effect types versus hidden timing state. The extension is justified by delayed commit admission across strict expiry; the existing retryable callback cannot safely sample a mutable scope/clock. It does not create a new platform or durable resume engine. No unresolved product decision exists; implementation must qualify that host boundary.

## Seats and provenance

All proposals used the helper with normal trusted CLI access and subscription logins. Opus requested opus, reported claude-opus-5-5; Sol requested gpt-6.1-sol, serving identity unreported; Grok requested/reported grok-4.7. No exhausted-seat fallback occurred. Helper metadata, exact original packet hashes, raw results and repository checks are retained under proposals/. Environment identifiers/session metadata are redacted before commit; see artifact-integrity.md. CLI transport success alone was not treated as design acceptance.

First refinement completed in all three CLIs; material corrections preserve the selected pump and are documented in refinement/dispositions.md. The revised design adds current-state fenced writer context, offline durable epoch invalidation/higher-fence takeover and replacement, live tool capabilities, guarded safetyGeneration, exact receipts and corrected traceability. A global registry and ID-less sideband receipt shortcut were rejected. All three focused follow-up seats completed. Final source-backed local corrections use committed epoch advancement instead of mandatory owner closure, decide-only boundaries, exact capability objects, unchanged preparation deadlines and fresh effect IDs for proven-uninvoked creates. See refinement/dispositions.md. No unresolved planning blocker remains. Selection may be reopened if verified findings invalidate a hard constraint; ordinary corrections preserve this ownership model.


## Final readiness

Ready after three usable proposals, one bounded alternative pass, three first refinements and three focused follow-ups. No substitutions, missing seats or unresolved material findings. The final local corrections preserve the chosen architecture and their source/ordering evidence and test obligations are explicit. The bounded alternative had a real ownership difference but relaxed strict expiry, so it was rejected; reducer/effect architecture convergence is acknowledged.
