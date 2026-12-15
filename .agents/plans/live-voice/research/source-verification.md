# Read-only source verification

Repository HEAD remains 55e04a1d255ce4d5acf6302a900f57e0bb718b70; supplied reference hashes unchanged. Initial browsing on 2026-12-11 continued after UTC midnight on 2026-12-12. No provider connection, model inference, source edit or implementation test was run.

## Provider correction discovered during refinement

The supplied research uses “Text” for Aura text controls. Current official [Aura protocol reference](https://developers.deepgram.com/reference/text-to-speech/speak-streaming) specifies a text submission with wire discriminator `Speak`, followed by Flush/Clear/Close controls. The guide agrees. Preserve `submitText` as conceptual scheduler terminology, but encode/decode the verified wire event. This corrects protocol detail; it changes no outcome, selection criterion, architecture, application context, compatibility or rollout constraint. Proposal selection remains valid. Fold the correction into the selected plan and include it in all-seat focused follow-up.

[Aura streaming guide](https://developers.deepgram.com/docs/streaming-text-to-speech) verifies 2000 characters/input, 2400/minute, 20 Flush/60 s and 60-minute active socket limit. [Flush](https://developers.deepgram.com/docs/tts-ws-flush) does not establish a minimum five-second spacing. [Clear](https://developers.deepgram.com/docs/tts-ws-clear) discards provider buffers but does not retract already-delivered audio. Limits are not measured account performance.

[Realtime WebRTC](https://developers.openai.com/api/docs/guides/voice-webrtc?voice-api=realtime) has separate GPT-Live and Realtime sections. The Realtime section uses `/v1/realtime/calls`, SDP and server model config. [Realtime server controls](https://developers.openai.com/api/docs/guides/voice-server-controls?voice-api=realtime) identifies call ID from Location and sideband `wss://api.openai.com/v1/realtime?call_id=…`. It does not prove lossless event replay, exact device playout or universal reattachment. [Realtime lifecycle](https://developers.openai.com/api/docs/guides/realtime-conversations), [2.1 model](https://developers.openai.com/api/docs/models/gpt-realtime-2.1) and [GPT-Live](https://developers.openai.com/api/docs/guides/live) preserve the two distinct required/later strategies.

[Flux migration](https://developers.deepgram.com/docs/flux/nova-3-migration) confirms integrated turn events and recommended 80 ms mono chunks. Its vendor-stage latency is not a Switchboard end-to-end result.

## Additional repository verification

`adapters/pi-host/src/contract.ts:45–56` defines `PiHostModelEvent` and injected `PiHostModelStream`; the attempted types.ts lookup found no file and is not a plan reference. `route.ts` defines transport. `runtime.ts:278–284` collects the whole injected iterable. `src/adapters/opencode/index.ts:587–588` observes text deltas, so a proposal assuming OpenCode final-only without evidence is rejected. Lack of tools/resume does not prevent that driver from yielding text.

`src/core/events.ts:1` imports node:events. Browser utilities must not import it at runtime. `tests/support/native-sdk-tripwire.mjs` denies native SDK loads in npm test. `scripts/verify-package.mjs` checks exports, copies controlled installed consumers and enforces root peer isolation. Existing package scripts and root browser-type limitations were verified directly. These are source inspections, not tests run.

Connected GitHub search `org:operatorworks switchboard` reproduced OpenPane pins/Node-only host and Crew vendoring evidence. Narrow path-only search queries returned no results, so they establish no additional file-content facts. Consumer code locations beyond search excerpts retain the supplied research provenance and require reinspection at execution.

Additional caller check during focused closure: `src/agui/internal.ts:125–143` defines NativeRef(scope,id), and identity serializes sourceKey into public IDs. Host full-conversation snapshots must preserve already encoded public IDs; routing them through another source's encodeMessages would re-key them. 05 now makes the host canonical snapshot materializer responsible for schema-valid complete snapshots, retaining per-source text ownership. This is an implementation-detail correction within the selected host-projection boundary.
