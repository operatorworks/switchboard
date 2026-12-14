The selected architecture remains viable, but several ownership and admission boundaries need tightening before implementation. No architecture replacement is needed.

I verified all six snapshot hashes, inspected the relevant source and package-test paths, and ran a small in-memory reentrancy probe. The checkout remains unchanged. No live calls or generated-output gates ran.

Plan references below are relative to `research/refinement/snapshot-1/`.

**Requirement coverage map**

| Explicit requirement | Plan location | Observable acceptance / gap |
|---|---|---|
| Redesign Realtime before PR 85 merges; planning only | 00 “Outcome and scope”; 05 dependency order | Cohesive adapter replacement; this planning task changes no source. |
| Five explicit phases and pure `(state,event)` transitions | 01 “Phase, event and effect types”; 03 phase table | Reducer has idle/preparing/creating/active/interrupting; no clock, journal or callback reads. |
| One queue for provider/API/preparation/transport/timer inputs; no external state writers | 01:21; 02 synchronous pump and acceptance | Held effects cannot block clear/expiry; source review finds no callback-owned lifecycle state. Reentrancy correction needed below. |
| Separate provider UTC deadlines, host timestamps and elapsed lifetimes | 01 clock ownership | Negative type fixtures plus shared-anchor, retirement-retention and restart-clock cases pass. |
| Restarted preparation/creation becomes unknown/reconcile; no resume | 03 recovery | Zero repeated preparations or resent creates; one gap and authoritative recovery. |
| Seeded deterministic interleaving fuzz and all requested invariants | 04:1021–1027 | 64 seeds × 128 choices, mandatory boundary permutations, bounded resources and terminal cleanup. |
| CI-cheap statechart or TLA+ model check | 04:1029–1031 | Independent bounded BFS, mutation counterexamples, production-trace comparison and fairness-qualified progress. |
| Every round-4 finding maps to a named regression | 04 round-4 table | All 13 entries are represented; manifest must resolve each to executed assertions. |
| Every earlier Realtime root maps to a named regression | 04 triage/history sections | 109 original roots have `H-*` mappings. Triage mapping is incomplete; finding below. |
| Preserve neutral consumers unless required changes are enumerated | 01 contract table; 03 observability | Deepgram, browser/worklet and AG-UI tests retain behavior; installed declarations expose required changes. Tool-authority interface remains underspecified. |
| Small real-provider tests using configured credentials, bounded calls and private diagnostics | 05 small live gate | Sequential cascade and Realtime probes, 60-second limits, matched continuation evidence; skips/failures do not count as passes. Proposed implementation gate, not claimed complete. |
| Exact full serialized gate; acknowledge existing parallel `dist` race | 05:15–33 | All specified commands pass sequentially on implemented source; no unnecessary baseline rerun during refinement. |
| Local execution only; no SSH | 00 scope; 05:17 | All verification stays on the execution machine. |
| No workflows, publishing or secrets-handling changes | 00 scope; 01:41; 05 definition of done | Final implementation diff excludes these surfaces. |
| No hostnames, IPs or home paths in committed files | 00 scope | Currently violated inside 04’s embedded historical text; finding below. |
| Confirmed application context | 00 application-context block | Records both booleans as false and flags as not-applicable. |
| Required plan path, branch/revision, no switch/rebase/reset/push/PR | 00; shared brief; 05 | Caller verifies branch and scoped commit contents. |
| Skill workflow, independent seats, trusted execution and untrusted reviewer text | 00 panel coverage; shared brief | Caller completes three refinements, dispositions and final packet provenance; current Blocked status correctly acknowledges pending refinement. |
| Commit finished plan/research as the requested author; external completion report and sentinel | Shared brief, caller-owned delivery | Commit identity, SHA, status, seats and completion-file terminator must be verified by caller. These administrative steps are not yet completed by this review. |

**Findings**

1. **Blocking — Establish invocation evidence before synchronous transport callbacks can reduce.**
   **Location:** 02:23–25.
   **Evidence:** Effects launch with the pump free, but `TransportInvoked` is dispatched after `send`. The existing transport contract permits synchronous execution (`contracts.ts:13–17`). A minimal FIFO probe produced `WriterEntryRequested → response.created → clear → TransportInvoked`; the promised ordering does not follow from the described pump.
   **Implementing-agent failure mode:** Synchronous provider callbacks observe creating-without-invocation evidence, or clear invalidates an effect whose invocation is subsequently treated as stale. This can corrupt timeout classification or lose receipt progress.
   **Correction:** Add an explicit synchronous invocation-start transition that consumes the permit and records attempted invocation immediately before calling `send`. Prepare serialization beforehand. Subsequent synchronous callbacks then see invocation evidence; a throw after entry remains ambiguous. Test synchronous created/done/clear callbacks inside `send`, alongside delayed completion.

2. **Blocking — Define the live authority used to validate terminal tool permits.**
   **Location:** 03:44–46; 01 neutral-contract table.
   **Evidence:** `bridge.invoke` currently receives only serialized call fields and has no clock, runtime authority or process token (`bridge.ts:10–15,54–79`). Both its current-response check and its grant-response check use `activeResponseId`. A persisted token alone cannot prove that the caller continuously observed eligibility in this process.
   **Implementing-agent failure mode:** Removing only the first active-response check still rejects legitimate terminal calls; accepting the persisted permit without a live authority can dispatch after restart.
   **Correction:** Specify an opaque process-bound eligibility capability and its validation/consumption interface, including journal, fence, epoch, response, call and expiry binding. Identify both active-response checks that change. Preserve consumed-task inspection separately. Enumerate the bridge interface change and add terminal-success, delayed-callback, restart-before-hydration and consumed-grant inspection cases.

3. **Blocking — Complete the scoped-grant routing and rejection contract.**
   **Location:** 01:39; 02:17–19; 03:24.
   **Evidence:** Existing `bridge.grant` writes through its own configured journal/fence (`bridge.ts:37–52`). The proposal instead delegates to a scope capability, without specifying how that capability is bound to the bridge’s store and fence. Separately, 02 treats journal failure as fatal, while guard refusal is expected to produce a discarded, known-no-effect transaction. Existing session code already distinguishes admission errors from storage failures (`session.ts:40–42`).
   **Implementing-agent failure mode:** A scope from another connection routes an authorized request into the wrong journal, or ordinary expiry closes transport and emits an unknown-write gap.
   **Correction:** Define store/fence identity checks before scoped submission and typed outcomes for guard refusal, stale lease, storage failure and lost notification. Guard refusal must release the outstanding transaction slot, commit no grant/envelope, and follow the expiry/no-effect path. Test cross-store scopes, fence takeover and expiry at final commit admission.

4. **Blocking — Make epoch-replacement runtime ownership executable.**
   **Location:** 03:52.
   **Evidence:** The standalone export currently accepts only `(journal,fence,proof)` (`openai-realtime/session.ts:460–478`). Nothing currently identifies an attached runtime. The plan requires routing to its owner, but specifies neither registration nor atomic acquisition/release. The supplied proof names the new epoch while the live runtime may own the previous one.
   **Implementing-agent failure mode:** A short-lived replacement runtime races the attached runtime; held old preparation or writer-entry work retains authority after replacement.
   **Correction:** Specify one ownership mechanism keyed by logical journal/session identity and fence, with registration before hydration, duplicate-owner rejection, replacement routing, and invalidation before replacement resolves. State the policy for distinct journal wrappers over the same store. Test replacement with held preparation, held writer entry and stale owner cleanup.

5. **Blocking — Specify exact receipt matching, including buffered output after response termination.**
   **Location:** 01 interrupt-plan contract; 03:32–40; 04 interrupt cases.
   **Evidence:** Baseline relay acknowledgement matches only item/content and discards the returned cutoff (`session.ts:387–389`). The provider receipt includes `audio_end_ms`. Sideband clearing receipts identify a response, while `response.done` and output-buffer drain are distinct events. [OpenAI server-event reference](<external-url>).
   **Implementing-agent failure mode:** A mismatched-cutoff receipt satisfies a target, or sideband clear loses the response identity after `response.done` and either accepts unrelated evidence or waits forever.
   **Correction:** Define relay acceptance against the frozen cutoff and target identity. Track sideband buffer ownership independently of lane activity through started/stopped/cleared evidence. Define idle/no-buffer clear behavior and restart reconciliation. Add wrong-cutoff, wrong-response, duplicate-clear, done-before-cleared and already-drained sideband cases.

6. **Blocking — Replace embedded triage histories with actual per-root mappings.**
   **Location:** 04:33–903.
   **Evidence:** A direct count finds only `T1-01`, `T2-01` and `T3-01`. The source ledgers contain 22, 8 and 9 numbered roots respectively. Remaining sections are embedded historical prose rather than individually mapped rows. The 109 `H-*` rows do not establish an explicit correspondence for every later triage root.
   **Implementing-agent failure mode:** An agent implements three triage cases and declares manifest completeness while omitting later preparation, clock, payload-evidence or recovery regressions.
   **Correction:** Give every required triage root one row containing source section, stable case ID, exact existing/proposed test name and required observation. Explicit many-to-one mappings are fine when the same executed assertion covers multiple roots.

7. **Blocking before plan commit — Remove prohibited machine-specific text.**
   **Location:** 04:255,264,493,502,509, including embedded ledger copies.
   **Evidence:** These lines retain home-relative paths and a machine hostname despite the portability constraint.
   **Implementing-agent failure mode:** Committing the selected plan violates an explicit user restriction.
   **Correction:** Replace embedded histories with the concise traceability rows above and sanitize retained evidence. Check all proposed commit contents, including research artifacts, for prohibited environment identifiers.

8. **Improvement — Define stale commit assimilation separately from effect authorization.**
   **Location:** 02:15–19.
   **Evidence gap:** “Merge confirmed durable facts” and “reject mismatched results” lack a field-level merge rule. Shared host ACKs and bridge task updates can advance independently of the adapter (`contracts.ts:92–100`; `bridge.ts:24–31`).
   **Implementing-agent failure mode:** A successful pre-clear commit result is discarded wholesale, leaving the transaction slot unresolved, or its old phase overwrites the newer interrupt gate.
   **Correction:** Specify that matching transaction completion always settles its request slot; durable receipts merge monotonically, while current epoch/attempt/interruption authority controls subsequent effects. List owned fields and conflict rules. Add held-commit traces containing clear, expiry, ACK advancement and lost-notification read-back.
