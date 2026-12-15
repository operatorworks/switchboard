# 04 — Deepgram STT → Switchboard agent → Aura

Work package V4. Prerequisites: V2 lifecycle/ACKs and V3 driver/scheduler; V1 source gate for protocol details. Proposed new `src/voice/deepgram/{index,stt,aura,cascade}.ts` under proposed `src/voice/`, exported only through `/voice/deepgram`. Host supplies credential/transport factories; reject account keys in provider URLs/query strings and keep credentials only in the injected header factory (or separately source-verified auth mechanism). Never log credential-bearing URLs/subprotocols. no server routes or credential storage in Switchboard. Prefer injected transports so account keys never reach the browser and provider SDKs do not become mandatory dependencies. Do not assume Node global WebSocket supports arbitrary Authorization headers; validate transport needs before choosing an exact optional peer.

## STT and confirmed turns

Default conversational detector: explicitly configured Flux, confirmed `EndOfTurn` only; no eager dispatch. Correlate TurnInfo sequence/turn/audio windows to absolute capture samples across STT epochs. `Update` replaces interim draft state. `StartOfTurn` can request speech interruption under V2 policy without creating a final user turn. Aggregate capture frames for the documented model cadence, separately from renderer clocks.

Provide explicit Nova-3 mode for configured transcription/language needs within the same STT port: accumulate `is_final` segments; commit on verified `speech_final`/configured utterance boundary, not every final segment. Keep provider-specific detector events inside the adapter. Manual finalize waits boundedly; timeout surfaces confirmed text and finalization uncertainty, with explicit host/user confirmation before uncertain input dispatch. Flux/Nova boundary duplicates converge on one durable input-turn identity.

Transient STT failure reconnects automatically using V2 rules. Preserve confirmed turns and only a bounded uncommitted tail. Prove overlap dedup by capture windows or emit a gap; do not dedup legitimate repeated words merely because strings match. Rotate sockets at a quiet boundary according to verified lifetime. No multi-minute audio replay after reconnect.

## Aura incremental synthesis

The scheduler concept is `submitText`; the verified current Aura wire control is `Speak`, not the `Text` spelling in the supplied research. Encode according to the [current protocol reference](https://developers.deepgram.com/reference/text-to-speech/speak-streaming). Do not modify the reference input to conceal this correction.

Use explicit Aura model/voice and verified raw PCM16 24 kHz output on `/v1/speak`. Send stable clauses as Speak before agent completion. Track character budgets by provider-documented units, per-payload and rolling-window limits. Split only at safe text boundaries. Speak admission pauses with visible pressure when budget exhausted; pending spoken text has a hard byte/age ceiling and may become explicitly omitted rather than silently delaying minutes of speech.

Track Flush tokens over the verified rolling window, reserve turn-completion capacity and coalesce short clauses. A budgeted early Flush may start the first short clause; continuous Speak writes need not each Flush. When no completion slot is available, return explicit throttled/omitted speech status before the agent completes, rather than deferring all speech to a final Flush; never exceed the provider limit or open extra sockets to evade it. Default source constraints are in V1; no invented minimum five-second spacing. Preserve `Flushed` sequence correlation as provider processing evidence only.

On interrupt send Clear, discard local queues and await Cleared within a bound. Block new Speak until the boundary is safe. Because Aura binary audio may not label every generation, bind it to the current TTS epoch and outstanding synthesis boundary; ambiguity/timeout replaces the connection before new speech. Do not relabel late bytes as a new generation or Flush text selected for discard. Reconnect does not rerun the agent.

## Attributing audio to heard text

Do not assume a Speak write or network binary chunk defines an aligned speech span. Start with conservative provider-processing boundaries and a FIFO submitted-span ledger; only promote span attribution after fixture protocol invariants and later live qualification establish it. Serial Flush-delimited groups may provide coarser alignment within the rate budget; record group mapping only when verified. Otherwise the canonical transcript says rendered duration/unknown exact words, while generated captions stay visible. A sample ACK without text alignment still proves audio offset, not exact words.

## Acceptance and tests

Script fake Flux/Nova events to exercise interim replacement, confirmed-turn dedup, endpoint/finalize race, dropped-tail gaps and first-word preservation. Script Aura Speak/audio/Flushed/Cleared and delayed binary events; fake clock includes a held-open agent with exhausted Flush budget that emits visible omission/throttling before completion and never bundles the delayed answer into one post-completion Flush. It exercises sustained short turns, limit exhaustion, malformed frames, provider errors, idle rotation and cancellation timeout. Gate the agent stream after its first clause and prove audio reaches a fake renderer and ACKs before run completion.

V6 commands prove deterministic scheduling and import isolation. Explicitly authorized later real-Aura qualification must prove useful partial-output first audio at sustainable limits. If it fails, keep the required Aura implementation and record the blocked live capability; evaluate Flux TTS/other TTS only as separately approved scope. Do not silently substitute another backend for the required Aura strategy. Report stage-specific costs/usage separately from text-agent tokens. Raw provider content/credentials are absent from default telemetry.
