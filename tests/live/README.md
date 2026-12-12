# Paid voice qualification on the DGX Spark

Owner authorization must name the providers and bounded workload before enabling
these tests. Use Node 24.22.3 and npm 11.19.1. Build first; this harness imports
built Switchboard entries and uses the deterministic journal/agent/tool testkit.

```sh
npm run build
npm run test:live:voice                         # two skips; zero network
SWITCHBOARD_LIVE_VOICE=1 npm run test:live:voice # one turn per strategy
```

Use only `DEEPGRAM_API_KEY` and `OPENAI_API_KEY` from the process environment.
Never source another application's credentials or pass keys on the command line.
Missing keys skip the affected strategy by name. Present but rejected keys fail
that strategy. Both strategies run independently; no automatic retries or model
fallbacks. Stop manual retries at the first repeated failure. Each probe has a
60-second deadline and terminates its sockets on every exit. No recordings or
provider payloads are written. Failure output contains only local stage/reason
codes, selected provider codes, HTTP/close codes and numeric metrics.

The default is `gpt-realtime-2.1`, bounded to 256 output tokens per response.
`SWITCHBOARD_REALTIME_MODEL=gpt-realtime-2.1-mini` explicitly selects the other
adapter-supported model; account availability is not assumed. Never try model
fallbacks to circumvent rejected credentials or repeat a failing workload.

After a repeated provider/account failure, recheck only the other strategy:

```sh
SWITCHBOARD_LIVE_VOICE=1 node --test --test-name-pattern=cascade tests/live/voice.mjs
```

Cascade creates at most six seconds of Aura speech in memory, resamples 24 kHz
PCM16 to 16 kHz, and paces it in 80 ms blocks through Nova-3 streaming STT. It
requires a confirmed, non-uncertain transcript matching the fixed synthetic
request, then drives partial text through `createAgentDriver` and
`createDeepgramCascade.speakAgent`. The fake agent remains active until live
reply audio arrives. It sends Clear after 200 ms, checks socket retirement and
late-byte fencing, and records whether Cleared happened to arrive. Since the
adapter closes the socket immediately, absence of Cleared is reported without
claiming its acknowledgement. This is a local barge-in control check; physical
interrupt-to-silence and provider late-byte attribution remain unqualified.

Realtime exercises `createRealtimeConnection` in relay mode. A fixed text item
requests the trivial tool. Because the adapter enables server VAD, which does not
retain silence and rejects a manual commit of an empty buffer, the probe
synthesizes the request with Deepgram Aura in memory, streams it plus trailing
silence through the relay capture path, and lets VAD commit the input turn. The
Realtime probe therefore also needs `DEEPGRAM_API_KEY`. This
qualifies relay protocol handling, not speech recognition. A host-issued grant
and `createVoiceToolBridge` admit exactly one deterministic tool execution. The
harness forces that first function call, sends its result, awaits the actual
provider output acknowledgement, then requires a completed second response with
audio and transcript deltas and no further tools. It never fabricates provider
acknowledgements. Model rejection blocks these assertions; it is not a pass.

Metrics use the client's monotonic clock. STT final latency starts after the last
paced input sample; Aura first byte starts at the first agent delta. Realtime
first audio/transcript starts before input commit and includes the tool response;
tool round trip spans receipt of an eligible call through provider acknowledgement
of the function output. These are single observations, not p50/p95, renderer,
acoustic or first-heard evidence. Audio chunk boundaries are transport-dependent.

Run offline gates sequentially: `check`, `build`, `lint`, `test`, `verify:package`,
`verify:agui`. Package verification rebuilds `dist`; concurrent build/check/package
gates can race. Copy only reviewed, metadata-only summaries into
`docs/qualification/live-voice.md`, with date, machine, exact models, failures and
pending work. Before committing, inspect all new files and diffs for key-like
strings and check exact process key values without printing them. Never retain
headers, client secrets, tokenized URLs, raw audio or sensitive transcripts.
