# Switchboard

**One honest TypeScript interface to the coding agents you already use, that reports what it observed and never what it hoped.**

Claude, Codex, Cursor, and Pi each have their own SDK, their own event shapes, and their own idea of what a "session" is. Switchboard puts a small, strict, dependency-free layer in front of them. It gives you typed adapter contracts, session references you can validate, bounded event streams, an AG-UI projection for your frontend, and OpenTelemetry GenAI spans for your tracing backend.

> **Status:** a private package; launcher release versions are separate from adapter qualification. `@operatorworks/switchboard` keeps `"private": true` and is not published to npm. Node `>=24.22.3 <25`, ESM only. The Claude and Codex adapters are explicitly **unqualified**, and the Pi adapter still needs separate live provider qualification. See [Honest status](#honest-status).

## What makes it different

Most "unify all the agents" libraries try to hide the differences between engines. Switchboard takes the opposite stance: **the differences are facts, so record them and don't paper over them.**

- **Observed facts, not guesses.** Spans and AG-UI events come from things the library actually saw at a native boundary. A model request is a model span only if it was individually observed. Native dispatch phases, RPC requests, and AG-UI chunks don't count as evidence of one. If an engine can't supply evidence for something, the baseline reports that family as `unsupported` instead of inventing it, and every family stays `unqualified` until it has been qualified.
- **Every adapter is qualified separately, and says so.** There is no blanket "supports agents" claim. Claude, Codex, and Pi each have their own selection and qualification notes under [`docs/qualification/`](docs/qualification/) and an exact pinned peer version; Cursor has a recorded live run; the host adapters track what they have and haven't proved in the [host adapter contract](docs/architecture/host-adapter-contract.md). Each states what has and hasn't been exercised against the real thing.
- **Zero runtime dependencies.** The package declares none. Every engine SDK (`@openai/codex-sdk`, `@anthropic-ai/claude-agent-sdk`, `@cursor/sdk`, the Pi packages), plus `@ag-ui/core` and `@opentelemetry/api`, is an *optional peer* pinned to an exact version. You install only the ones you use, and the root entry loads none of them.
- **Pinned everything.** Development and CI use Node 24.22.3 and npm 11.19.1 (consumers get the range `>=24.22.3 <25`), with TypeScript 7.0.2, Oxlint 1.93.0, and exact peer versions. Importing an engine adapter without its peer fails loudly with `ERR_MODULE_NOT_FOUND`, and forcing a different peer version is outside the contract.
- **Bounded by construction.** Event streams have fixed observer and queue capacity, and a slow observer gets disconnected instead of growing memory. Every engine runtime caps concurrent sessions or turns at 32. Admission deadlines are explicit, and readiness probes escalate from SIGTERM to SIGKILL instead of hanging.
- **Uncertainty is a first-class state.** When a `start()` fails after the native process may have received the prompt, the docs say so: treat it as *uncertain* and don't auto-retry. Readiness reports distinguish `blocked` (a failure was positively observed) from `unverified` (nothing was observed), and `timed_out` or `unknown` is never silently promoted to "ok" or "not signed in".
- **Your host owns the dangerous parts.** Switchboard does not authenticate native tokens, authorize access, persist replay, or set up your telemetry SDK. Pass `contentPolicy: { kind: 'none' }` and spans stay metadata-only. The boundaries are written down in [Architecture boundaries](docs/architecture/boundaries.md).
- **Tests that refuse to touch the real world.** `npm test` runs behind a native-SDK tripwire. The Codex spike suites can also be rerun under a guard that refuses real subprocess and network use. See [guarded Codex tests](docs/qualification/codex-guarded-tests.md).

## The shape of it

```text
  Claude · Codex · Cursor · Pi · host/codex · host/pi · host/opencode
        │  native SDKs and CLIs, each behind its own subpath adapter
        ▼
  RunObservation   (text · reasoning · tool · usage · model boundary · terminal)
        │  taken at the native branch through an optional onObservation listener
        ▼
  createRunBaseline (/baseline)
        ├──►  AG-UI 1.0 events      (/agui,          peer @ag-ui/core)
        └──►  OpenTelemetry spans   (/observability, peer @opentelemetry/api)

  root module: adapter contracts · session envelopes · validation helpers · bounded event streams
  /testkit:    reusable qualification groups and a reference fake
```

Families with no native evidence come out as `unsupported`, not invented. Observations can carry tool arguments, results, and reasoning text that the public callbacks omit, so your host owns their publication; span content still follows your `contentPolicy`.

## What's in the box

Everything is a subpath export of one package. Import only what you need.

| Entry | What it gives you | Optional peer (exact version) |
|---|---|---|
| `@operatorworks/switchboard` | Adapter contracts, native session envelopes, `parseSessionReference` / `parseCheckpointReference`, session-discovery bounds, and `createEventStream` | none |
| `/agui` | Projection of observed facts into pinned AG-UI 1.0 output | `@ag-ui/core@1.0.4` |
| `/observability` | Records observed agent, model-request, and tool boundaries as OpenTelemetry GenAI spans | `@opentelemetry/api@1.9.0` |
| `/baseline` | `createRunBaseline`: feed it a segment's `RunObservation`s and get AG-UI events and GenAI spans from the same evidence | both of the above |
| `/launcher` | Local CLI task launcher: `runTask`, `loadRouting`, `planTask` and `agent-run` bin | none |
| `/testkit` | Reusable qualification `contracts` and a reference `createFakeFixture` | none |
| `/pi` | `createPiRuntime`: Pi SDK text and image sessions on OpenCode Go (caller supplies the model id) | `@earendil-works/pi-ai@1.5.2`, `@earendil-works/pi-coding-agent@1.5.2` |
| `/codex` | `createCodexRuntime`: text chat over a ChatGPT subscription via the Codex CLI | `@openai/codex-sdk@0.169.0` (and Codex CLI 0.169.0 on `PATH`) |
| `/claude` | `createClaudeRuntime`: Claude Agent SDK text and image runtime | `@anthropic-ai/claude-agent-sdk@0.3.323` |
| `/cursor` | `createCursorRuntime`: a local Cursor coding agent; `createCursorTextRuntime`: fixed text-only policy | `@cursor/sdk@1.4.2` |
| `/host/pi`, `/host/codex`, `/host/opencode` | Host-adapter entries. For example, `/host/opencode` drives one local `opencode acp` process that your host spawns | see [host adapter contract](docs/architecture/host-adapter-contract.md) |

Every engine runtime also exposes `readinessReport()`, which records installation, version, authentication, and workspace as four separate facts, and marks a fact `unsupported` when the adapter has no way to observe it. The result is a `ready`, `blocked`, or `unverified` verdict with a fixed-text remediation code. Only Codex can reach `ready`; Claude, Cursor, and Pi cannot observe everything `ready` requires, so they report only `blocked` or `unverified`. It never installs, signs in, or calls a model.

Tool access differs per engine: Pi and Claude accept text and images with tools disabled, Codex disables shell and web search but other native tools may remain available, and the generic Cursor factory runs a sandboxed coding agent whose sandbox confines shell but not `webSearch`, `webFetch`, or MCP. The dedicated Cursor text factory requests an empty tools allowlist and disables ambient settings before launch, uses an empty virtual filesystem, and disables sandbox setup and retries. The empty allowed-tools header and actual exclusion of executor tools remain [pre-adoption qualification gates](docs/qualification/cursor-text-runtime.md). Its host must admit only owned text-created sessions for resume; it does not sanitize generic sessions. The exact disabled tools, sandbox behavior, and caveats for each engine are in the [reference](docs/reference.md) and the [qualification notes](docs/qualification/).

## Agent launcher

`agent-run` launches local Claude, Codex and agy tasks with reactive cooldown and failover. Install from a built checkout with `sh distribution/install.sh --from-checkout "$PWD"`. The separate `@operatorworks/switchboard/launcher` API exports `runTask`, `loadRouting` and `planTask`, with no optional peer. See [launcher](docs/launcher.md), [release](docs/release.md), and [open questions](docs/launcher-open-questions.md). Its opt-in live gate is separate from SDK qualification.

## Quick start

> The package is private and unpublished, so for now you work from a clone (see [Development](#development)). Imports below show the intended public specifiers.

**Talk to a model through Pi** (install the two exact Pi peers first):

```js
import { createPiRuntime } from '@operatorworks/switchboard/pi';

const runtime = await createPiRuntime({
	cwd: process.cwd(),
	sessionDirectory: '/absolute/path/to/app-owned-sessions',
	apiKey: process.env.OPENCODE_API_KEY,
	provider: 'opencode-go',
	model: 'glm-5.3', // caller-supplied; the library never picks a model for you
});
const session = await runtime.open();
let answer = '';
const accepted = await session.prompt('Hello', event => {
	if (event.kind === 'text') answer = event.text; // each event carries the full text so far
});
await accepted.finished; // completed, interrupted, or failed
process.stdout.write(answer);
await runtime.close();
```

An id missing from the bundled offline catalog is rejected. Save `session.id` and `session.sessionFile` after the first `prompt()` resolves if you want to resume with `runtime.open({ sessionFile })`.

**Check your own adapter against the contracts** with the testkit, which registers nothing on import:

```js
import test from 'node:test';
import { contracts, createFakeFixture } from '@operatorworks/switchboard/testkit';

for (const [name, contract] of Object.entries(contracts)) {
	test(name, { timeout: 10_000 }, (t) => contract(createFakeFixture, t.signal));
}
```

These controlled checks do not qualify native engines, credentials, or durable host admission.

**Hold several engines in one place** with the shared readiness types:

```ts
import type { ReadinessReport, ReadinessSource } from '@operatorworks/switchboard';

async function providerRows(sources: Record<string, ReadinessSource>, signal: AbortSignal) {
	return Promise.all(Object.entries(sources).map(async ([name, runtime]) => {
		const report: ReadinessReport = await runtime.readinessReport({ signal });
		if (report.verdict === 'ready') return { name, status: 'Ready', at: report.observedAt };
		return { name, status: report.remediation.message, code: report.remediation.code, at: report.observedAt };
	}));
}
```

For the Codex, Claude, and Cursor runtimes, the options and the uncertain-dispatch rules (persist `threadId`, never resubmit after an uncertain start) are documented in the [reference](docs/reference.md). They share a similar shape: an absolute working directory, a caller-supplied model id, and `start({ text, onEvent })`, plus per-engine fields such as `threadId` or `agentId`.

## Honest status

- **Private and pre-release.** The package keeps `"private": true`; launcher versions do not attest adapter qualification.
- **Claude and Codex adapters are unqualified.** Per the project's own docs, they have not been qualified as native integrations.
- **Pi** has local SDK tests with provider HTTP stubbed. A live subscription still needs separate qualification.
- **Cursor and the host adapters** make no native-qualification claim in this README. Treat them as unqualified too unless their [qualification notes](docs/qualification/) say otherwise.
- **Controlled checks are not native qualification.** The testkit, fixture CLIs, and the package tests do not qualify native engines, credentials, or direct or LiteLLM routes.
- **Live checks exist but are opt-in.** `npm run test:live-baseline` runs one real turn per engine you select, with its own env gates, and it spends provider credit. CI does not run it.
- **TypeScript consumers need `@types/node`**, because public cancellation contracts use `AbortSignal`.

## Development

Use Node 24.22.3 and npm 11.19.1.

```sh
npm ci
npm run lint    # Oxlint
npm run check   # strict tsc, no emit (core plus each adapter project)
npm test        # node:test over tests/**/*.test.mjs, behind the native-SDK tripwire
npm run build   # clean + compile everything into dist/
```

A few things worth knowing:

- `npm test` includes package verification: it rebuilds, packs, and installs the tarball into a temporary consumer, then checks public types, runtime helpers, blocked private imports, and package contents.
- `npm run test:codex-guarded` reruns the Codex spike suites under a guard that refuses real subprocess and network use.
- `npm run test:live-baseline` is the opt-in live check. Use `SWITCHBOARD_LIVE_DRY_RUN=1` to preview what would run without a model call.
- `npm run verify:agui` checks the AG-UI projection against checksum-pinned canonical schemas. It needs uv 0.11.3, Python 3.13.12, and initial registry/GitHub access.
- CI runs the same checks on Ubuntu 24.04 with Node 24.22.3, `npm ci`, immutable action commits, and read-only repository access.

### Where to read more

- [Reference](docs/reference.md): the full contract notes for every entry, adapter, readiness code, and live-baseline gate
- [Architecture boundaries](docs/architecture/boundaries.md): host responsibilities, source ownership, event delivery
- [Host adapter contract](docs/architecture/host-adapter-contract.md)
- [AG-UI protocol notes](docs/protocol/ag-ui.md) and the matrix and dispositions under [`docs/protocol/`](docs/protocol/)
- [Record observed agent work](docs/observability/usage.md) and [validate telemetry destinations](docs/observability/validation.md)
- [Qualification notes](docs/qualification/), including the [AG-UI fork reuse record](docs/qualification/ag-ui-fork-reuse.md)
- [Guarded Codex tests](docs/qualification/codex-guarded-tests.md)

## License

[MIT](LICENSE). Bundled third-party notices are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## Live voice

`@operatorworks/switchboard/voice` provides host-owned session controls, bounded PCM framing, played-sample evidence, recovery and agent speech selection. Inject a durable `VoiceJournal`, current owner fence, finite budgets and a provider connection factory. The host authenticates every attachment/control/ACK, atomically stores state with canonical public envelopes, and reconciles unknown operations before opening media. `createVoiceTestJournal` in `/testkit` is a serializable fault-injection fixture, not production storage.

Use `/voice/deepgram` for Flux or Nova-3 → a selected progressive agent driver → Aura, or `/voice/openai-realtime` for GA Realtime 2.1 with a server-owned delegation bridge. Provider transports are injected; no provider SDK or credential is required to import either entry. Keep keys in server transport factories. Ordinary speech interruption clears/fences audio while opaque native work continues to its receipt. Generated captions and native task output remain distinct from the conservative heard view. A missing ACK never authorizes replay or an estimated word prefix.

`/voice/browser` supplies capture resampling, half-duplex gating, a renderer client and WebRTC media setup. Load `voiceWorkletUrl` with `audioWorklet.addModule`, create an AudioWorkletNode named `switchboard-voice`, and connect capture/render graphs in the consumer. Output PCM passed to `enqueue` is in the actual renderer sample domain; preserve the provider-to-renderer rate map in the host generation ledger. The standalone asset is also exported as `/voice/browser/worklet`. Local Interrupt stops the sink before any host round trip. Capture overflow reports the discarded device-sample range through `onGap` and fences capture until a new media attachment. WebRTC controls and tools stay on the host sideband, and interrupted native output requires a fresh peer/track epoch.

`createVoiceProjection` in `/agui` uses `operatorworks.voice@1` on a separate orchestration source. Journal multiplexed `{sequence, sourceKey, runId, event}` envelopes and demultiplex lifecycle validation per source. Only the selected text owner projects assistant TEXT. Supply the **complete** canonical conversation to `voiceConversationSnapshot`; it preserves public IDs and generated content while heard evidence lives in metadata. This snapshot validator uses the optional `zod` peer together with `@ag-ui/core`.

Host loops call session/provider `tick` with injected time, await `nextRetry` and use `resume('automatic')` inside the persisted reconnect deadline, and replay committed journal envelopes after observer disconnects. Manual Resume uses `resume('manual')`; report media loss with the originating provider epoch. Use `beginGeneration` for subsequent browser output on the same attachment, and `advancePlayback` to extend its issued sample ceiling. Host ACK transactions use `applyVoicePlayedAck`. The host enforces retention/compaction and budgets and may close earlier than the library's fixed idle/logical caps. [Qualification and pending live checks](docs/qualification/live-voice.md) distinguish synthetic software evidence from provider/device measurements. OP-VOICE and CREW-VOICE adoption remain separate follow-ups; no live provider or acoustic performance claim is made.

Voice hosts provide a negotiated `captureRate` (16 kHz cascade or 24 kHz relay) and pass the originating fence, renderer identity/lease and media epoch with each `session.capture` frame. Controls use `state.controlVersion`; audio and ACK updates do not invalidate it. A session creates one `VoiceHostClock` and supplies it through the required `VoiceStrategy.connect(context)` argument, together with the provider epoch and fence. Standalone Realtime callers must explicitly construct and pass a host clock. Shared playback/ACK helpers accept checked `HostTimestamp` values; `hostTimestamp` validates numeric storage values. Journal implementations must implement non-retrying `withFence`: serialize the live-lease check and synchronous writer invocation with lease acquisition, pass the current read-only `VoiceState` into the writer, then release the lock before awaiting the returned work. Realtime hosts also implement `transactGuarded(fence, reduce, admit)`: retry only the pure reduction, then run the synchronous admission guard once immediately before committing state and envelopes under that same fence. A refused guard commits neither. Every Realtime attachment qualifies both boundaries, including hosts without response preparation. Transport `send` must admit the write synchronously; any returned promise reports completion only. A transport must not queue admission for a later asynchronous entry. A deadline marks an ambiguous write unknown; it cannot undo bytes already written.

Delegation `execute` returns an explicit `VoiceTaskOutcome`. Native pending work remains pending; use `settleTask` after authoritative completion. For Realtime recovery, the host commits a strictly newer provider epoch under the live fence, retires the old conversation and restores waiting-input context, then calls `replaceRealtimeEpoch` in its `reconcile` hook. Replacement requires the proof epoch to equal that committed epoch; it does not wait for old transport close. Unknown prior response receipts remain available for inspection. During interruption, the session command waits up to two seconds for truncate acknowledgements while provider event processing remains active. Response promotion stays barred until the requested finish has exact truncation and response-terminal evidence. Pass the interrupt command operationId to `connection.finishInterrupt(interruptionId)`. Its two-second timeout retains the finish request and barrier; late matching evidence can complete it without replaying the host control. Completion atomically retires the playback generations captured by clear before releasing the provider barrier. If evidence never arrives, authoritative epoch replacement is the recovery action. The original unknown control receipt remains historical evidence. Next-turn preparation or creation failures reported through `onGap` do not undo a completed interruption. Never resend an unknown truncate or task write.

`prepareResponse(inputId, responseRef, scope)` has a two-second preparation window. Pass its scope to `bridge.grant(input, scope)` and `insertGrantContext(requestRef, context, scope)`; both check expiry at their write boundaries. The scope is a frozen, process-bound capability with a unique attempt ID. The bridge checks its exact object identity, journal wrapper, fence, session, provider epoch and owner incarnation; copying its fields or routing functions does not copy authority. Scoped grants and context intents use the guarded commit boundary, including when the expiry timer has not fired. The scope closes when the callback ends or expires, and failed preparation revokes its unused grants. Preparation uses monotonic elapsed time and never resumes after restart. Clear preserves a pending attempt and its original deadline: scoped journal grants can commit while interrupted, and context writes park behind the barrier. Finish continues that same callback; successful preparation reuses its process/epoch proof until create invocation, independently of the completed callback deadline. Expiry rejects an uninvoked parked context with effect none. The separate two-second `response.created` acknowledgement window starts at fenced transport admission after preparation succeeds. Persisted provider deadlines use UTC advanced by monotonic elapsed time, so wall-clock rollback cannot extend a running grace period. Shared host timestamps keep the host session clock domain.

Browser `onCapture` offsets count admitted, resampled PCM at `inputRate`. Overflow ranges with domain `device-capture` count every attached microphone quantum, including muted and playback-suppressed quanta, at `deviceRate`; they are not resampled capture offsets. Overflow fences capture until a new media attachment resets both cursors.

Deepgram STT/cascade constructors require `captureStartSample` and prior `confirmedRanges` from the host journal. Persist confirmed/candidate capture ranges before admission and restore them on replacement; `stt.confirmedRanges()` provides the bounded window ledger. Overlapping windows produce a gap. An uncertain Nova timeout candidate requires explicit host confirmation.

Aura notifications require the originating socket epoch on `receive`/`drained`; retain only the sink returned by `beginGroup`. Interruption is orchestrated through the session command.

Realtime uses server VAD to commit spoken input automatically; its manual `commit-input` capability is unavailable. Input transcription defaults to `gpt-4o-mini-transcribe`; `transcriptionModel` can select `gpt-4o-transcribe`.

A Realtime request that expires while waiting for journal progress closes the adapter and emits `realtime-request-timeout-replace-epoch`; retire the old conversation and replace its epoch before sending more work. The expired command cannot later acquire a writer permit. Tool callbacks, preparation and interruption finish retain their own deadlines. Audio overflow records an unknown response durably and cancels it; its matching terminal receipt resolves that gate. Unrelated active frames cannot reopen admission. Input policy callbacks may finish in any order, but admission follows provider commit order. Completion narration is queued only after its context transport write completes successfully, and a quiet boundary excludes an active interruption.

Realtime function-output delivery enables its continuation only after `conversation.item.added`, `conversation.item.created`, or explicit `reconcileFunctionOutput({ callId, delivered: true })` evidence. `nextRetry` uses the persisted attempt and the optional injected `recoveryJitter`; the shared `voiceDefaults` controls library caps.

Realtime `clear(interruptionId)` returns an immutable `VoiceInterruptPlan`. Its captured retirement IDs include drained generations; its deduplicated truncate targets include only unheard provider tails. The session uses those targets and rereads durable ACK high-water before each truncate; the Realtime adapter atomically retires only the captured generations when finishing. Providers with `finishInterrupt` own durable retirement; the session fences clear/truncate and retires playback for direct providers, including providers that return a plan. For a void-returning provider, the session retires its original captured set. Direct Realtime callers must use the returned targets; out-of-plan truncation and changed frozen cutoffs are rejected. Standalone truncation without a confirmed interrupt plan is unavailable. Repeating or replaying an interrupt ID returns its original plan without capturing or stopping later playback; a fresh ID supersedes a pending interruption and retains its unresolved targets. Providers such as Deepgram may still return void.

Realtime `onTool` receives an opaque live `eligibility` object. Pass the original call to `bridge.invoke`; fresh task admission requires both that exact capability and the durable completed-response permit. The bridge extracts eligibility before copying the serializable call fields. A consumed `operationRef` remains inspectable under its grant authorization after an epoch change and never starts another task. Keep the same journal wrapper object in session, adapter and bridge.

Provider snapshots use checked internal schema 2. They retain response identities, provider UTC deadlines, interrupt membership and historical evidence, and exclude elapsed origins, live capabilities, prepared proofs and handles. A new adapter incarnation reports in-flight response work as unknown; it never resumes preparation or resends an unknown create. Schema 1 is rejected: retire that conversation and open a fresh logical session, preserving task/operation and heard evidence. `replaceRealtimeEpoch` runs an offline bounded event queue after the provider-neutral host commits epoch advancement, authoritative conversation retirement and context restoration. Acquire a higher fence first when taking over a lost owner.

A host that loses a commit notification reports `VoiceJournalNotificationLostError`; scoped admission reads back its existing grant/context/call receipt before deciding the outcome. Ordinary storage failure closes positive authority and requires reconciliation. `VoiceAdmissionError` denotes known admission refusal and `VoiceLeaseLostError` denotes lost ownership. Guards and writers receive deeply read-only `VoiceReadState`; guards must never mutate a candidate or run user/provider work. The test journal freezes these snapshots and releases its fence before awaiting writer completion.

Sideband output-buffer ownership survives `response.done`. An active or unknown captured buffer requires `output_audio_buffer.cleared` with its exact response identity; send completion and a later `output_audio_buffer.stopped` do not satisfy an already pending clear. A buffer positively drained before clear requires no new receipt. Superseding host interrupt IDs share one unresolved clear per owner. Missing receipts time out with output fenced and require authoritative epoch replacement. These receipt paths are fixture-qualified; sideband control-socket delivery is not live-qualified.

Queued provider adapters recheck the optional `capture(pcm, admission)` callback at physical PCM entry. When `admission.enter` is supplied, each queued physical PCM write must run inside it; it checks current ownership, provider epoch, media and listening state under the host fence. VoiceSession supplies revocable capture authority: Mute, media replacement and retirement invalidate queued frames. Custom queued adapters must honor the callback; Realtime additionally checks the current fenced media/listening state, and Deepgram also fences every cadence write and buffered finalization tail, including lease takeover and half-duplex playback changes.

Realtime `reconcileResponse` requires an explicit `not-created`, `active` or `settled` outcome; `active` also requires the exact response ID. Active proof retires the create deadline, while durable cancel intent survives an unknown outcome and cancels late creation. Only errors for the current response can fence its lane. Public replay includes `voice.operation` intent and observed notices for provider operations; detailed receipts remain internal. Proven pre-invocation refusal leaves `effect: 'none'` and permits retry with fresh correlation. For cancel/buffer-clear retries, issue a fresh interrupt ID; replaying an old clear remains a plan lookup. Frozen truncate cutoffs remain unchanged on retry. Invoked or uncertain writes still require evidence rather than replay. `finishInterrupt` rejects storage, lease, admission and deadline failures and retains the evidence barrier. Unknown or unfinished superseded IDs reject; only a completed historical receipt can replay successfully.

Realtime preserves the ingress safety generation across journal retries, so cancel suppresses previously queued audio and scoped context. Renderer stop discards the sink and retires all its audio credit. Report consumed bytes with `drained(bytes)` only for audio published since the most recent stop; discard pending drain notifications when stopping the sink. Input policy decisions and required deletion acknowledgements block promotion and completion narration. Reconciliation cannot contradict an already observed response identity. Invalid scoped or completion context is rejected before durable intent. Refused scoped context can retry with unchanged text while its scope is live; unknown completion context returns false on replay and a correlated provider error cannot be overwritten by transport completion.
