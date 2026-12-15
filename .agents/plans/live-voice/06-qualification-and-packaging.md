# 06 — Deterministic qualification, packaging and measured claims

Work package V6. Prerequisites: V2 contract/fake host, then V3–V5 as each component is introduced. Add tests with each behavior; this file defines the integrated gate. No tests, providers or native engines have been run as part of planning.

## Exact change surfaces

Proposed new `src/testkit/voice.ts` and voice fixture types beneath existing `src/testkit/`; export controlled scenarios from existing `src/testkit/index.ts` without loading providers/AG-UI. Proposed `tests/voice/*.test.mjs`, typed compile consumers in existing test directories, proposed `tests/qualification/voice.consumer.mjs` and synthetic fixtures under proposed `tests/voice/fixtures/`. Extend existing `scripts/verify-package.mjs` to copy/run installed voice consumers and root/browser import probes. Extend existing `tests/baseline/mapping.test.mjs` and AG-UI tests where correlation changes; retain non-voice behavior. Update `package.json`, existing `tsconfig.json`, adapter configs only where required, README/reference/boundaries and proposed `docs/qualification/live-voice.md`. Mark provider capabilities unqualified until evidence exists.

The current root tsconfig includes Node types and only ES2022 lib. Exclude proposed `src/voice/browser/**` from root tsconfig inclusion and add proposed root `tsconfig.browser.json` with ES2022 + DOM libs, `types: []`, dedicated output and explicit AudioWorklet global declarations if standard libs lack them. Wire browser check/build into package scripts and verify-package. Add an explicit `./voice/browser` package export pointing to that project's output and a standalone `./voice/browser/worklet` asset subpath. Root src/index.ts and src/voice/index.ts must not import/re-export runtime browser files; root exclude alone cannot prevent an included barrel from pulling them back into compilation. Switchboard owns one framework-free worklet/capture/resampler/ACK implementation plus fake-message-port tests; OpenPane wires it into UI rather than writing another renderer. Browser runtime import isolation and browser-target type checking are separate requirements; Node-compiled declarations alone are insufficient. Prefer injected raw provider WebSocket transports to mandatory SDK dependencies. If an SDK proves necessary, exact-pin it as an optional peer behind its provider export and test missing-peer imports. Do not pull provider/AG-UI/browser modules into `src/index.ts` transitively.

## Fixtures and behavioral matrix

Generate deterministic mono PCM16 silence, impulse, ramp and two-tone signals with fixed sample rates/lengths and SHA-256 manifests. Add echo-shaped mixtures and timestamps to exercise routing/scheduling. They are synthetic signal fixtures, not speech recognized by an actual model. Pair them with scripted STT/TTS/Realtime frames and fixed text captions. Use fake monotonic time, seeded jitter and explicit callback release gates instead of wall-clock sleeps. Retain no real user audio or provider payloads.

| Case | Observable oracle |
| --- | --- |
| Partial generation | Agent fixture emits safe clause, then waits on a gate; fake Aura returns PCM and renderer ACKs before agent completion is released. Final-only drivers report final-only capability. |
| Text safety/revision | Snapshot `a`→`ab` contributes only suffix; non-extension triggers revision/fence. Incomplete Markdown/code/arguments/reasoning/redacted ranges never reach synthesis. Late model validation failure leaves already-played prose marked provisional/failed, never retroactively unplayed. |
| Provider pacing | Fake rolling windows enforce configured Speak/character/Flush limits, including many short replies; reserve end-turn flush capacity, bound waiting text and expose throttling. Clear does not consume a completion Flush. |
| Turn acceptance | Multiple final segments, duplicate confirmed boundary, manual finalization and timeout produce at most one durable input-turn intent; interim/eager text causes zero dispatch. |
| Playback ledger | Duplicate/out-of-order/over-issued/negative/fractional ACKs reject or deduplicate as specified; cumulative sample offset advances only within the issued generation. Scheduled/received/drained-at-provider audio never becomes sample-rendered evidence. |
| Interruption | Local sink stops immediately; stale audio after fencing is discarded; ambiguous Aura Clear forces new socket. Realtime truncation is based on the acknowledged offset/item, not total generated duration. |
| Heard transcript | Completed attributable spans appear once; unaligned/partial spans remain visibly uncertain; lost final ACK never expands the heard prefix or silently replays output. Generated output remains independently visible. |
| Audio bounds | Every queue, transport buffer and scheduled render queue stays within byte/duration limits under stalled consumer; overload emits a gap or stops admission rather than silently dropping speech. |
| Recovery | Event-only drop creates no provider/agent restart; media/provider drop changes appropriate epoch and reconciles before ready. Grace/attempt exhaustion terminates automatic retry. Explicit finish/revocation cancels pending retry timers. |
| Ownership/races | Two tabs, two hosts or reconnect callbacks contend on compare-and-set lease; only current fence dispatches or plays. Serialized host reconstruction after interruption does not redispatch unknown work. |
| Tool bridge | Partial/malformed arguments, cancelled response, unauthorized target and changed payload cause no dispatch. Lost result delivery retries delivery only; unchanged operation identity returns stored receipt/result. Native approvals retain exact pending targets and batch consumption. |
| AG-UI | Lifecycle closes streams before terminals, revisions use snapshots after segment settlement on an active orchestration source, replay yields identical reducer state, and STT seconds/TTS characters never become token usage. |
| Isolation | Packed root/testkit work without provider/AG-UI peers; browser entry loads without Node/native SDK; provider-specific import failure does not break unrelated entries. |

Package the worklet as a standalone browser asset with an explicit proposed worklet export URL/subpath. It contains no bare imports/Node specifiers; verify tarball inclusion and OP3 bundler asset resolution before audioWorklet.addModule. Add fixtures for late retired-generation ACKs, text-only-driver caption ownership, unchanged generated content after heard revision, delegation-context grant delivery/revocation, compaction mid-stream, silent-open-mic deadlines, rejected provider input deletion, completion during idle close and no automatic re-narration on new epoch.

Record runner output listing new voice scenario files and counts for both npm test and installed-package verification; prove unsafe negative fixtures fail through the same discovered runner path. Add a 30 s faster-than-realtime generated reply fixture proving paced client queues stay ≤2 s with separately bounded host audio, and a 45 min ACK-volume/journal-cap/compaction workload. Add latency-summary fixtures respecting clock domains/uncertainty and a default telemetry redaction fixture that rejects transcript/audio/credential content. Add idle/logical-cap during a held-open task, one queued turn plus overflow, utterance-cap uncertainty, half-duplex zero provider capture with one manual interruption, explicit mapped capture/output domains, and independent ACK-store versus operation-store faults. Add an opaque-effect driver fixture that must receive zero native interrupt calls on spoken barge-in.

Add negative fixtures that treat transport send as hearing, resend unknown effects or relabel old-epoch audio. Each must fail the corresponding scenario, proving the assertions catch unsafe implementations. Host fixtures need serializable state and atomic-store fault injection. Interleave ACKs with unrelated provider/task revisions and require durable high-water progress without caller retry storms. Cover Realtime committed input with delayed/missing ASR and no tool, new provider call IDs missing recovery references, and every journal commit/notification/compaction crash boundary. Fake reconstruction proves contract behavior; consumer database crash/transaction correctness requires target-specific tests in OP2/CR2.

## Verification commands for future implementation

Run with Node `>=24.22.3 <25` and npm 11.19.1, after installing the existing lockfile dependencies in the implementation environment:

```sh
npm run check
npm run build
npm run lint
npm test
npm run verify:package
npm run verify:agui
```

These are current package scripts. `npm test` already discovers `tests/**/*.test.mjs`, so proposed `tests/voice/*.test.mjs` runs there under the native SDK tripwire. Explicitly extend `scripts/verify-package.mjs` to discover/copy/run `tests/qualification/voice.consumer.mjs` and controlled installed voice fixtures. Keep these tests out of native-isolated/live-baseline/codex-guarded paths. Include forward-only playing→terminal ACK races, stale snapshot CAS retries, missing tool eligibility timeout, intentional-close cancelling reconnect, and one-active/one-waiting overflow in each lane. Wire new voice tests into those exact controlled paths; do not claim a command covers voice before the new tests are discovered by it. Existing `npm test` uses the native SDK tripwire. Keep provider/network fakes hermetic and reject accidental network access. Run a proposed dedicated controlled browser test command added in OP3 from that repository's actual framework; its name is not yet established. Do not run `test:native-isolated`, `test:live-baseline`, `test:codex-guarded`, or live voice probes without explicit authorization. Do not run any local model inference.

## Qualification and telemetry gates

Synthetic tests qualify ordering, limits, schemas and recovery logic. They cannot prove Aura's real first-audio buffering, acoustic AEC, exact word alignment, account model availability or physical human hearing. Production capability records distinguish documented, fixture-qualified, device-qualified and live-provider-qualified evidence.

Future live runs require explicit authorization naming provider/model, workload, budget and maximum duration. Before such a run, verify source schema/limits and stop controls, record authorization provenance, and isolate secrets from logs. No live run is implicitly approved by this plan or by a remote planning-panel subscription call.

Every span and voice.usage row carries logical session, input turn where applicable, generation where applicable, provider epoch, clock domain and evidence quality; omit inapplicable IDs explicitly rather than guessing.

Record monotonic spans: capture speech end, detector boundary, transcript final, intent/acceptance, first text, stable clause, TTS submit/first byte, first rendered sample, final played ACK. Report p50/p95 by strategy/model/agent/device/network, split startup from subsequent turns and provider work from delegated tasks. Count false interruptions, clipped first syllables, explicit gaps, repeated speech, retry exhaustion, queue pressure, uncertain effects and stage cost. Use metadata-only telemetry by default; retain STT seconds, TTS submitted characters and voice duration with their own unit/scope/finality. Never sum repeated cumulative usage snapshots.

Hard acceptance: no duplicate library dispatch for the same admitted operation under the qualified host contract and no blind retry of unknown outcomes, no old-generation playback, bounded memory, deterministic recovery, and actual partial-output speech path. Proposed device qualification target: p95 local interrupt-to-silence below 150 ms. Proposed fast-agent end-of-speech→first-render target around 1.5 s is aspirational until measured, never a guarantee for coding agents. A failed live Aura streaming gate blocks a live-qualified cascade claim; do not hide it by slicing a completed answer or silently replacing Aura.


## Standard bounded live qualification on the DGX Spark

The owner's 2026-12-12 follow-up authorizes the small Deepgram STT/Aura and OpenAI
Realtime run recorded in `docs/qualification/live-voice.md`; it supersedes the
historical planning-only authorization above for this follow-up. No consumer
changes, PR operations, local inference, fable or astra are authorized here.
Keep `.agents/research/` untracked.

After changes to voice protocols or release qualification, schedule an explicitly
authorized Spark provider check alongside the deterministic/package gates:

1. Read `tests/live/README.md`; confirm bounded workload and authorization. Use
   process `DEEPGRAM_API_KEY` / `OPENAI_API_KEY` only. Never read another app's
   credentials, print their values, or retain headers/client secrets/token URLs.
2. Run the existing offline gates sequentially (`check`, `build`, `lint`, `test`,
   `verify:package`, `verify:agui`); package verification rebuilds `dist`.
3. Run `npm run test:live:voice` without opt-in to verify two skips, then
   `SWITCHBOARD_LIVE_VOICE=1 npm run test:live:voice` for one short cascade turn
   and one Realtime tool/audio exchange. No automatic retries, load tests or
   local inference. Stop at first repeated failure. If one provider is blocked,
   recheck only the other with the documented test-name filter.
4. Record date, Spark machine, exact models, client clock definitions, latency,
   chunk counts, Clear evidence level, tool acknowledgement and pass/fail in the
   qualification document. Missing keys must be named; rejected keys/account
   failures must remain blocked, never weakened assertions or silent fallbacks.
5. Fix demonstrated library bugs with offline regression coverage, repeat the
   affected gates, inspect new files/diffs for key-like strings, and verify exact
   process key values are absent from files/logs without printing them. Commit
   only reviewed metadata summaries, no raw provider audio or sensitive payloads.

2026-12-12 outcome: Deepgram cascade passed (Nova final 57 ms; Aura first reply
byte 69 ms; 11 chunks). OpenAI key was present but rejected (HTTP 401), and
Realtime stopped after two failed connections. Its real tool round trip remains
pending. The schema recheck found a missing `conversation.item.added` tool-result
acknowledgement; it was fixed with an offline regression, not live-qualified.
Browser/device/AEC/echo,
WebRTC/sideband, SIP/telephony, GPT-Live, acoustic interruption, multi-turn
percentiles and downstream OP/CREW deployment qualification remain separate gates.
