# Realtime adapter redesign

Status: Ready — no unresolved planning blockers. Implementation has not occurred.

Plan entry point: `$implementation-plan realtime-adapter-redesign`. Target revision: `f86ed3f7ceeb5677bfdde909ff22b6e61fbfd04f`; branch `plan/realtime-adapter-redesign`. Proposed implementation work is separate from this plan-only commit.

## Application context

```json
{
  "application_context": {
    "has_active_users": false,
    "backward_compatibility_required": false,
    "feature_flags": "not-applicable",
    "confirmation_digest": "325f1f78e29648961c99673fb9fec52637f0ddab2eaba762009390b0c12fcc2c",
    "confirmed_at": "2026-12-14T01:59:12Z"
  }
}
```

Matt supplied these answers for this request. They are confirmed planning assumptions: no active users, no compatibility requirement, and no feature flags.

## Selection and panel coverage

Selected base: a synchronous reducer pump with asynchronous effects. It won because clear and expiry can reduce while journal or transport work remains pending, without adding independent admission flags. The journal-led alternatives retain an out-of-queue control gate or let pending persistence delay safety inputs. The declarative-preparation alternative simplifies callback writes but changes expiry to queue-order semantics and allows a grant commit after elapsed expiry, contrary to the required regression.

Adopt one immutable interrupt plan and explicit shared host-clock injection. Add the narrow guarded journal commit boundary needed to preserve strict expiry with pure retryable reductions. [The decision record](research/decision.md) scores every seat and records convergence and the bounded alternative pass.

Proposal coverage: Opus/Claude CLI, Sol/Codex CLI and Grok CLI completed; no usage-limit replacements. A fresh Opus divergence pass also completed. Serving metadata reports claude-opus-5-5 and grok-4.7; Sol requested gpt-6.1-sol but returned no serving-model identity. All three CLI seats completed constructive refinement and the focused follow-up. Final reviewed packet SHA-256: `eb63897f727ea0b037f7a384f15c1a52edccf160eb8595d9b973aa6907cb0c5f`, identifying [snapshot-2](research/refinement/snapshot-2/manifest.json). Final local corrections after that snapshot qualify every Realtime host, use committed epoch advancement for offline replacement, make all boundary dispatches decide-only, tighten exact capability-object and target identity, preserve the original preparation deadline and define uninvoked-create retirement. Final read-through also clarified guarded-method wording, schema-1 retirement and delayed accepted-media publication without changing the architecture. They are documented in [dispositions](research/refinement/dispositions.md); no additional model review of those narrow final edits is claimed. No self-review substitutes for those seats.

## Outcome and scope

Replace the distributed preparation/creation/interruption orchestration in `src/voice/openai-realtime/session.ts` before live-voice PR 85 merges. This is a concurrency and lifecycle redesign with necessary clock, preparation-authority and interrupt-plan contract changes. A coding agent should execute 01–05; planning itself authorizes no implementation, deployment, publication or external provisioning.

Success means one pure reducer and one queue own every adapter input and state change; no clear/expiry/receipt can be starved by pending external work; host/provider clocks cannot be mixed at checked write boundaries; restart reports unknown rather than resuming in-flight preparation or creation; every requested historical finding maps to an executed regression; seeded interleaving and bounded statechart checks run cheaply in the existing test gate. Integration also requires full serialized local and small real-provider gates on implemented code.

Keep provider-neutral behavior stable except the enumerated changes in 01. Do not change workflows, publishing configuration, secret handling, AG-UI payloads or browser/worklet wire format. No feature flag, compatibility layer or durable resume engine. No branch switch, rebase, reset, push or PR in this planning task. No remote execution. All committed evidence uses portable paths and omits machine identifiers/secrets.

## Repository facts driving the design

At baseline `f86ed3f7ceeb5677bfdde909ff22b6e61fbfd04f`, the Realtime adapter has an ordered promise chain, but also separate mutable playback/interrupt flags and API methods outside that chain. `promote` awaits preparation and transport completion while receive shares the chain. `clear` fences before queued durable work; an earlier response-created handler can reopen that fence. `finishInterrupt` and the session use different truncation membership rules. Epoch replacement carries `prepared` while revoking its grants. Provider and session independently anchor host clocks. The bridge's grant uniqueness rule includes revoked old-epoch grants.

Existing source assertions and the 997-test baseline gate pass despite these round-4 gaps. A redesign needs new interleaving assertions, not just retention of existing green tests. Authoritative provider event semantics were checked separately; provider response termination, conversation truncation and output delivery are distinct evidence. See `research/brief.md` and the complete portable evidence inventory.

## Target ownership and flow

```mermaid
flowchart LR
  Inputs[Provider / host / timer / effect results] --> Queue[One ordered queue]
  Queue --> Reducer[Pure reducer]
  Reducer --> State[Phase + knowledge + permits + accounting]
  Reducer --> Effects[Typed effect descriptions]
  Effects --> Journal[Pure durable reduction + fenced admission]
  Effects --> External[Preparation / transport / tool / media]
  Journal --> Queue
  External --> Queue
```

The reducer has explicit idle, preparing, creating, active and interrupting variants. Unknown is a separate reconciliation gate. Interrupt ingress has an explicit plan-pending state until the durable current-generation snapshot commits. The queue pump stays synchronous; journal, preparation and transport promises return as events. Durable intents precede external effects. Clear immediately closes reducer-owned admission while durable transactions may still be pending. Positive effects require both committed evidence and current admission authority. The interpreter owns handles, not hidden protocol state.

Share one session-owned host clock with the provider. Keep provider deadline UTC estimates and elapsed scope lifetimes in distinct branded domains. Use one immutable interrupt plan for actual truncation targets and completion checks, and a separate captured retirement set. Guarded journal commits plus current-state fenced writer context are required for scoped grants whose transaction can be held across expiry; ordinary journal reduction stays pure. All scoped writes flow through the queue.

## Assumptions, risks and stop/go gates

Matt confirmed no active users and no backward compatibility requirement; direct pre-merge replacement is appropriate and feature flags are not applicable. Existing host contracts require synchronous transport admission and a non-retrying fenced writer that releases its lock before awaiting transport completion. Arbitrary transports violating that rule cannot be made safe by adapter cancellation tokens. Every redesigned Realtime host must implement the guarded journal commit boundary and current-state fenced writer context, even without a preparation callback.

Risks are stale journal results overwriting newer safety gates, tool eligibility after recording response terminal, partial interrupt evidence, and state-space explosion. Work files specify commit-result merging, durable call permits, exact plan predicates and bounded exploration. Tests must independently observe the real adapter and an independent abstract model; checking a reducer against itself is insufficient.

The conservative provider UTC forward-step policy is retained: a large forward wall step may report unknown early. It must not extend scope authority or affect shared host timestamps. No broader trusted-clock policy, sideband live qualification or acoustic/device timing claim is included.

Implementation stops if a required host boundary cannot meet the specified atomicity, if fuzz/model checks find a counterexample, if a mapped regression lacks a real executed assertion, or if any serialized/live gate fails. The owner resolves new product/contract conflicts; ordinary implementation choices follow these documents. Planned live checks are an implementation integration gate, not a prerequisite to evaluating this plan's architectural readiness.

## Document map

- [01 — Types and contracts](01-types-and-contracts.md): time domains, phase/event types, neutral changes and host qualification.
- [02 — Reducer and queue](02-reducer-and-queue.md): ordering, persistence, admission and resource ownership.
- [03 — Lifecycle and recovery](03-lifecycle-and-recovery.md): preparation, interruption, tools, restart and epoch replacement.
- [04 — Regression traceability](04-regression-verification.md): every round-4 and historical root, named assertions, fuzz and bounded model checks.
- [05 — Execution handoff](05-execution-handoff.md): work order, exact gates, rollout/rollback and definition of done.
- [Decision record](research/decision.md): predeclared criteria, seat comparison, selected base and adopted/rejected ideas.
- [Research brief](research/brief.md): revision, repository map, applicable instructions and evidence gaps.
- [Verification record](research/verification.md): checks actually run during planning, separate from proposed tests.

No cross-repository dependency or external request is required. All new implementation files are explicitly marked proposed and have existing repository parents.
