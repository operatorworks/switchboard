The corrections close the substantive execution gaps. No blocking findings; one host-contract clarification remains. Preserve the selected architecture.

All six files match the supplied hashes. The checkout remains unchanged at `f86ed3f7ceeb5677bfdde909ff22b6e61fbfd04f`. No tests, live calls, panel invocations or reviewer-proposed commands were run.

| Requirement | Coverage and acceptance |
|---|---|
| Pure reducer, explicit phases, one ordered queue | 01 defines phases/events; 02 makes the synchronous pump the sole adapter state writer. Held-effect and reentrant-callback cases verify continued safety-input processing. |
| Synchronous journal admission without nested locks/effects | **02:7, 17, 49** defer general effect launches and restrict inline guards to synchronous queue decisions. `InvocationStarted` precedes synchronous transport callbacks. |
| Stale commit assimilation without restored authority | **02:45–47** settle matching transaction slots, merge exact durable evidence, preserve newer gates, and reject stale positive candidates through `safetyGeneration`. `N-stale-commit-merge` exercises delayed results and independent ACK/task updates. |
| Grant/tool capability authority | **01:54–66** bind capabilities to the actual journal object, bridge fence, session, epoch, process and registered attempt/call identity. Runtime registration/consumption supplements the opaque type; both bridge response checks are replaced. Forged, stale and cross-journal cases are explicit acceptance tests. |
| Offline replacement and late writers | **03:54–56** require durable owner closure or a higher fence. Every physical writer checks current durable epoch/owner state under `withFence`; delayed preparation also fails current durable predicates. |
| Interrupt plan, receipts and progress | **03:32–42** specify plan-pending ingress, durable membership capture, frozen cutoff matching, sideband buffer ownership after `response.done`, timeout retention and explicit replacement recovery. **03:72** preserves one pending preparation callback within the same process. |
| Clock domains, scope deadlines and restart | **01:7–13**, **01:42, 58–64**, **03:24, 52–58** separate branded clocks, enforce deadlines at commit/write boundaries independently of timer delivery, and prohibit callback/scope reconstruction after restart. |
| Regression and model coverage | 04 contains **13 round-4 rows, 22/8/9 triage rows, and 109 unique original roots**. Named boundary regressions, seeded interleavings and an independent bounded statechart have concrete assertions and failure budgets. |
| Compatibility and integration constraints | 01 enumerates contract changes and preserved consumer surfaces. 05 specifies serialized and bounded live gates, local execution, and prohibited workflow/publishing/secrets changes. Proposed verification remains clearly distinguished from completed checks. |

One improvement remains:

**Align guarded-journal qualification with its expanded use.**
[01-types-and-contracts.md:34](<checkout>/.agents/plans/realtime-adapter-redesign/research/refinement/snapshot-2/01-types-and-contracts.md:34) describes `transactGuarded` qualification in terms of scoped preparation, and line 42 explicitly requires rejection at attach for unsupported scoped preparation. However, [02-reducer-and-queue.md:47](<checkout>/.agents/plans/realtime-adapter-redesign/research/refinement/snapshot-2/02-reducer-and-queue.md:47) extends guarded admission to adapter transactions generally.

This also affects configurations without `prepareResponse`, which is optional in the actual [adapter options](<checkout>/src/voice/openai-realtime/session.ts:33). An implementer could qualify only scoped configurations and discover the missing host method during ordinary Realtime operation.

**Exact correction:** state that `transactGuarded` remains optional on the provider-neutral `VoiceJournal`, but is required for every redesigned Realtime attachment, regardless of preparation configuration. Reject an unsupported host before attach writes or callbacks. Add one qualification case without `prepareResponse` proving that rejection produces zero transport writes. This requires no architecture change.
