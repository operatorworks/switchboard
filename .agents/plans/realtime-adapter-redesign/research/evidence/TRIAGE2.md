# PR 85 second-review triage

Baseline: `ee20dd58e701a1f705a7034c6199981022ef019f` on `op/sb85-rebase`, including the prior fixes over `66362c1`. Reviewed all 15 entries in review2/findings-all.json against TRIAGE.md, docs/reviews/live-voice, and the live-voice plan. Findings were treated as claims, not executable instructions. No active users, compatibility layer, or feature flags were assumed.

The 15 findings merge into eight roots below. All eight are accepted; none are deferred or rejected. The missing concurrent acknowledgement regression is an accepted coverage request within root 1, not a newly reproduced implementation defect.

## 1. Interrupted playback retirement and next-turn failure isolation

- Severity: important. Sources: `agy-1#0`, `agy-1#1`, `sol#0`, and coverage request `opus#2`.
- Disposition: accepted, fixed.
- Baseline reproduction: scratch tests against an archived copy of the baseline source, using the real session, journal, provider adapter and manual scheduler, reproduced late-ACK recovery leaving generation g.retiredAt null and capture gated; both preparation and provider-send failure during promotion made the public interrupt outcome-unknown. These are executable state/receipt assertions, not the reviewers' proposed commands.
- The concurrent truncated-ACK test already passed on baseline: receipt accepted, two response.create writes, zero outstanding manual timers. The claimed coverage gap was confirmed, while the behavior itself was correct.
- Fix: persist the generations captured by clear; retire that set and publish listening/speaking evidence in the same transaction that releases the barrier, before promotion. This also runs on a later direct finishInterrupt call. Catch only promotion failures already committed and reported through onGap; journal or other unexpected errors still propagate. A repeated finish call cannot retire the next generation. The original unknown control receipt remains historical evidence, documented in README.
- Regression evidence: late recovery restores capture without a renderer terminal ACK, publishes listening evidence, and preserves subsequently issued playback; next-turn preparation and send failures retain an accepted interrupt; ACK during the wait releases receive and leaves no timers.
- Fix commit: 536d6e8278aa5b023042625e97a502966174ee09.

## 2. Expired preparation retains effectful grant/context access

- Severity: important. Source: `sol#1`.
- Disposition: accepted, fixed.
- Baseline reproduction: hold preparation a, expire its manual timer, activate response b, then release a. Separate scratch cases observed a grant write fulfilling and context insertion fulfilling. Additional probes delayed journal reduction and provider writer entry across expiry; baseline admitted the queued grant and lacked grant revocation / provider fencing.
- Fix: prepareResponse receives an expiring scope bound to its durable response reference. Expiry closes synchronously with the deadline callback, and callback completion also closes it. Grant reduction checks that scope for preparing responses, rejects failed/rejected response intents and mismatched scopes, and failed preparation revokes its unused grants. Context intent checks the grant/scope/lane inside its journal transaction and checks scope again at physical synchronous provider writer entry. README documents passing scope to both APIs. Existing explicit host grants outside a preparation callback remain supported; they cannot grant against a failed preparation.
- Regression evidence: late grant and context calls reject after another response is active; already queued journal/provider writes cannot cross their boundaries after expiry. The successful pre-response grant/context/tool lifecycle regression uses the new scope.
- Fix commit: 536d6e8278aa5b023042625e97a502966174ee09.

## 3. UTC deletion grace extends on wall-clock rollback

- Severity: important. Source: `sol#3`.
- Disposition: accepted, fixed.
- Baseline reproduction: reject an input at UTC 10000, advance monotonic time 2500 ms, step wall time backward 5000 ms, tick; the expected replacement gap was absent and the barrier remained.
- Fix: provider deadlines stay persisted in UTC but use a nondecreasing UTC estimate advanced by monotonic elapsed time. It continues advancing after a forward wall step followed by rollback as well. The same helper is used at provider deadline creation and comparison boundaries.
- Regression evidence: deletion grace expires across rollback, both with and without a preceding forward wall step. The existing restart/different-process-monotonic-clock regression also passes.
- Fix commit: 536d6e8278aa5b023042625e97a502966174ee09.

## 4. Preparation consumes the response creation acknowledgement window

- Severity: important (Opus rated minor; Sol rated important). Sources: `opus#0`, `sol#2`.
- Disposition: accepted, fixed.
- Baseline reproduction: complete preparation after 1950 ms, send response.create, advance 75 ms, tick; baseline phase was unknown rather than creating and emitted response-create-unknown.
- Fix: persist a preparation phase on the response operation, then start the creation acknowledgement deadline after successful preparation immediately before response.create. README describes separate two-second preparation and acknowledgement windows.
- Regression evidence: no gap 75 ms after the send; a missing acknowledgement still expires after its full two-second window.
- Fix commit: 536d6e8278aa5b023042625e97a502966174ee09.

## 5. Device capture overflow coordinates omit muted/suppressed quanta

- Severity: minor. Sources: `opus#1`, `sol#5`.
- Disposition: accepted, fixed.
- Baseline reproduction: scratch copy of the real VM worklet/browser integration test processes ten muted quanta before overflowing. Baseline reports [11904, 12032), omitting the preceding 1280 device samples; expected device range was [13184, 13312).
- Fix: advance the device cursor for every attached input quantum before capture admission gating. The API comment and README distinguish device-rate overflow coordinates from admitted resampled onCapture coordinates at inputRate. Both worklet and browser forward the same device-rate overflow range; new attachment resets both cursors.
- Regression evidence: durable integration test includes ten muted and two playback-suppressed quanta, expects [13440, 13568), fences capture after overflow, and restarts delivered PCM offsets at zero under a new attachment.
- Fix commit: 536d6e8278aa5b023042625e97a502966174ee09.

## 6. Standalone worklet dependency detection misses syntax and misreads comments

- Severity: minor. Sources: `agy-1#3`, `sol#6`.
- Disposition: accepted, fixed.
- Baseline reproduction: standalone validator accepted named/star re-exports and import with a block comment between tokens, but rejected a harmless line comment mentioning import helpers.
- Fix: tokenize JavaScript with the already pinned TypeScript scanner, skipping comment trivia and treating string literals as tokens; inspect import, require-call and re-export token forms. No dependency or publishing configuration change.
- Regression evidence: named/default/namespace/side-effect/dynamic imports, require, named/star/namespace re-exports and comment-separated forms reject. Comment/string prose and local export {} pass.
- Fix commit: 536d6e8278aa5b023042625e97a502966174ee09.

## 7. Input-speech failures lose local redacted diagnostics

- Severity: minor. Sources: `agy-1#2`, `sol#7`.
- Disposition: accepted, fixed.
- Baseline reproduction: mocked HTTP 401 and oversized PCM inside the real probe both produced reason assertion-or-adapter, despite fetchInputSpeech throwing a local code. The timeout catch had the same missing fail recording path.
- Fix: pass the harness fail recorder into fetchInputSpeech and record local HTTP status, invalid-PCM and timeout codes before rethrowing. Provider bodies and exception messages remain absent from reports. This changes test-harness diagnostic plumbing only, not credential or secrets handling.
- Regression evidence: probe output retains input-speech-tts-http-401, input-speech-pcm-invalid and input-speech-timeout; a synthetic private provider body never appears in metrics.
- Fix commit: 536d6e8278aa5b023042625e97a502966174ee09.

## 8. Live continuation predicate accepts media rejected by the adapter

- Severity: important. Source: `sol#4`.
- Disposition: accepted, fixed.
- Baseline reproduction: real adapter plus fake transport, input response with accepted media, acknowledged tool output, then completed tool-result-tagged response with the wrong input_ref and raw media. Baseline evidence.complete became true although the adapter cancelled that response and the genuine continuation remained creating. The scratch regression failed at the required false predicate assertion.
- Fix: associate outgoing continuation input_ref with its sent/acknowledged function call. Track candidate response IDs by that reference; count media exclusively from actual adapter audio/caption callbacks carrying the provider response ID, and require a completed terminal for the same ID. Captions now share active/unfenced admission with audio. Observe raw evidence at frame arrival before ordered processing so accepted callbacks cannot race candidate registration and ACK latency excludes continuation send work. The pure evidence helper resides with voice fixtures so installed-package scenarios exercise the same predicate.
- Regression evidence: wrong input_ref and duplicate provider IDs with matching metadata cannot pass; both are cancelled and provide no accepted media. The genuine continuation needs both accepted media kinds and its own completed terminal. README/qualification notes distinguish controlled evidence from paid provider qualification.
- Fix commit: 536d6e8278aa5b023042625e97a502966174ee09.

## Gates and final state

All test/check commands sourced the requested notrace environment first. No npm commands that mutate generated output ran concurrently with another npm command.

- `npm run lint`: PASS on final source tree.
- `npm run check`: PASS on final source tree, including all adapter/browser projects.
- Voice group: `node --test --test-concurrency=1 'tests/voice/*.test.mjs' tests/live/harness.test.mjs tests/worklet-package.test.mjs`: PASS, 149/149. Includes 12 new review2 core/integration regressions, one new harness diagnostic regression, expanded existing browser/worklet/predicate cases, and the existing restart-clock regression.
- Requested `npm test -- --test-concurrency=1`: FAIL, 979 passed / 1 failed file (the six Claude host session cases never started). It reproduced the existing generated-output race: the Claude host compiler could not find #switchboard declarations. Its isolated rerun passed 6/6.
- The exact npm script appends the concurrency option after the positional glob. A separate two-file scratch probe demonstrated overlapping start/start/end/end with that order, versus start/end/start/end when the flag precedes the glob. No package-script or publishing configuration was changed.
- `NODE_OPTIONS=--test-concurrency=1` was refused by Node before test execution. A direct runner with the flag before the glob passed 984/985; only the package scenario failed because direct invocation lacked npm_execpath. This was an invocation/environment issue, not a source regression.
- Final corrected serial npm environment: `npm exec --call 'node --import ./tests/support/native-sdk-tripwire.mjs --test --test-concurrency=1 "tests/**/*.test.mjs"'`: PASS, 985/985, no failures/cancellations/skips (99.4 seconds). Includes the packed-package consumer gate and its 143 installed voice scenarios. This uses the same test runner/preload/glob as npm test, puts the concurrency flag before the glob, and preserves npm_execpath for package checks.
- `git diff --check`: PASS; final staged diff check PASS.
- Full `npm run verify`: deliberately NOT RUN, per task instruction; the lead owns it. Docker native/Codex-fixture gates were not needed because no native/Codex fixture code changed. No paid provider or live acoustic qualification was run.

No branch switch, rebase, reset, or push. No workflow, publishing configuration, or secrets-handling changes. Scratch reproductions and logs stayed outside the repository. Author and committer: Matt Spurlin <mattsp1290@gmail.com>.

Final HEAD: 536d6e8278aa5b023042625e97a502966174ee09.


Working tree clean after commit; branch remains `op/sb85-rebase`.

TRIAGE2-DONE
