# PR 85 known issues

## Final correctness round C3

No C3 findings remain deferred or rejected. All 16 source findings reproduced
against the reviewed implementation and were merged into 13 critical or high
roots, each fixed with an observable regression. The executable bindings are in
`tests/voice/fixtures/realtime-regression-map.mjs` under `redesign-c3#`.

Counts: 13 fixed roots; 0 known issues; 0 rejected roots.

## Maintainability pass m1

Reviewed 20 source findings (11 planned-seat findings and 9 supplemental findings),
merged into 14 roots. Counts: 3 fixed high roots; 11 minor known issues;
0 wholly rejected roots. The three fixes have executable bindings under
`redesign-m1#` in `tests/voice/fixtures/realtime-regression-map.mjs`.
The entries below cover every unfixed source finding. Correctness severity claims
were assessed against the current implementation, independently of reviewer labels.

- M1-01. Source finding ids: opus-0, sol-0, agy-2. Severity: minor.
  Path: `src/voice/openai-realtime/lane.ts:29`,
  `src/voice/openai-realtime/engine.ts:270`.
  Scenario or reader task: tracing cancellation crosses the mutable lane,
  durable snapshot and volatile phase. A cancellation deadline is projected as
  create admission, and clear can briefly persist `invoked: true` before any send.
  Why deferred: the false intermediate fact reproduces, but the claimed lasting
  correctness failure does not: clear refuses the waiting create writer, its
  write-failed transition clears the current response, finish completes while the
  original writer remains held, and the queued input is promoted. No hang or lost
  work was demonstrated. The representations remain confusing and lossy.
  Suggested fix: project admission from matching invocation evidence independently
  of cancellation deadlines; consolidate phase projection and eventually remove
  the intermediate lane representation.

- M1-02. Source finding ids: opus-1, sol-5, agy-0. Severity: minor.
  Path: `src/voice/openai-realtime/state.ts:42`,
  `src/voice/openai-realtime/machine.ts:75`,
  `src/voice/openai-realtime/model.ts:3`.
  Scenario or reader task: tracing preparation, authority, effects or reconciliation
  encounters unused protocol variants, producer-less reducer branches, unread
  fields and an unimplemented model interface. Searches confirm production uses
  PreparationFinished and LocalClose instead; two tests reference dead events.
  Why deferred: dead scaffolding and misleading vocabulary have no demonstrated
  live-path correctness failure. Suggested fix: remove unused variants, handlers,
  fields and model exports, update the negative type test, and remove stale comments.

- M1-03. Source finding ids: opus-2, agy-3. Severity: minor.
  Path: `src/voice/openai-realtime/engine.ts:34`,
  `src/voice/openai-realtime/engine.ts:221`,
  `src/voice/openai-realtime/engine.ts:379`.
  Scenario or reader task: changing transaction ownership or teardown requires
  tracking two pending-event representations, repeated resets and backlog drains,
  duplicated ownership checks and redundant writer advancement. The cleanup after
  fault iterates requests already cleared; LocalClose can emit duplicate rejection
  effects, whose second delivery finds no pending promise. The weaker owner helper
  is followed by snapshot decoding before create entry.
  Why deferred: verified duplication and unreachable paths; no additional visible
  failure or authority breach reproduced. Suggested fix: share transaction state,
  ownership validation, guarded commit/readback and teardown using freshEngine;
  remove dead cleanup, unreachable timeout alternatives and redundant advancement.

- M1-04. Source finding ids: opus-3. Severity: minor.
  Path: `src/voice/openai-realtime/runtime.ts:103`,
  `src/voice/openai-realtime/authority-runtime.ts:86`.
  Scenario or reader task: adding a journal error requires updating two input
  aliases and classifiers. StaleAdmissionError is local to the adapter runtime;
  authority runtime currently throws BusyNotInvokedError, which both classify.
  The notification-lost reason has no producer.
  Why deferred: differences reflect current producers and do not reproduce a wrong
  live classification. Suggested fix: share input and failure classification types
  and remove unused reason literals.

- M1-05. Source finding ids: opus-4. Severity: minor.
  Path: `src/voice/openai-realtime/machine.ts:40`,
  `src/voice/openai-realtime/engine.ts:181`.
  Scenario or reader task: moving preparation state requires editing four equivalent
  nested phase lookups; backlog draining is repeated in two branches.
  Why deferred: static comparison confirms duplication with equivalent current
  behavior. Suggested fix: extract livePreparation and a shared backlog drain.

- M1-08. Source finding ids: sol-3, agy-1. Severity: minor.
  Path: `src/voice/openai-realtime/engine-state.ts:7`,
  `src/voice/openai-realtime/durable.ts:19`.
  Scenario or reader task: changing an action payload requires auditing VoiceJson
  producers, manual casts and an ActionFields bag that assumes every field exists.
  The interface accepts absent truncate cutoffs and unbranded invocation times.
  Why deferred: weak static contracts reproduce by inspection; current production
  producers supply the required fields, with no demonstrated live payload defect.
  Suggested fix: use an action-discriminated payload union and narrow each reducer
  branch instead of casting to ActionFields.

- M1-09. Source finding ids: sol-4. Severity: minor.
  Path: `tests/voice/fixtures/realtime-regression-register.mjs:9`,
  `tests/voice/realtime-model.test.mjs:4`,
  `tests/voice/realtime-interleavings.test.mjs:4`.
  Scenario or reader task: checking whether mapped scenarios actually execute.
  The model and interleaving suites use node:test directly and bypass the per-file
  regression audit; inventory checks identities and counts rather than execution.
  Why deferred: test-inventory weakness, with no demonstrated product defect.
  Suggested fix: register both suites through regressionTest and validate that every
  mapped file installs its audit.

- M1-11. Source finding ids: agy-5. Severity: minor.
  Path: `src/voice/session.ts:128`,
  `src/voice/openai-realtime/durable.ts:195`.
  Scenario or reader task: changing truncate evidence requires coordinating a
  provider-private operation key and JSON payload with the generic coordinator.
  Without a plan, the lookup includes an undefined epoch; normal direct providers
  have no such operation, so the existing fallback still truncates.
  Why deferred: implementation coupling is verified; no current provider failure
  reproduced. Suggested fix: expose checked truncate evidence in the interrupt
  plan or a shared ledger reader, and guard lookups on plan presence.

- M1-12. Source finding ids: agy-6. Severity: minor.
  Path: `src/voice/records.ts:27`,
  `src/voice/openai-realtime/durable.ts:88`.
  Scenario or reader task: tracing response status, operation keys or grant
  revocation encounters unused activeResponseId/VoiceResponseState exports,
  duplicated revocation loops and raw keys alongside shared key helpers.
  Why deferred: searches confirm dead exports and duplication without a current
  correctness failure. Suggested fix: remove dead exports, parameterize shared
  grant revocation by response reference, and use shared operation-key helpers.

- M1-13. Source finding ids: agy-7. Severity: minor.
  Path: `src/voice/openai-realtime/replacement.ts:40`.
  Scenario or reader task: understanding one offline replacement transaction
  requires following a private four-branch reducer and a queue that immediately
  shifts its only element. All dispatch sites are local to this invocation.
  Why deferred: unnecessary machinery has no demonstrated behavioral failure.
  Suggested fix: preserve synchronous validation and replace the local state
  machine with a deferred transaction promise and notification-loss readback.

- M1-14. Source finding ids: agy-8. Severity: minor.
  Path: `tests/voice/realtime-redesign-regressions.test.mjs:39`,
  `tests/voice/realtime-model.test.mjs:128`.
  Scenario or reader task: refactoring implementation details breaks regex tests
  naming internal files or variables; state-field changes require updating five
  copies of the initial state literal.
  Why deferred: brittle tests and duplicated fixtures have no demonstrated product
  correctness failure. Suggested fix: assert observable contracts and share a
  freshRealtimeState factory between runtime and reducer tests.

Combined C3 and m1 counts: 16 fixed roots; 11 known issues; 0 wholly rejected roots.
