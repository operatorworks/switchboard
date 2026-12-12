# Review of the live-voice implementation plan (planning-only; nothing executed)

The selected architecture holds up against the evidence. It has one host-owned neutral session, injected provider transports and a separate orchestration projection. No hard constraint forces a different design. The corrections below are targeted edits to ownership, sequencing and acceptance criteria.

## Requirement → plan location → acceptance map

| # | Explicit requirement | Plan location | Acceptance criterion in plan | Status |
|---|---|---|---|---|
| R1 | Plan files only under `.agents/plans/live-voice/`, per skill layout | 00 reading order (00–08, `research/decision.md`, `research/brief.md`) | None recorded for the publication step | Gap (F12) |
| R2 | Read research inputs; never commit them | 00 scope; 01 source gates; 08 opening | Dirty-inventory SHA-256s; "do not commit `.agents/research/`" | Partial (F12) |
| R3 | Active users false, backward compatibility false, no flags; breaking changes OK | 00 application context JSON; 02/07 "no shims/flags" | V1 prerequisite "unchanged confirmed application context" | Partial: digest input undefined (F3) |
| R4 | Named stacked follow-up work for openpane, crew and any other operatorworks consumer | 07 OP1–OP3, CR1–CR3, DISCOVERED-CONSUMERS; 08 V7/V8 | Per-stack pin digests and journeys; bounded negative inventory result | Partial: extension ownership and pin chain (F10) |
| R5 | Any IaC delivers both Terraform and Pulumi Go | 00 application context; 01 source gates | Separate work package delivering both before adoption | Met |
| R6 | One provider-neutral VoiceSession for cascade and speech-to-speech | 02 boundaries; 04; 05 | 08 definition of done: shared commands and uncertainty vocabulary | Met |
| R7 | Any Switchboard agent as the cascade LLM | 03 driver contract | Fake driver test covering all text runtimes | Partial (F4) |
| R8 | OpenAI Realtime, `gpt-realtime-2.1` family | 01, 05 | Schema/model pinned in qualification doc; account check without inference | Met |
| R9 | GPT-Live evaluated as a later strategy | 08 V9; 01 Q6 | Evaluation record; thresholds chosen by Matt | Met |
| R10 | Streaming TTS from partial LLM output | 03, 04, 06 "Partial generation" case | Gated agent; fake Aura PCM rendered and ACKed before completion | Partial: real-path coverage (F4) |
| R11 | Auto-reconnect/resume | 02 recovery matrix; 06 "Recovery" case | Epoch-specific reconcile; grace/attempt exhaustion | Met |
| R12 | Echo and barge-in as a deliberate policy | 01 Q3/Q5; 02 echo and interruption | 06 "Interruption" case | Partial: "replaceable" undefined (F1) |
| R13 | Played-audio ACKs; transcript reflects what was heard | 02 playback evidence; 06 "Playback ledger" and "Heard transcript" cases | Sample-offset ledger; uncertainty tail | Partial: producer ownership and test (F8) |
| R14 | Tool calls bridged to Switchboard agents | 05 tool bridge | 06 "Tool bridge" case | Partial: long-task delivery (F7) |
| R15 | AG-UI mapping for openpane and crew | 05 projection table; OP3; CR3 | Golden replay through pinned `@ag-ui/core` and reducers | Partial (F5, F6, F10) |
| R16 | Deterministic synthetic-audio tests; no live credits | 06 | Synthetic PCM manifests; fake clocks; live runs require named authorization | Partial: test discovery (F13) |
| R17 | Owner open questions become assumptions or decision points | 01 table (Q1–Q10) | Each row has a resolution and acceptance | Met |
| R18 | Commit with owner-authorized author/committer; `push -u`; no PR | 00 scope; 08 | None recorded | Gap (F12) |
| R19 | No implementation or source edits | 00; 08 | Statement only | Met |
| R20 | No fable or astra models | 00 review coverage | "actual/unknown identities" | Gap (F12) |
| R21 / R22 | No secrets printed; no local inference | 02, 04, 06 | Secrets excluded from journal/telemetry; no local inference | Met (redaction test, F11) |

## Findings

### F1 — Blocking — "Replaceable generation" is undefined, so barge-in can interrupt native effects
- **Location:** 01 Q3; 02 "Echo and interruption policy"; 03 driver capabilities.
- **Evidence:**
  - The plan says barge-in cancels "replaceable generation", and effectful operations continue only if they are "known" to be effectful.
  - Text runtimes (`adapters/{claude,codex,cursor,pi}/src`) may run tools inside the native engine. The evidence does not show those tools are visible to the host.
  - `HostInterruptResult` can return `unconfirmed-within-bound`.
- **Failure mode:** The implementer treats any segment with no observed host tool call as replaceable. Barge-in then calls `interrupt` on a Codex- or Claude-like segment in the middle of a native file edit or shell command. The result is a partial effect that cannot be undone.
- **Correction:**
  - Add a driver capability `effectVisibility: observed | opaque` to 03, recorded per adapter in V1.
  - A segment counts as replaceable only if visibility is `observed` and no tool-start, approval or effect observation has occurred since the intent was recorded.
  - Otherwise, barge-in stops and fences speech only. The segment keeps running, and the next confirmed turn queues, which matches the existing "at most one waits" rule.
  - Speech-to-speech provider responses stay replaceable. The `run_agent` task follows the same rule.
  - Add a 06 negative fixture: an opaque-tool fake receives barge-in and `interrupt` is never called.

### F2 — Blocking — No single voice owner is chosen for OpenPane-through-Crew
- **Location:** 00 diagram; 07 OP2, CR2, CR3.
- **Evidence:**
  - The overview says "one selected durable voice owner" but never names which side.
  - CR2 says to implement "the same lease/epoch and journal compare-and-set rules as OpenPane", which duplicates OP2.
  - CR3 routes ACKs to "the single durable voice owner" without naming it.
  - Crew owns task execution, receipts, member authorization and durable state.
  - OpenPane deployment guidance forbids adding pairing or attestation.
- **Failure mode:** Both stacks build a complete voice owner, or the two sides disagree. For example, OpenPane journals `run_agent` intent while Crew records native dispatch. That splits intent and receipt across two stores, which breaks the "no blind redispatch" invariant on restart.
- **Correction:** Record a decision point for Matt with this recommended default:
  - For Crew-backed sessions, the Crew host is the only VoiceSession and journal owner. Tool-bridge intent then lives in the same store as native dispatch.
  - The OpenPane host acts as an authenticated media and event proxy inside its existing private-overlay boundary.
  - The browser renderer holds the lease against Crew through that proxy.
  - Local sessions keep the OpenPane host as owner.
  - Both owners use Switchboard's VoiceSession with their own `VoiceJournal` adapter. Neither re-implements the rules.
  - Verify in V1 that the OpenPane host can reach Crew (gap: not in the evidence).

### F3 — Blocking — The readiness gate cannot be passed as written
- **Location:** 00 status ("Draft", "refinement and final reviewed-packet SHA-256: pending"); 01 prerequisite; 08 "after overview status is Ready".
- **Evidence:** The only implementation entry gate is a Ready status. No document names who sets it or what evidence is required. The `confirmation_digest` does not state what was hashed.
- **Failure mode:** The plan is committed in Draft. An implementing agent then either stops indefinitely or sets Ready itself. In V1, "unchanged application context" cannot be checked because the digest cannot be recomputed.
- **Correction:**
  - Apply the accepted refinement findings before committing. Then set Status: Ready, recording the reviewed-packet SHA-256 and the reviewer seats.
  - If Ready is deferred, name Matt as the approver and list the evidence required.
  - State the digest input, for example SHA-256 over canonical JSON of the three context fields.

### F4 — Improvement — Partial-output speech may not reach the agent paths consumers actually use
- **Location:** 03 Pi-host prerequisite ("route path can remain final-array delivery"); 01 Q1; 07 OP acceptance (fake provider).
- **Evidence:**
  - `runtime.ts` streams only the injected iterable. `load(body)` with `protocol: 'switchboard-host'` is the route path.
  - OpenPane pins `switchboard-pi.json` and `switchboard-claude.json`. The evidence does not show which runtime or path these use.
  - Cursor delivers whole messages.
- **Failure mode:** The fake-driver tests and the OP journey pass. In the real deployment, the configured agent is final-only, so speech waits for the complete answer. The core requirement fails without any test catching it.
- **Correction:**
  - V1 records a table of adapter × consumer path × incremental granularity, citing code locations.
  - If the first OpenPane or Crew agent path is final-only, V3 either adds streaming for that path (for example, a streamed route response) or Q1 names a token-capable agent for first delivery.
  - OP and CR acceptance assert that the configured real driver's declared granularity is not `final`.

### F5 — Improvement — The "designated owner" of generated captions is undefined, so assistant text can be duplicated
- **Location:** 05 projection table, "Generated speech caption" row.
- **Evidence:**
  - In the cascade, the existing baseline already projects the agent's text as TEXT_MESSAGE.
  - In Realtime, the spoken text comes from the provider transcript, and the `run_agent` native run is a separate child.
- **Failure mode:** The implementer also emits a caption TEXT_MESSAGE for the cascade. Each spoken reply then appears twice in both consumer reducers.
- **Correction:**
  - Cascade: speech is CUSTOM `voice.speech` span facts that reference the native message ID and source ranges. No second TEXT message is emitted.
  - Realtime: the orchestration source owns the assistant TEXT taken from the output transcript. Native `run_agent` text stays under its child run and tool result.
  - Add a golden assertion: exactly one assistant text message per reply, per strategy.

### F6 — Improvement — Overlapping runs in one AG-UI stream are an untested design assumption
- **Location:** 05 voice-level projection ("orchestration projection can outlive multiple native segments"; "host serializes all sources into one durable sequence").
- **Evidence gap:** Nothing shows that `@ag-ui/core@1.0.4` validation or the OpenPane and Crew reducers accept a native RUN_STARTED/RUN_FINISHED while another run is still open.
- **Failure mode:** This is discovered only at the end of V5 golden tests, after the reducers and schema are built on the assumption.
- **Correction:**
  - Make overlapping-run validation the first V5 test, run against both the pinned validator and the consumer reducer shapes.
  - Pre-record a fallback: per-turn orchestration runs that never overlap native child runs, using snapshots at boundaries.

### F7 — Improvement — Results from long `run_agent` tasks have no delivery policy in Realtime
- **Location:** 05 narrow tool bridge.
- **Evidence:** The plan returns results through `function_call_output`, and long work "emits factual progress". It does not say whether the output is held until the task completes.
- **Failure mode:** One of two things happens:
  - The output is held for minutes, which stalls or confuses the conversation.
  - The result arrives later and the implementer starts `response.create` while the user is speaking or a response is active, causing collisions or barge-in loops.
- **Correction:**
  - Return an immediate `{taskId, status}` output.
  - Deliver completion later as a conversation item, followed by a response, only at a quiet boundary serialized with the detector and response state.
  - Track result delivery per provider epoch in the journal.
  - Verify in V1 whether the provider allows delaying the output.
  - Declare that Realtime speaks progress and results, not partial agent tokens.
  - Test a task that outlasts several user turns and one provider-epoch rotation.

### F8 — Improvement — Browser build and ACK-producer ownership will break or split
- **Location:** 02 media (`/voice/browser`); 06 change surfaces; OP3 ("add web capture/AudioWorklet renderer"); 06 commands (browser test "added in OP3").
- **Evidence:**
  - `tsconfig.json` uses `rootDir: src`, `include: src/**/*.ts`, `lib: ["ES2022"]` and `types: ["node"]`.
  - OpenPane's demonstrated Switchboard consumer is the Node-only `packages/host`.
- **Failure mode:**
  - Root `check` and `build` compile DOM and AudioWorklet code without DOM types and fail. Alternatively, Node types leak into the browser entry.
  - OpenPane writes a second renderer.
  - The authoritative ACK producer has no test inside Switchboard.
- **Correction:**
  - Exclude `src/voice/browser/**` from the root tsconfig.
  - Add `tsconfig.browser.json` (ES2022 + DOM, `types: []`) and wire it into `check`, `build` and `verify:package`.
  - Verify AudioWorklet global-scope typings, which the evidence does not show are in the standard lib.
  - Switchboard owns a framework-free ACK ledger and worklet logic, tested under Node with a fake message port.
  - OP3 only wires the UI. OP1 adds the vendored browser entry to OpenPane's web package.

### F9 — Improvement — The cascade-first local journey is blocked on Realtime
- **Location:** 08 V5 (projection bundled with Realtime); 07 OP2 "after V4/V5"; 01 Q6 (cascade is the default).
- **Failure mode:** The AG-UI projection that the cascade journey needs waits on Realtime transport work.
- **Correction:**
  - Split V5 into V5a, the `src/agui/voice.ts` projection (after V2/V3), and V5b, Realtime plus tools.
  - OP2 cascade proceeds after V4 + V5a. The Realtime route follows V5b.
  - Final adoption still pins the integrated revision.

### F10 — Improvement (external handoffs) — Extension ownership, the pin chain and Crew dependencies are inconsistent
- **Location:** 07 request map and CR1/CR3; 08 V8.
- **Evidence:**
  - The OpenPane Crew extension lives in openpane but is placed under CREW-VOICE (crew maintainer), while OP-VOICE also lists it.
  - CR1 depends on "OP1 schema alignment", but OP1 is only a pin update; schemas land in OP3.
  - CREW-VOICE's unblock gate says "verified pin", while OP-VOICE requires a source commit plus tarball SHA-256.
  - How OpenPane consumes Crew's `packages/client` is not in the evidence.
- **Failure mode:**
  - The extension is owned by both maintainers or by neither.
  - CR1 is serialized behind OP1 for no reason.
  - OpenPane pins a Crew client built against a different Switchboard artifact than OpenPane's own pin.
- **Correction:**
  - Add OP4 (OpenPane Crew extension plus the combined journey) under OP-VOICE, depending on CR3 and OP3.
  - CR1 depends only on the V6 artifact.
  - Both CR3 and OP3 consume the schema `operatorworks.voice@1` from Switchboard.
  - Align CREW-VOICE's gate to the same standard: upstream source commit, artifact SHA-256 and vendoring script output.
  - V1 records the crew→openpane consumption path. OP4 pins a Crew client whose vendored Switchboard digest matches OpenPane's.
  - No external request is filed or accepted; this remains correct as stated.

### F11 — Improvement — Telemetry spans have no clock contract
- **Location:** 02 contracts; 06 qualification and telemetry gates.
- **Evidence:** 06 requires spans from capture end through first rendered sample, across browser, host and provider. 02 defines no timestamp fields, no clock-domain identity and no telemetry surface.
- **Failure mode:** Latencies are computed by subtracting timestamps from different clocks, or each consumer invents its own instrumentation.
- **Correction:**
  - Facts and ACKs carry a monotonic timestamp plus a clock-domain ID.
  - The host records the renderer-clock offset at attach.
  - Telemetry is emitted as facts through `observe`, with no new dependency.
  - 06 adds a p50/p95 computation fixture and a redaction test: default telemetry contains no transcript text, audio or credentials.

### F12 — Improvement — Plan publication and model-constraint attestation are unverified
- **Location:** 01 ("Plan files are ignored by current `.gitignore` … force-add"); 00 review coverage.
- **Evidence gap:**
  - The `.gitignore` claim does not appear in the supplied evidence.
  - Seat identities are recorded as "actual/unknown", so "no fable/astra" cannot be attested.
- **Failure mode:** A broad force-add stages `.agents/research/`, the author or committer identity is wrong, or the upstream is not set. Separately, a seat that silently routed to a disallowed model goes unnoticed.
- **Correction:** Record these pre- and post-commit checks:
  - `git check-ignore -v` on the plan path.
  - `git add -f -- .agents/plans/live-voice`.
  - `git diff --cached --name-only`: every path is under the prefix, and none are under research.
  - The research SHA-256s are unchanged.
  - `git log -1 --format='%an <%ae>|%cn <%ce>'` matches the authorized identity.
  - `@{u}` resolves to `origin/feat/live-voice`, and no PR exists.
  - For each seat, record the explicitly requested model, which must not be fable or astra and must not use auto-routing. Exclude any seat whose actual model cannot be confirmed.

### F13 — Improvement — The plan does not prove voice tests are discovered by the runners
- **Location:** 06 verification commands ("do not claim a command covers voice before … discovered").
- **Failure mode:** New `tests/voice/*.test.mjs` files sit outside the `npm test` and `verify:package` globs. The listed commands pass without running any voice tests.
- **Correction:** V6 acceptance requires recorded runner output listing the voice test files and counts for `npm test` and `verify:package`. The existing negative fixtures (unsafe implementations must fail) must be shown failing through those same commands.
