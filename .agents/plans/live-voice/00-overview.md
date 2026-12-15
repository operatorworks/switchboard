# Live voice chat for Switchboard

Status: Ready. Implementation has not occurred. This is a breaking library addition plus owned-consumer integration plan, grounded at `55e04a1d255ce4d5acf6302a900f57e0bb718b70` on `feat/live-voice`. Only this plan directory is in scope for the current commit/push; no source, reference input, consumer repo or PR changes.

## Application context

```json
{
  "application_context": {
    "has_active_users": false,
    "backward_compatibility_required": false,
    "feature_flags": "not-appropriate",
    "confirmation_digest": "2a0e5f8c8f74d8a4bb57132241e521c2eb91daf54cf81cbe58e0fffd3633e019",
    "confirmed_at": "2026-12-11T23:58:50Z"
  }
}
```

Digest contract: SHA-256 of UTF-8 `implementation-plan-application-context-v1` + NUL + `false` + NUL + `false` + NUL + `not-appropriate` + NUL + confirmed_at (no trailing NUL/newline), as required by the skill. Do not replace this with canonical JSON hashing.

The owner supplied these answers in the initiating request; confirmed_at records their capture in this planning run (first panel timestamp, UTC), not a new approval. No active users, no compatibility requirement, no feature flags. Update owned consumers directly. No IaC; any later IaC must deliver Terraform and Pulumi Go together.

## Outcome and selected design

One proposed `VoiceSession` coordinates both Deepgram STT → any Switchboard text agent → incremental Aura speech and OpenAI Realtime `gpt-realtime-2.1` family speech-to-speech with server-executed agent tools. Host owns admission, auth, durable journal, leases, budgets and tool authority; Switchboard owns reusable typed state machines, adapters, bounded scheduling and projection. Client renderer owns sample ACKs and immediate local stop.

Selected base: Sol's host-owned session and minimal provider/agent boundaries. The [decision record](research/decision.md) scores proposals, distinguishes convergence from alternatives, and records adopted/rejected details. All initial seats converged; the bounded transport divergence proposal explores WebRTC/sideband. Prefer controlled WS relay initially for sample-rendered evidence, then deliver Realtime WebRTC with honest weaker evidence and retain relay for strict cutoff profiles. Native WebRTC is not falsely advertised as item-aligned playback.

```text
OpenPane capture/renderer ↔ host voice owner + journal + lease
                           ├─ Deepgram STT → AgentDriver → clauses → Aura
                           └─ Realtime speech ↔ run_agent → AgentDriver
                           ↓
                 voice facts + native segment facts
                           ↓
                   ordered durable AG-UI → UI

OpenPane via Crew: Crew is durable voice owner; OpenPane forwards capture/ACKs.
WebRTC: media directly to Realtime, server control/sideband retains tool authority.
```

## Findings and measurable completion

Pi-host currently buffers the injected model stream before public text delivery (`adapters/pi-host/src/runtime.ts`, eventsFromStream/load/collectEvents/emitAssistant). V3 removes this barrier without bypassing late tool validation. Existing text observations may be cumulative snapshots and Cursor is message-granular. A common driver cannot invent missing token delivery.

`src/core/events.ts` is ephemeral and count-bounded; voice needs byte/time queues and a host durable journal. `HostAdapter` serializes native segments and preserves uncertain dispatch/effect/delivery. `createRunBaseline` is per segment and rejects shrinking snapshots; voice revisions belong on a separate active orchestration projection using authoritative message snapshots.

Success means both strategies share control/media/evidence semantics; fake partial agent output reaches TTS/rendering before completion; old-epoch playback and duplicate library dispatch for an admitted operation are prevented under qualified host contracts, while external effect uncertainty remains explicit; reconnect reconciles ACKs, operations and cursors; transcript distinguishes heard/unknown/generated; and OpenPane local plus OpenPane-through-Crew journeys pass. Production acoustic/provider claims have separate authorization/evidence gates. No local inference or live credits are authorized.

## Scope, assumptions and gates

Initial surface: English OpenPane web/local host, then Crew. Conservative heard spans plus uncertain partials are acceptable assumptions. Speech interruption is separate from task cancellation. Native model history may retain unheard generation; exact words and heard-only native context are deferred. All ten owner research questions have explicit assumptions/resolution points in [01](01-readiness-and-decisions.md). They are not additional owner confirmations.

Non-goals: telephony/SIP, native/mobile delivery, speculative gateways/platforms, remote MCP facade, universal agent tool parity, automatic summary inference, mandatory database, compatibility shims or flags. GPT-Live is a later measured strategy evaluation, not a replacement for required Realtime or Aura.

Risks: unqualified Aura partial-output buffering/alignment; acoustic echo and device switching; provider schema churn; native history divergence; unknown effects and lost final ACKs; package browser/Node separation. Implementation can proceed with deterministic contracts once planning is Ready. Live production claims require source/schema/account verification, finite host limits, actual durable store tests and separately authorized device/provider measurements. Failed qualification remains visible and blocks the relevant claim.

## Reading order and work map

- [01 readiness](01-readiness-and-decisions.md): V1 evidence, owner assumptions and production configuration gates.
- [02 session/media/recovery](02-session-media-and-recovery.md): V2 typed state, host transactions, ACK ledger, echo/interruption and automatic recovery.
- [03 agents and streaming](03-agent-streaming-and-spoken-text.md): V3 any-agent drivers, Pi-host streaming and safe incremental speech.
- [04 cascade](04-deepgram-cascade.md): V4 Flux/Nova confirmed turns and bounded Aura scheduling.
- [05 Realtime/tools/AG-UI](05-realtime-tools-and-agui.md): V5a canonical projection and V5b WS/WebRTC plus agent tool bridge.
- [06 qualification](06-qualification-and-packaging.md): V6 synthetic fixtures, installed artifacts, browser build and evidence limits.
- [07 consumer stacks](07-consumer-stacks.md): V7 OpenPane and V8 Crew/OpenPane extension named dependent work.
- [08 execution handoff](08-execution-handoff.md): dependency order, commands, integration gates, rollback and V9 later evaluation.

## External handoffs and review coverage

Canonical proposed OP-VOICE and CREW-VOICE handoffs live in [07](07-consumer-stacks.md), owned by each repository maintainer with Matt as product decision owner. Both are demonstrated consumers at the supplied source revisions. They are required downstream adoption gates; library implementation does not require a nonexistent upstream voice artifact. No external request filed or accepted. Additional consumers are prospective pending V1 inventory and each discovery gets a named stack before shared breaks land.

Opus/Claude, Sol/Codex and Grok/Cursor completed independent proposals through subscription CLIs; no native-subagent replacements. Requested models and actual/unknown identities are in per-seat metadata. All three seats completed fresh constructive refinement and one bounded focused follow-up. Final reviewed packet SHA-256: `3488a7393738c60986541eae8838b5b76832686688575f5125af7781e7bb727e` ([exact snapshot](research/refinement/focused-1/prompt.md)). Subsequent local corrections to heard metadata, grant delivery, retired ACKs, quiet-boundary wording, pacing, deadlines and packaging are listed in [dispositions](research/refinement/dispositions.md); their exact final bytes were not re-reviewed. No known blocker remains. Caller verification and final numbered-file hashes are in [verification](research/verification.json). No implementation tests or live qualification have run during planning.
