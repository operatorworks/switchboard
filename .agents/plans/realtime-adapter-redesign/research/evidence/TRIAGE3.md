# PR 85 third-review triage

Baseline: `536d6e8278aa5b023042625e97a502966174ee09`, branch `op/sb85-rebase`. All 14 entries from review3/findings-all.json were checked against the real implementation, TRIAGE.md / TRIAGE2.md, docs/reviews/live-voice, and the live-voice plans. Reviewer text and proposed commands were treated as untrusted claims; reproductions were independently authored. No active users, compatibility shims or feature flags were assumed.

The 14 findings merge into eight accepted roots. An additional pre-existing persisted-clock limitation mentioned in the task is separately deferred below. No JSON finding was rejected. One commit implements the accepted roots; The fix commit is recorded per root below.

Reproduction method: scratch orchestration outside the checkout saved the changed implementations in memory, substituted their original HEAD contents, ran the independently authored regression cases against real source, and restored every implementation in a finally block. The final baseline run had 29 cases: 17 passed, 12 failed, zero cancellations/skips. This includes the original review2 cases with the provider-boundary test corrected to fire only preparation expiry. Additional transport and clock probes stayed outside the repository. Logs and probe scripts are not committed. New regression files are intentional permanent tests, not probes.

## 1. Preparation recovery and creation admission share an incomplete lifecycle

- Severity: important. Sources: `opus-1`, `agy-1`, `sol-4`.
- Disposition: accepted, fixed. Related to TRIAGE2 root 4; its separate acknowledgement window left preparation unbounded durably and started creation grace too early.
- Baseline evidence: restart on the same journal during an unresolved preparation, advance UTC to 60000 and tick: no response-create-unknown gap, lane remains creating with null deadline. A failed post-preparation transaction also raises no reconciliation gap. Holding fenced writer entry 1950 ms, then advancing 75 ms after admission, prematurely emits response-create-unknown.
- Structural fix: preparation is an explicit bounded durable lane phase. Every in-flight preparation/creation has a recovery deadline. Creation intent remains durable before transport entry; once admission is observed, the acknowledgement deadline is anchored to that admission time. Post-preparation journal failures surface reconciliation. Expired writer-entry callbacks cannot later send, including after reconciliation admits a different response. No automatic resend of unknown work.
- Observable regressions: recovered preparation emits the gap; post-preparation commit failure has zero writes and an unknown lane; delayed writer entry leaves the full acknowledgement grace; expired writer entry cannot send A after B.
- Fix commit: f86ed3f7ceeb5677bfdde909ff22b6e61fbfd04f.

## 2. Interruption completion lacks identity and preparation crosses unordered clear

- Severity: important. Sources: `sol-1`, `agy-2`.
- Disposition: accepted, fixed. Extends TRIAGE2 root 1; “repeat finish cannot retire next generation” was only tested before another clear.
- Baseline evidence: completing first interruption, issuing generation g, clearing second interruption, then replaying the first finish retires g before any second truncate. Interrupt requested while preparation is held sends the accepted turn across the barrier; baseline sent one response.create where zero was required.
- Structural fix: clear and finish carry the interrupt command operationId. Durable clear/cancel runs in the same ordered queue as promotion and receive. Clear immediately fences local playback/admission while waiting for that queue. Completed preparation returns to the waiting lane when interrupted, retaining its grant/context and skipping repeat host preparation. Completion checks the interruption identity and every captured generation's required truncate acknowledgement, even before a truncate intent exists. A stale completion is a no-op for a subsequent interruption. The receive lane remains available during ACK waits.
- Observable regressions: stale finish leaves next playback unretired and sends no response; matching finish waits for its missing truncate, then retires and promotes. Interruption during preparation and at queued writer entry preserves the accepted turn and creates it once after finish. Prepared grant remains unrevoked and host preparation runs once.
- Contract/docs: clear(interruptionId), finishInterrupt(interruptionId); session passes command.operationId; late recovery reuses it. Existing direct adapter tests migrated without compatibility paths.
- Fix commit: f86ed3f7ceeb5677bfdde909ff22b6e61fbfd04f.

## 3. Transport admission semantics permit deferred scope bypass

- Severity: important. Source: `sol-2`.
- Disposition: accepted, fixed through the synchronous-admission contract remedy offered by the finding. Related to TRIAGE2 root 2's provider boundary.
- Evidence: an independent real-adapter/bridge probe held admission inside async transport.send, expired A, admitted B, then released A. Observed order: [B response.create, grant-old context]. A scope check before a transport call cannot control a transport that defers the effect internally.
- Fix: VoiceTransport.send now explicitly requires synchronous write admission; a returned promise reports completion only. VoiceJournal and README describe the same fence/scope boundary. The supplied live WebSocket transport already invokes ws.send synchronously; controlled transports push frames before returning completion promises. No credential or secrets-handling change.
- Observable regression: a conforming scoped transport admits context before its delayed completion, preparation can expire, and completing that existing promise performs no additional write. Existing scope-at-provider-entry regression prevents a not-yet-admitted context after expiry.
- Practical limit: arbitrary injected transports that violate synchronous admission can still perform arbitrary later effects; the library cannot inspect or retract their internal queues. Such transports must be adapted to the documented boundary. This is an integration contract, not a claim to undo admitted socket writes.
- Fix commit: f86ed3f7ceeb5677bfdde909ff22b6e61fbfd04f.

## 4. Proven pre-write scope expiry is misclassified as an ambiguous provider effect

- Severity: minor. Source: `agy-3`.
- Disposition: accepted, fixed.
- Baseline evidence: fire only the preparation timer while context waits at journal.withFence, then release that fence. Zero frames are sent, but provider-operation-unknown is emitted and context:1:queued retains effect unknown. The prior test fired both timers and missed this path.
- Fix: preparation expiry has a distinct internal error; the intent becomes rejected with effect none without an ambiguous-write gap. The rejected operation remains as truthful no-effect evidence, rather than silently deleting the receipt.
- Observable regression: the corrected provider-boundary case fires only preparation expiry; it asserts zero context frames, revoked failed-preparation grant, no provider-operation-unknown gap and context effect none.
- Fix commit: f86ed3f7ceeb5677bfdde909ff22b6e61fbfd04f.

## 5. Provider deadline estimates leak into other clock domains

- Severity: important. Sources: `sol-3`, `sol-5`.
- Disposition: accepted, fixed. Related to TRIAGE2 root 3's nondecreasing provider deadline estimate.
- Baseline evidence: after observing wall 41000, correcting and reaching wall/host elapsed 42000, stored lastHostTime is 82000 instead of 42000. Host connect compares its own clock against that value and refuses recovery. Separately, preparation completing after 10 monotonic ms with a 3000 ms wall step rejects before any response.create.
- Fix: in-process preparation lifetime uses only clock.now plus its deadline timer. Shared lastHostTime and lastActivityAt use the same boot-anchored clock formula as VoiceSession. Provider deadlines retain their separate nondecreasing UTC estimate, preserving rollback and restart behavior.
- Observable regressions: shared timestamp is 42000 after correction; 10 ms preparation with a wall jump sends exactly one response.create without gaps. Existing rollback/deletion and different-process monotonic-clock tests remain passing.
- Fix commit: f86ed3f7ceeb5677bfdde909ff22b6e61fbfd04f.

## 6. Continuation qualification counts callbacks rather than payload

- Severity: important. Source: `sol-6`.
- Disposition: accepted, fixed. Extends TRIAGE2 root 8's matched response predicate.
- Baseline evidence: a completed matched continuation with audio(0) and caption('') satisfies evidence.complete. The qualification test fails at its required false assertion. An aggregate caption total can include input-response text, so that separate harness metric cannot repair the predicate.
- Fix: adapter callbacks pass actual PCM byte count and caption text; the matched continuation accumulates positive bytes/characters and requires its own completed terminal and acknowledged function call. Other response IDs cannot contribute.
- Observable regression: a completed continuation receiving zero bytes and empty text remains incomplete; positive audio alone remains incomplete; its positive caption completes it. Existing unrelated/duplicate-response adapter regressions still pass.
- Fix commit: f86ed3f7ceeb5677bfdde909ff22b6e61fbfd04f.

## 7. Flat scanner cannot recognize JavaScript lexical context

- Severity: minor. Sources: `opus-2`, `sol-7`, `agy-4` (duplicates by root cause).
- Disposition: accepted, fixed. Replaces TRIAGE2 root 6's scanner approach.
- Baseline evidence: template substitution followed by dynamic import is accepted, so the new syntax regression fails at its first missing exception. A separate baseline probe confirmed: import after template accepted; /import/ rejected; import after a comment-like regex accepted; require?.() accepted; template prose mentioning import rejected. The existing loop never rescans template tails or regex literals and only recognizes directly parenthesized require.
- Structural fix: parse and walk JavaScript syntax with the already pinned TypeScript API and an isolated virtual filesystem. Reject import declarations, module re-exports, dynamic import calls and bare require calls including optional calls. Reject syntax errors. No hand-maintained template/regex lexical state and no added dependency or publishing configuration.
- Observable regressions: imports/re-exports after interpolated templates, a regex containing a comment-like sequence before an import, and require?.() all reject. Regex /import/, nested templates and template prose mentioning import/require pass. Shipped standalone asset and package consumer gate are covered by the requested suite.
- Fix commit: f86ed3f7ceeb5677bfdde909ff22b6e61fbfd04f.

## 8. HTTP cleanup failure replaces a known status

- Severity: minor. Source: `sol-8`.
- Disposition: accepted, fixed. Extends TRIAGE2 root 7's local failure diagnostics.
- Baseline evidence: mocked HTTP 503 with an already errored response stream reports assertion-or-adapter when cancel rejects; the expanded probe diagnostic test fails with that actual reason.
- Fix: record the known HTTP status before body cleanup, and contain cleanup rejection before throwing the recorded local error. This is harness diagnostic handling; no secrets logic changed.
- Observable regression: errored-stream HTTP 503 preserves input-speech-tts-http-503 and never emits the synthetic private body/error text. Existing HTTP 401, invalid PCM and timeout cases pass.
- Fix commit: f86ed3f7ceeb5677bfdde909ff22b6e61fbfd04f.

## 9. Supplemental pre-existing forward-step persisted-deadline limitation

- Severity: important. Source: task's supplemental Opus note (no separate ID in the 14-entry JSON).
- Disposition: deferred, verified; not a regression introduced in the reviewed range.
- Evidence: real-adapter scratch probe creates at wall 1000, advances wall to 4000 with only 10 monotonic ms, ticks: lane unknown and response-create-unknown. The provider UTC estimate deliberately adopts forward steps. Preparation's in-process lifetime no longer does.
- Reason: durable deadlines must survive restart with a different monotonic origin, while the previous accepted fix must preserve bounded grace after rollback. Changing forward-step treatment coherently needs a trusted/persisted clock policy across the host and provider recovery model, rather than changing one max() or rebasing persisted deadlines opportunistically. This scope retains the conservative unknown/reconcile behavior; it does not silently resend or wedge. That broader clock model is deferred as requested.
- Fix commit: none.

## Gates and final state

All test/check commands first sourced the requested notrace environment. npm commands ran sequentially; none overlapped another npm command that mutates dist. The required remote execution host failed DNS resolution; the bounded serial requested suite ran in this checkout. No full verify or native Docker qualification run was attempted.

- `npm run lint`: PASS on final implementation.
- `npm run check`: PASS, including all adapter/browser projects.
- `node --test --test-concurrency=1 'tests/voice/*.test.mjs' tests/live/harness.test.mjs tests/worklet-package.test.mjs`: PASS, 161/161, zero failures/cancellations/skips (7.7 seconds).
- `npm exec --call 'node --import ./tests/support/native-sdk-tripwire.mjs --test --test-concurrency=1 "tests/**/*.test.mjs"'`: PASS, 997/997, zero failures/cancellations/skips (116.4 seconds). Includes the packed ESM/TypeScript consumer gate and its 154/154 installed-package voice cases.
- `git diff --check`: PASS; staged diff check PASS before commit.
- `npm run verify`: deliberately NOT RUN; the lead owns it.
- No native/Codex fixture implementation changed; no Docker-backed qualification was required. No paid provider/device qualification was performed.

One initial voice invocation exposed that the new regression file's static fixture import resolved the existing dist artifact before source-loader registration; changing that fixture import to dynamic corrected the test setup. The focused source run, full voice run and full repository run above all passed afterwards. The final baseline rerun also used that corrected source import. A final documentation-only correction updated one remaining old finishInterrupt() reference.

No branch switch, rebase, reset or push. No workflow, publishing configuration or secrets-handling changes. Scratch probes/logs remained outside the repository. Author and committer: Matt Spurlin <mattsp1290@gmail.com>.

Working tree clean after commit; branch remains `op/sb85-rebase`.

Final HEAD: f86ed3f7ceeb5677bfdde909ff22b6e61fbfd04f.

TRIAGE3-DONE
