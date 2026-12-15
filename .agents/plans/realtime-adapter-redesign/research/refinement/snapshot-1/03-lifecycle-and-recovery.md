# 03 — Lifecycle, interruption and reconciliation

Goal: give preparation, creation and interruption one lifecycle with explicit evidence. Prerequisites: 01–02. Changes concentrate in `openai-realtime/session.ts`, new machine/runtime modules, `voice/session.ts`, `bridge.ts`, `records.ts` and `playback.ts`. This plan introduces no durable preparation resume.

## Phase rules

| Phase/input | Next state and evidence |
|---|---|
| idle + eligible waiting input | preparing with fresh process/epoch/attempt capability; commit intent before starting callback |
| preparing + matching successful completion | close scope, retain preparation proof only for this live process/epoch, then creating after durable create intent |
| preparing + expiry/failure | revoke unused attempt grants, reject response with effect none, return idle or retain interrupt barrier; late completion has no authority |
| creating + admission | persist actual admission observation independently of completion; start provider ACK deadline; keep one outstanding response |
| creating + matching response.created | active only if current response/epoch/fence and all media gates permit; otherwise retain interrupted response evidence and cancel by exact ID |
| active + response.done | commit observed terminal first; tool/output followups have separate receipt state; return idle only when promotion is safe |
| any + clear | interrupting with captured plan, closed media and creation permits; supersede/merge a stale barrier rather than reject a new ID |
| interrupting + exact evidence | accumulate receipts; release and retire captured set atomically only after finish requested and all required evidence exists |
| in-flight prepare/create + restart | reconciliation required immediately, preserving unknown receipt; never restart callback, recreate scope, resend create or trust old preparation proof |
| any + close/fatal fault | closed resource state with no timers or permits; historical unknown receipts remain |

The reducer's separate reconciliation record blocks promotion in every phase. Provider cancellation, conversation truncation, function-output delivery and response termination are different facts. An output-item completion never proves response completion. Existing response/input/tool-result/completion origin distinctions remain; completion narration never creates a user turn or input grant.

## Preparation and delegation

Each attempt scope binds responseRef, epoch, process instance and unique attempt ID. Completion closes it; time expiry closes it even when callback code continues. A delayed grant transaction checks durable attempt identity in its pure reduction and elapsed deadline/current capability at the non-retried atomic commit-admission guard. A guard failure discards the candidate grant transaction with no grant receipt or envelope committed. A delayed context write checks both at its journal intent and physical synchronous transport invocation. Timer delivery delay cannot extend authority. On a proven pre-invocation timeout, context receipts become rejected/effect none without a provider-operation-unknown gap; an already admitted context write may remain unknown. Revoke unused grants when preparation fails or its scope becomes unknown.

Scoped grant requests enter the queue through the capability described in 01. Preserve non-scoped explicit host grants and bridge target authorization, canonical argument binding, per-call identity, task receipt settlement and consumed-grant inspection. Narrow `bridge.ts`'s one-grant-per-turn rule: a fresh requestRef may replace an old-epoch grant only if that epoch was authoritatively retired, the grant is revoked and its operation is null. A consumed or otherwise potentially effectful grant still blocks a second delegation. Do not simply ignore every revoked grant.

After successful preparation interrupted before create admission, put the accepted input back in the waiting slot with an epoch/process-bound proof; within that process/epoch it need not repeat host preparation. On provider-epoch replacement strip that proof, revoke old unused grants and prepare once in the new conversation with a fresh requestRef. Preserve waiting identity/text and task/followup receipts. Do not carry `prepared: true` into the new epoch.

## One interrupt plan and exact retirement

Realtime clear captures one authoritative immutable `VoiceInterruptPlan`. Retirement membership includes captured unretired generations. Required truncation membership includes only captured provider items with unheard issued samples: provider item present, not fully drained, offset below issued; include partially stopped generations. Deduplicate provider item/content targets and retain all contributing generation IDs. The session uses that exact plan for its truncate sends, rereading latest durable playback offsets before intent admission. When mappings share a target, choose the conservative cutoff that cannot claim unheard samples were heard; freeze it once admitted. Expected truncate keys exist in the plan before any send intent exists.

The reducer checks one completion predicate after every relevant evidence event. It requires all expected truncate receipts, resolution of relevant cancellation/creation uncertainty, and (in sideband) output-buffer-clear evidence. It does not wake a waiter merely because currently issued unknown truncation operations happen to be empty. Already drained generations are retired without demanding a nonexistent truncate. Duplicate/unrelated acknowledgements cannot count. Relevant historical unknown truncation effects cannot be silently forgotten.

`finishInterrupt(id)` enqueues a finish request and waits outside the pump. Its 2-second elapsed timer rejects the API request but retains the durable barrier and finish-request fact. Late matching evidence can finish the captured interruption and restore capture/promotion without rerunning the cached control operation. The original outcome-unknown control receipt remains truthful historical evidence. A new clear supersedes a stale ID, unions captured retirement IDs and unresolved targets, and owns the barrier thereafter. Old finish/timer/completion events cannot release the new barrier. Retain supersession information only as bounded operation evidence; do not grow an unlimited ID list.

Retirement, derived speaking/listening observation and barrier release occur in one durable transaction using the shared host timestamp. Retire only the captured set, once, before scheduling promotion. Remove `VoiceSession.command`'s later retire-all for the returned Realtime plan. For a void-returning provider, session retirement uses its original captured generation IDs, never the new live set after async effects. A next-turn preparation/write failure cannot downgrade the completed interruption. A finish replay cannot retire subsequently created playback.

Relay requires actual truncation evidence for its targets. Sideband sends response.cancel before output_audio_buffer.clear and requires its matching provider clearing receipt; an ambiguous send is not proof. Because the wire does not expose an interruption ID on every receipt, serialize one unresolved sideband clear at a time, bind receipts to its epoch/response, and let superseding host IDs refer to that same operation; do not assume a duplicate uncorrelated receipt proves a new clear.

## Tool terminal and continuation evidence

`response.done` records the observed terminal independently of host tool callbacks and optional no-execution output. To preserve bridge eligibility after the terminal is recorded, add a checked durable short-lived tool eligibility permit in the existing eligibility operation, binding completed output-item arguments, completed response terminal, call ID, response ID, epoch, expiry and current-process observation token. `bridge.invoke` accepts fresh work only with that permit, the grant and authorization; it no longer requires the response receipt to misleadingly remain active while a callback waits. Restart loses continuous-observation authority and completes pending eligibility as unknown/no-execution without dispatch.

The tool call disposition and native admission compete under the same durable call key. Callback timeout/no-execution wins prevent a delayed callback from invoking native work; existing task/delivery intent prevents contradictory no-execution output after a potentially effectful dispatch. Preserve task settlement/outbox behavior. Function-output intent and blocked tool-result followup commit together. Only exact added/created receipt or authoritative delivery proof enables one continuation. Never use transport completion to infer delivery. Tool-result followups remain parked behind input speech/pending commit/deletion and interrupt barriers.

## Recovery and epoch replacement

Hydration is an event before any attach/media/write. If preparation or creation was in flight, immediately report `response-create-unknown` through the existing gap path and require `reconcileResponse` or authoritative epoch replacement. No timeout window is reconstructed to resume work. Preserve durable evidence that an operation was positively rejected or observed terminal; uncertainty must never be promoted to effect none merely because a local handle vanished. A known active response requires fresh attachment/fence authority before media admission. Persisted interrupt membership/receipts remain facts but scopes, pending promise resolvers and timer handles do not survive.

`replaceRealtimeEpoch` remains a standalone exported facade but submits a typed queue transition through a short-lived runtime for an offline replacement or the owning live runtime when attached; it must not create a second simultaneous writer for that epoch. Require existing authoritative `oldConversationRetired: true` and restored waiting context, preserve unknown old operation/task evidence, revoke unused old grants, carry waiting/followup facts without preparation authority, and construct schema 2 through one checked constructor. Schema 1 snapshots are rejected with an explicit reconciliation/new-epoch action, since there are no active users or compatibility requirements. Do not infer a truncation plan from an old schema.

## Observability and acceptance

Keep existing public `voice.operation`, `voice.input`, `voice.input.rejected`, `voice.transcript.revised`, `voice.playback`, `voice.provider.replaced` names/payload shapes and AG-UI encoding stable. Reuse current gap codes for preparation failure, unknown create/write, unknown tool eligibility and epoch replacement barriers; new local diagnostics may include only phase/effect kind and numeric counts, never prompts/audio/grants/provider payloads. Preserve public replay privacy.

Every R4 scenario in 04 must be observed through real `createVoiceSession` + adapter + bridge/journal integration where its trigger crosses those boundaries. Clock tests assert retirement retention and reconnect, not merely a copied formula. Recovery tests assert zero re-entered preparation, zero resent create, one gap and one eventual authoritative reconciliation. A successful cooperative evidence sequence must unblock future turns; missing evidence must remain unknown with a concrete reconciliation path rather than a silent permanent wedge.
