Blockers remain. Four plan contradictions would implement the wrong admission, playback, caption, or topology behavior. Aura wire spelling and opaque-effect policy are consistent with the evidence and need no change.

## Requirements

The plan covers a breaking, flag-free `VoiceSession` for cascade (Flux/Nova, any text agent, Aura) and Realtime `gpt-realtime-2.1`, with partial-output speech, reconnect, echo/barge-in, played-audio ACKs, a `run_agent` bridge, AG-UI for OpenPane and Crew, synthetic fixtures, all ten research questions, and named OP/CR follow-ups. Library work does not wait on consumer issues. No IaC.

## Blockers

**1. Heard snapshot erases generated captions** — `05-realtime-tools-and-agui.md` (caption row, snapshot paragraph, “exact one top-level assistant text” test). Evidence: a `MESSAGES_SNAPSHOT` replaces the whole projected conversation, and that test allows one assistant TEXT. The same file also says a heard snapshot must preserve full task output, and file 02 keeps generated captions separate from heard spans. Failure mode: the heard snapshot shortens the only assistant TEXT to played words, or a second TEXT is added and the one-text test fails. Correction: keep one assistant TEXT body as the full generated transcript; store heard coverage only as `voice.speech` range metadata; heard snapshots may update that metadata and user turns and must leave the generated TEXT body unchanged.

**2. Long-task quiet boundary is inverted** — `05-realtime-tools-and-agui.md` (long-work paragraph). The boundary is written “no active user speech, committed input awaiting response or active response.” Failure mode: the completion item and its `response.create` are injected while a response is active or an input is waiting, racing the single response lane. Correction: wait until there is no active user speech, no committed input awaiting a response, and no active response; then send one deduplicated completion item and at most one follow-up response.

**3. Fenced generation drops the final ACK** — `02-session-media-and-recovery.md` (`mergePlayedAck` versus “Preserve final renderer ACK”). Merge is allowed only for the current lease/generation, while interrupt advances the generation and stops playout before the renderer’s last ACK. Failure mode: the terminal offset for the stopped generation is rejected, so the transcript stays uncertain and Realtime `audio_end_ms` is computed from an older offset. Correction: a current lease may still monotonically merge ACKs for a fenced generation until a terminal stopped/drained ACK or a bounded miss. Reject stale leases. A newer generation does not close the prior generation’s ledger.

**4. OpenPane restores deferred Realtime credentials** — `07-consumer-stacks.md` OP2 versus `05-realtime-tools-and-agui.md`. OP2 gives the host “client-secret brokerage.” File 05 defers ephemeral-secret brokerage, uses host-brokered SDP plus server-side `call_id` sideband, and keeps account keys server-side because those secrets can open another connection and override settings. Failure mode: the browser holds a provider credential and can emit tool traffic outside the journaled `run_agent` path. Correction: OP2 owns server-held provider credentials, brokered SDP, and server-side call-ID sideband only.

## Improvements

**Realtime admission** — `05-realtime-tools-and-agui.md`. “Durably accepts it before journaling/sending `response.create`” can send or record acceptance outside the journal. Commit the accepted input item and the response-create intent, then send `response.create`. Reconcile a lost acknowledgement against that intent.

**Overflow scope** — `02-session-media-and-recovery.md`. The one-waiting-turn cap sits in the interrupt paragraph and applies while a native segment settles. Use the same cap for steady-state cascade turns and Realtime response intents: one active execution, one waiting confirmed input, further confirmed inputs visibly rejected and undispatched. Keep the rejected turn’s text available for an explicit resubmit.

**Tool eligibility hold** — `05-realtime-tools-and-agui.md`. The hold has no deadline, so a missing call status stalls the serialized response lane. Expire into the existing ambiguous path: no dispatch, one durable unknown receipt, and one completed provider call.

**ACK status** — `02-session-media-and-recovery.md`. “Conflicting status rejects” can drop a later stopped ACK after a concurrent playing ACK. Treat status as forward-only per generation (`playing`, then `drained` or `stopped`). Reject identity mismatches and offset regressions. File 06’s interleaved-ACK fixture should include a playing ACK concurrent with a higher terminal ACK.

**Journal snapshot** — `02-session-media-and-recovery.md` and `05-realtime-tools-and-agui.md`. An ACK compare-and-set retry that rewrites a full conversation snapshot from the first read will clobber a transcript commit that landed in between. The ACK transaction updates that generation’s high-water and appends a deterministic playback observation. The materializer alone builds `MESSAGES_SNAPSHOT` from committed journal state. `createRunBaseline` stays suffix-only.

**Timers and half-duplex** — `02-session-media-and-recovery.md`. The 250 ms–5 s, 8-attempt, 30 s math fits, and the 5 min idle / 45 min cap correctly preserve tasks. Say that idle, the logical-session cap, and Finish move sockets to `closed` and cancel backoff; media-loss retry applies only to unexpected transport loss. Resume inside 45 min is explicit. On half-duplex, the 500 ms ring stays local while output is scheduled and becomes provider input only after the interrupt fence. That matches the file 06 zero-provider-capture fixture and avoids Landr’s fixed discard.

**Browser build and ACK owner** — `06-qualification-and-packaging.md`, `07-consumer-stacks.md`. The worklet produces sample ACKs; `authorityRepo` is the only durable high-water. Through Crew, OpenPane forwards ACKs and does not journal them. Add an explicit `./voice/browser` export from the browser tsconfig output, and keep `src/index.ts` and `src/voice/index.ts` from importing it. A root `exclude` does not cover files imported by an included barrel.

**Consumer pins** — `07-consumer-stacks.md` OP1/CR1. Repinning every alias together is right. Record one upstream commit for the core, Pi, and Claude tarballs and reject a mixed pin set. Contract-only pins remain scaffolding, not adoption evidence.

## Clear

Aura’s wire control is `Speak`, with `Flush`/`Flushed` and `Clear`/`Cleared`, matching the current speak-streaming reference. The 2,000-character payload, 2,400 characters/minute, 20 flushes/60 s, and 60-minute socket limits are constraints to reverify, not a five-second spacing rule. Opaque drivers get speech stop only; spoken barge-in sends zero native interrupts, and explicit task-cancel stays separate.
