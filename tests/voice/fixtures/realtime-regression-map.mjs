// Source identities are data; only the referenced assertion bodies execute.
export const regressionMap = [
  {
    "source": "prior-roots.json#ack-idempotency",
    "id": "H-ack-idempotency",
    "observation": "An identical merged ACK produces no playback envelope; retry traffic cannot grow the event journal without evidence change.",
    "cases": [
      {
        "file": "tests/voice/review-regressions.test.mjs",
        "test": "ACK duplicates emit no journal rows and a late complete drain resolves missing-tail uncertainty"
      }
    ]
  },
  {
    "source": "prior-roots.json#ack-predicates",
    "id": "H-ack-predicates",
    "observation": "ACK merge names lowerTerminal, conflictingTerminal and resolvesTail once and derives uncertainty/missing-tail from them. Existing conflict and late-drain regressions pass.",
    "cases": [
      {
        "file": "tests/voice/realtime-redesign-regressions.test.mjs",
        "test": "historical shared policy, typed ledger, fresh lane and public source boundaries remain structural contracts"
      }
    ]
  },
  {
    "source": "prior-roots.json#ack-reducer",
    "id": "H-ack-reducer",
    "observation": "applyVoicePlayedAck is a public pure reducer for production journal implementations; derived listening/activity/evidence logic is not test-only.",
    "cases": [
      {
        "file": "tests/voice/realtime-redesign-regressions.test.mjs",
        "test": "historical pure ACK, bounded identity ledgers and required budgets retain their public contracts"
      }
    ]
  },
  {
    "source": "prior-roots.json#ack-rejection",
    "id": "H-ack-rejection",
    "observation": "Only authoritative VoiceLeaseLostError stops rendering on ACK rejection; malformed, expired or failed ACK merges preserve the previous register.",
    "cases": [
      {
        "file": "tests/voice/session.test.mjs",
        "test": "fenced host cannot commit, ACK faults preserve prior evidence, compaction replays committed snapshot"
      }
    ]
  },
  {
    "source": "prior-roots.json#admission-fault-barrier",
    "id": "H-admission-fault-barrier",
    "observation": "Policy failure rejects behind a durable deletion barrier. A journal failure blocks promotion and retires the connection when durability cannot establish the rejection.",
    "cases": [
      {
        "file": "tests/voice/review-regressions.test.mjs",
        "test": "admission faults reject provider input behind deletion barrier; rejected ASR never becomes public"
      }
    ]
  },
  {
    "source": "prior-roots.json#ambiguous-tool-output",
    "id": "H-ambiguous-tool-output",
    "observation": "One delivery identity per provider call. Callback failures inspect call/delivery intents; post-dispatch ambiguity cannot emit a second conflicting not-executed output.",
    "cases": [
      {
        "file": "tests/voice/review-regressions.test.mjs",
        "test": "ambiguous function-output send never produces a second no-execution result"
      }
    ]
  },
  {
    "source": "prior-roots.json#asr-reordering",
    "id": "H-asr-reordering",
    "observation": "Bounded early ASR is applied on accepted commit; rejected/deleted item transcripts never emit public revisions.",
    "cases": [
      {
        "file": "tests/voice/review-regressions.test.mjs",
        "test": "ASR arriving before commit is retained only when its input is accepted"
      }
    ]
  },
  {
    "source": "prior-roots.json#attach-deadline",
    "id": "H-attach-deadline",
    "observation": "Factory and attach waits are bounded and readiness rechecks the persisted deadlines and current fence. Late factories are closed.",
    "cases": [
      {
        "file": "tests/voice/maintainability-regressions.test.mjs",
        "test": "repeated failed automatic factories preserve original grace, attempts and epoch"
      },
      {
        "file": "tests/voice/realtime-redesign-regressions.test.mjs",
        "test": "late factories and stalled attach cannot pass persisted deadlines and failed resume stays blocked"
      }
    ]
  },
  {
    "source": "prior-roots.json#attachment-conflict",
    "id": "H-attachment-conflict",
    "observation": "Expected stale attachments throw VoiceAdmissionError without blocking or stopping a healthy current renderer.",
    "cases": [
      {
        "file": "tests/voice/regression.test.mjs",
        "test": "stale attachment rejection does not disable a valid owner and late loss cannot reopen Finish"
      }
    ]
  },
  {
    "source": "prior-roots.json#aura-coalescing",
    "id": "H-aura-coalescing",
    "observation": "Aura coalesces clauses after one early Flush and reserves final processing capacity under rolling quotas.",
    "cases": [
      {
        "file": "tests/voice/regression.test.mjs",
        "test": "Aura coalesces clauses and old bound sinks cannot write into a replacement"
      }
    ]
  },
  {
    "source": "prior-roots.json#aura-flush-settlement",
    "id": "H-aura-flush-settlement",
    "observation": "Aura group retains its settled SpeechPressure. An early Flush completing after Clear returns omitted, while accepted final processing still resolves accepted.",
    "cases": [
      {
        "file": "tests/voice/maintainability-regressions.test.mjs",
        "test": "Aura early Flush reports omission if Clear wins while its write is pending"
      }
    ]
  },
  {
    "source": "prior-roots.json#aura-groups",
    "id": "H-aura-groups",
    "observation": "Aura sinks bind immutable epoch/group identities; old sinks cannot target replacement transports, and processing boundaries gate group completion.",
    "cases": [
      {
        "file": "tests/voice/regression.test.mjs",
        "test": "Aura coalesces clauses and old bound sinks cannot write into a replacement"
      }
    ]
  },
  {
    "source": "prior-roots.json#aura-write-deadline",
    "id": "H-aura-write-deadline",
    "observation": "Speak/Flush writes and final processing waits are bounded; timeout retires the old group and closes independently of a held Clear.",
    "cases": [
      {
        "file": "tests/voice/review-regressions.test.mjs",
        "test": "Aura final Flush write deadline fences transport without waiting for a held Clear"
      }
    ]
  },
  {
    "source": "prior-roots.json#blocked-epoch",
    "id": "H-blocked-epoch",
    "observation": "Blocked recovery durably retires playback/media and advances provider epoch before replacement. Old provider facts cannot become current after resume.",
    "cases": [
      {
        "file": "tests/voice/review-regressions.test.mjs",
        "test": "provider close failures preserve durable reconnect state and stale provider events stay fenced"
      }
    ]
  },
  {
    "source": "prior-roots.json#bound-sink-only",
    "id": "H-bound-sink-only",
    "observation": "Removed the mutable Aura sink getter; callers retain only beginGroup handles bound to an immutable epoch/group.",
    "cases": [
      {
        "file": "tests/voice/realtime-redesign-regressions.test.mjs",
        "test": "historical shared policy, typed ledger, fresh lane and public source boundaries remain structural contracts"
      }
    ]
  },
  {
    "source": "prior-roots.json#browser-capture-epoch",
    "id": "H-browser-capture-epoch",
    "observation": "Capture requires attachment, carries originating media epoch, rejects old blocks before resampling and resets interpolation at attachment boundaries.",
    "cases": [
      {
        "file": "tests/voice/review-regressions.test.mjs",
        "test": "renderer acknowledges short open bursts and rejects old capture across reattachment"
      }
    ]
  },
  {
    "source": "prior-roots.json#browser-generations",
    "id": "H-browser-generations",
    "observation": "beginGeneration changes generation within an attachment; reused IDs reject. Browser and integrated renderer scenarios cover successive answers.",
    "cases": [
      {
        "file": "tests/voice/regression.test.mjs",
        "test": "browser generations share a media epoch, reject old audio and retain final retired ACKs"
      }
    ]
  },
  {
    "source": "prior-roots.json#call-disposition",
    "id": "H-call-disposition",
    "observation": "One transactional noExecution decision shares the bridge call key. Whichever disposition wins prevents the other from entering native work or returning contradictory no-effect output. The timed-out held-callback regression sees zero executions.",
    "cases": [
      {
        "file": "tests/voice/maintainability-regressions.test.mjs",
        "test": "timed-out delayed callback loses the atomic call claim and cannot dispatch later"
      }
    ]
  },
  {
    "source": "prior-roots.json#call-id-binding",
    "id": "H-call-id-binding",
    "observation": "Every successful inspect/duplicate/fresh bridge branch durably binds the provider call ID to its canonical arguments.",
    "cases": [
      {
        "file": "tests/voice/providers.test.mjs",
        "test": "grant consumption is durable: duplicate new call IDs inspect, changed payload and no-grant reject"
      }
    ]
  },
  {
    "source": "prior-roots.json#capture-bounds",
    "id": "H-capture-bounds",
    "observation": "Explicit 16/24 kHz negotiation determines capture bytes per millisecond. Bytes, count, age and writer wait are bounded independently of controls and ACKs.",
    "cases": [
      {
        "file": "tests/voice/review-regressions.test.mjs",
        "test": "capture rejects zero, old attachments, echo queued during playback and excess 16k duration"
      }
    ]
  },
  {
    "source": "prior-roots.json#capture-entry-stamp",
    "id": "H-capture-entry-stamp",
    "observation": "Mute/interrupt advance capture stamps and the fenced entry checks them immediately before invocation. Already-entered external writes cannot be undone; unknown outcomes and host writer fencing are documented rather than promising impossible zero-effect cancellation.",
    "cases": [
      {
        "file": "tests/voice/review-regressions.test.mjs",
        "test": "capture rejects zero, old attachments, echo queued during playback and excess 16k duration"
      }
    ]
  },
  {
    "source": "prior-roots.json#capture-receipt-gate",
    "id": "H-capture-receipt-gate",
    "observation": "Receipt-time eligibility runs independently of a held capture write; frames received during scheduled output cannot become eligible after drain.",
    "cases": [
      {
        "file": "tests/voice/review-regressions.test.mjs",
        "test": "capture rejects zero, old attachments, echo queued during playback and excess 16k duration"
      }
    ]
  },
  {
    "source": "prior-roots.json#capture-source",
    "id": "H-capture-source",
    "observation": "Each capture submission requires originating owner fence and renderer identity/lease/media epoch, checked before write.",
    "cases": [
      {
        "file": "tests/voice/review-regressions.test.mjs",
        "test": "capture rejects zero, old attachments, echo queued during playback and excess 16k duration"
      }
    ]
  },
  {
    "source": "prior-roots.json#capture-window-overlap",
    "id": "H-capture-window-overlap",
    "observation": "Deepgram constructors require absolute captureStartSample plus retained confirmedRanges. Confirmed windows reject overlap within/across epochs, and stale Flux sequences are ignored; no transcript-text dedup is used.",
    "cases": [
      {
        "file": "tests/voice/review-regressions.test.mjs",
        "test": "Flux overlaps are rejected by capture windows within and across provider epochs"
      }
    ]
  },
  {
    "source": "prior-roots.json#closed-tick",
    "id": "H-closed-tick",
    "observation": "Shutdown returns when already closed, so repeated deadline ticks do not append closure events.",
    "cases": [
      {
        "file": "tests/voice/regression.test.mjs",
        "test": "idle resume is manual activity and repeated closed ticks do not append state"
      }
    ]
  },
  {
    "source": "prior-roots.json#completion-origin",
    "id": "H-completion-origin",
    "observation": "Response origin separates input, tool result and completion; completion narration neither creates acceptedTurns nor calls input grant preparation.",
    "cases": [
      {
        "file": "tests/voice/regression.test.mjs",
        "test": "completion narration leaves accepted input and grant preparation unchanged"
      }
    ]
  },
  {
    "source": "prior-roots.json#control-version",
    "id": "H-control-version",
    "observation": "controlVersion is separate from global state version and is published in control/session observations; playback churn does not invalidate mute/interrupt.",
    "cases": [
      {
        "file": "tests/voice/review-regressions.test.mjs",
        "test": "control versions ignore playback churn and operation IDs cannot impersonate bridge namespaces"
      }
    ]
  },
  {
    "source": "prior-roots.json#delete-promotion",
    "id": "H-delete-promotion",
    "observation": "Deletion acknowledgement clears its durable barrier and explicitly tries promotion.",
    "cases": [
      {
        "file": "tests/voice/regression.test.mjs",
        "test": "waiting inputs and early ASR survive reconstruction; overflow waits on durable deletion"
      }
    ]
  },
  {
    "source": "prior-roots.json#durable-tool-eligibility",
    "id": "H-durable-tool-eligibility",
    "observation": "Eligibility event and deadline live in durable operation receipts. Restart without continuous eligibility observation completes an addressable call as unknown without dispatch; existing task/delivery intents prevent conflicting no-execution outputs.",
    "cases": [
      {
        "file": "tests/voice/review-regressions.test.mjs",
        "test": "tool eligibility survives restart as unknown without dispatch or lost provider call"
      }
    ]
  },
  {
    "source": "prior-roots.json#echo-fixture",
    "id": "H-echo-fixture",
    "observation": "Synthetic echo uses a 10 ms delayed signal; its pinned hash differs from the two-tone fixture.",
    "cases": [
      {
        "file": "tests/voice/workload.test.mjs",
        "test": "synthetic signal hashes are stable and carry no recorded speech"
      }
    ]
  },
  {
    "source": "prior-roots.json#effect-observation-order",
    "id": "H-effect-observation-order",
    "observation": "The internal observed-effect transition precedes the host callback, so a callback synchronously requesting interruption cannot bypass effect safety.",
    "cases": [
      {
        "file": "tests/voice/maintainability-regressions.test.mjs",
        "test": "synchronous observation callback cannot interrupt after an observed effect"
      }
    ]
  },
  {
    "source": "prior-roots.json#empty-pi-text",
    "id": "H-empty-pi-text",
    "observation": "Empty deltas do not open an SDK text stream before tools.",
    "cases": [
      {
        "file": "tests/voice/pi-streaming.test.mjs",
        "test": "Pi-host empty delta before a tool cannot open an empty SDK text stream"
      }
    ]
  },
  {
    "source": "prior-roots.json#empty-queues",
    "id": "H-empty-queues",
    "observation": "Zero-length PCM rejects; both AudioQueue and capture admission have entry-count caps in addition to bytes and duration.",
    "cases": [
      {
        "file": "tests/voice/realtime-redesign-regressions.test.mjs",
        "test": "historical pure ACK, bounded identity ledgers and required budgets retain their public contracts"
      }
    ]
  },
  {
    "source": "prior-roots.json#envelope-budget",
    "id": "H-envelope-budget",
    "observation": "Conversation event envelopes allow the snapshot byte/node budget plus wrapper overhead, avoiding a smaller second bound.",
    "cases": [
      {
        "file": "tests/voice/review-regressions.test.mjs",
        "test": "voice source emits one terminal and full conversation envelopes retain the snapshot budget"
      }
    ]
  },
  {
    "source": "prior-roots.json#explicit-aura-epoch",
    "id": "H-explicit-aura-epoch",
    "observation": "Aura receive/drained require explicit originating socket epoch, removing the silently wrong epoch-1 default after replacement.",
    "cases": [
      {
        "file": "tests/voice/regression.test.mjs",
        "test": "Aura coalesces clauses and old bound sinks cannot write into a replacement"
      }
    ]
  },
  {
    "source": "prior-roots.json#failed-reconcile",
    "id": "H-failed-reconcile",
    "observation": "A failed resume stays blocked/reconnecting with media retired; subsequent commands cannot enter a missing provider.",
    "cases": [
      {
        "file": "tests/voice/review-regressions.test.mjs",
        "test": "provider close failures preserve durable reconnect state and stale provider events stay fenced"
      },
      {
        "file": "tests/voice/realtime-redesign-regressions.test.mjs",
        "test": "late factories and stalled attach cannot pass persisted deadlines and failed resume stays blocked"
      }
    ]
  },
  {
    "source": "prior-roots.json#fenced-write-entry",
    "id": "H-fenced-write-entry",
    "observation": "Non-retrying journal.withFence serializes live lease check and synchronous writer invocation with acquisition. Session, bridge and Realtime use it. Exact regression acquires a new lease after intent commit and observes zero provider writes. Delayed host physical writers must independently fence actual entry.",
    "cases": [
      {
        "file": "tests/voice/review-regressions.test.mjs",
        "test": "a lease acquired after intent commit prevents the former owner entering provider effect"
      }
    ]
  },
  {
    "source": "prior-roots.json#function-output-continuation",
    "id": "H-function-output-continuation",
    "observation": "Function output and its blocked followup are recorded together before write. Matching provider acknowledgement or explicit authoritative delivery reconciliation enables the followup atomically; repeating an unknown delivery sends nothing and schedules no continuation.",
    "cases": [
      {
        "file": "tests/voice/maintainability-regressions.test.mjs",
        "test": "function-output acknowledgement enables exactly one continuation after an ambiguous write"
      }
    ]
  },
  {
    "source": "prior-roots.json#generation-registers-rejected",
    "id": "H-generation-registers-rejected",
    "observation": "Rejected: generationIds is a bounded session-wide uniqueness tombstone ledger (4096), generations is a bounded short-lived late-ACK ledger (64/30 s), and retiredEvidence preserves compact heard knowledge beyond that window. Removing the tombstones permits identity reuse after eviction; deleting heard evidence loses replay knowledge. The aggregate remains bounded by the tombstone cap, and a new logical session is required when exhausted. Roles are now documented in contracts.ts.",
    "cases": [
      {
        "file": "tests/voice/realtime-redesign-regressions.test.mjs",
        "test": "historical pure ACK, bounded identity ledgers and required budgets retain their public contracts"
      }
    ]
  },
  {
    "source": "prior-roots.json#grant-response-ref",
    "id": "H-grant-response-ref",
    "observation": "Grants bind the durable response intent before its provider ID exists, then match the journaled provider response association.",
    "cases": [
      {
        "file": "tests/voice/regression.test.mjs",
        "test": "a provider-assigned response ID binds the prior grant, and tool continuation grants no fresh input"
      }
    ]
  },
  {
    "source": "prior-roots.json#grant-turn-binding",
    "id": "H-grant-turn-binding",
    "observation": "Grant creation requires responseRef to equal responseKey(epoch, accepted turn); a cross-turn reference rejects before admission.",
    "cases": [
      {
        "file": "tests/voice/maintainability-regressions.test.mjs",
        "test": "grant turn and durable response reference must identify the same input"
      }
    ]
  },
  {
    "source": "prior-roots.json#input-priority",
    "id": "H-input-priority",
    "observation": "Promotion checks quiet/input/deletion guards before selecting followups. Speech marks pending commit, and missing commit has a bounded replacement deadline. User commit claims the response slot while task followups remain parked; regression proves no deletion of that utterance.",
    "cases": [
      {
        "file": "tests/voice/maintainability-regressions.test.mjs",
        "test": "user input takes priority over a tool follow-up parked during speech"
      }
    ]
  },
  {
    "source": "prior-roots.json#inspection-eligibility",
    "id": "H-inspection-eligibility",
    "observation": "Current response eligibility and authorization are checked before inspection. Consumed grants intentionally remain inspectable across replacement; the proposed old-grant epoch/response equality is narrowed because plan 05 explicitly permits recovering existing task references.",
    "cases": [
      {
        "file": "tests/voice/providers.test.mjs",
        "test": "grant consumption is durable: duplicate new call IDs inspect, changed payload and no-grant reject"
      },
      {
        "file": "tests/voice/realtime-redesign-regressions.test.mjs",
        "test": "consumed task inspection survives epoch retirement without admitting a second task"
      }
    ]
  },
  {
    "source": "prior-roots.json#interrupt-barrier",
    "id": "H-interrupt-barrier",
    "observation": "Response promotion is barred from interruption admission through clear/truncate evidence. finishInterrupt releases it only after required truncate acknowledgements.",
    "cases": [
      {
        "file": "tests/voice/review-regressions.test.mjs",
        "test": "response promotion waits for interruption truncation evidence"
      }
    ]
  },
  {
    "source": "prior-roots.json#interrupt-cutoff",
    "id": "H-interrupt-cutoff",
    "observation": "Public session interrupt clears then truncates active provider items at the durable mapped sample high-water.",
    "cases": [
      {
        "file": "tests/voice/regression.test.mjs",
        "test": "public interruption truncates from committed ACK and supports successive issued ranges"
      }
    ]
  },
  {
    "source": "prior-roots.json#interrupt-retirement",
    "id": "H-interrupt-retirement",
    "observation": "Interrupt intent no longer retires playback. Unknown/lost notification leaves scheduled output fenced until reconciliation; successful effect settlement retires it.",
    "cases": [
      {
        "file": "tests/voice/review-regressions.test.mjs",
        "test": "unknown interrupt intent keeps scheduled audio fenced until reconciliation"
      }
    ]
  },
  {
    "source": "prior-roots.json#issued-progress",
    "id": "H-issued-progress",
    "observation": "advancePlayback extends actual issued samples; ACKs beyond the committed issued ceiling still reject.",
    "cases": [
      {
        "file": "tests/voice/regression.test.mjs",
        "test": "public interruption truncates from committed ACK and supports successive issued ranges"
      }
    ]
  },
  {
    "source": "prior-roots.json#lane-constructor",
    "id": "H-lane-constructor",
    "observation": "One freshLane constructor initializes initial and replacement Realtime epochs, including pending input and acknowledgement deadlines.",
    "cases": [
      {
        "file": "tests/voice/realtime-redesign-regressions.test.mjs",
        "test": "historical shared policy, typed ledger, fresh lane and public source boundaries remain structural contracts"
      }
    ]
  },
  {
    "source": "prior-roots.json#last-quantum-echo",
    "id": "H-last-quantum-echo",
    "observation": "Worklet capture is withheld for any output quantum that rendered samples, including the final quantum.",
    "cases": [
      {
        "file": "tests/voice/regression.test.mjs",
        "test": "the last rendered output quantum is still mic-gated"
      }
    ]
  },
  {
    "source": "prior-roots.json#late-drain-certainty",
    "id": "H-late-drain-certainty",
    "observation": "Missing-tail uncertainty is tracked separately from conflicting evidence; a full late drain clears only the former.",
    "cases": [
      {
        "file": "tests/voice/review-regressions.test.mjs",
        "test": "ACK duplicates emit no journal rows and a late complete drain resolves missing-tail uncertainty"
      }
    ]
  },
  {
    "source": "prior-roots.json#latest-cutoff",
    "id": "H-latest-cutoff",
    "observation": "After clear, interrupt re-reads each committed generation high-water before computing provider truncation. A held-clear race regression observes the newer cutoff.",
    "cases": [
      {
        "file": "tests/voice/review-regressions.test.mjs",
        "test": "interrupt cutoff includes an ACK committed while clear is pending"
      }
    ]
  },
  {
    "source": "prior-roots.json#listening-state",
    "id": "H-listening-state",
    "observation": "Readiness, unmute, interruption and ACK paths derive listening from mute/AEC/scheduled samples rather than positive-offset speaking alone.",
    "cases": [
      {
        "file": "tests/voice/maintainability-regressions.test.mjs",
        "test": "newly issued output closes the same listening gate used by capture"
      }
    ]
  },
  {
    "source": "prior-roots.json#loss-close-failure",
    "id": "H-loss-close-failure",
    "observation": "Loss commits reconnect state and epoch before best-effort close, so a rejected old close cannot leave a ready session with no provider.",
    "cases": [
      {
        "file": "tests/voice/review-regressions.test.mjs",
        "test": "provider close failures preserve durable reconnect state and stale provider events stay fenced"
      }
    ]
  },
  {
    "source": "prior-roots.json#loss-epoch",
    "id": "H-loss-epoch",
    "observation": "Transport loss is qualified by its originating provider epoch and current ready state; old and intentionally closed transports cannot restart recovery.",
    "cases": [
      {
        "file": "tests/voice/review-regressions.test.mjs",
        "test": "provider close failures preserve durable reconnect state and stale provider events stay fenced"
      }
    ]
  },
  {
    "source": "prior-roots.json#native-outcomes",
    "id": "H-native-outcomes",
    "observation": "Explicit VoiceTaskOutcome preserves completed/pending/failed effect certainty. Only completed work gets a completion outbox. settleTask records later authoritative settlement without executing again.",
    "cases": [
      {
        "file": "tests/voice/review-regressions.test.mjs",
        "test": "native pending task stays pending without completion outbox until explicit settlement"
      }
    ]
  },
  {
    "source": "prior-roots.json#nova-cap-tail",
    "id": "H-nova-cap-tail",
    "observation": "Utterance cap uses the same bounded finalize path, sending the partial cadence tail before Finalize and retaining uncertainty until confirmation/discard.",
    "cases": [
      {
        "file": "tests/voice/review-regressions.test.mjs",
        "test": "Nova cap sends the partial cadence tail before Finalize and confirms an uncertain candidate"
      }
    ]
  },
  {
    "source": "prior-roots.json#nova-finalize-timeout",
    "id": "H-nova-finalize-timeout",
    "observation": "Nova timeout emits one uncertain confirmed prefix, clears its segments and deduplicates the late final result.",
    "cases": [
      {
        "file": "tests/voice/review-regressions.test.mjs",
        "test": "Nova finalize timeout surfaces one uncertain confirmed prefix without late duplication"
      }
    ]
  },
  {
    "source": "prior-roots.json#nova-range",
    "id": "H-nova-range",
    "observation": "Nova text and observed min/max sample range form one candidate, consumed by the same endpoint/finalization/timeout path. Replay-tail regression admits absolute [1600,2400) after prior [0,1600).",
    "cases": [
      {
        "file": "tests/voice/maintainability-regressions.test.mjs",
        "test": "Nova overlap checks use its observed segment range after a replayed capture tail"
      }
    ]
  },
  {
    "source": "prior-roots.json#observation-preservation",
    "id": "H-observation-preservation",
    "observation": "Native observations are delivered before voice normalization. Overflow fences speech through an explicit gap callback and retains native task settlement and observations.",
    "cases": [
      {
        "file": "tests/voice/review-regressions.test.mjs",
        "test": "voice text overflow preserves native observations and completion with an explicit speech gap"
      }
    ]
  },
  {
    "source": "prior-roots.json#operation-namespaces",
    "id": "H-operation-namespaces",
    "observation": "User operation IDs are stored under control: keys and cannot impersonate grant/task/call/completion records.",
    "cases": [
      {
        "file": "tests/voice/review-regressions.test.mjs",
        "test": "control versions ignore playback churn and operation IDs cannot impersonate bridge namespaces"
      }
    ]
  },
  {
    "source": "prior-roots.json#overflow-delete",
    "id": "H-overflow-delete",
    "observation": "Committed overflow input gets a durable delete intent and promotion barrier; late rejected ASR stays private; missing delete acknowledgement retires the epoch.",
    "cases": [
      {
        "file": "tests/voice/regression.test.mjs",
        "test": "waiting inputs and early ASR survive reconstruction; overflow waits on durable deletion"
      }
    ]
  },
  {
    "source": "prior-roots.json#parser-blocks",
    "id": "H-parser-blocks",
    "observation": "Tilde fences and multiline JSON interiors remain withheld until their block boundary; the test expects only subsequent safe prose.",
    "cases": [
      {
        "file": "tests/voice/review-regressions.test.mjs",
        "test": "speech parser omits tilde code and multiline JSON interiors"
      }
    ]
  },
  {
    "source": "prior-roots.json#parser-fence-length",
    "id": "H-parser-fence-length",
    "observation": "Parser records Markdown opening marker and run length and accepts only a matching, sufficiently long closing line. Nested shorter/mismatched fences cannot release code.",
    "cases": [
      {
        "file": "tests/voice/maintainability-regressions.test.mjs",
        "test": "Markdown fences require matching marker and opening run length"
      }
    ]
  },
  {
    "source": "prior-roots.json#parser-line-boundary",
    "id": "H-parser-line-boundary",
    "observation": "Parser classifies each line before sentence scanning; code on a later line cannot enter a prose clause.",
    "cases": [
      {
        "file": "tests/voice/regression.test.mjs",
        "test": "safe prose and fenced code in a single chunk cannot synthesize code"
      }
    ]
  },
  {
    "source": "prior-roots.json#pi-abort-finalization",
    "id": "H-pi-abort-finalization",
    "observation": "Abort after loader completion throws into the same partial-content finalizer as a thrown abort; the regression observes one text_end and one model boundary after provisional text.",
    "cases": [
      {
        "file": "tests/voice/pi-streaming.test.mjs",
        "test": "abort following the last progressive text closes partial content and one model boundary"
      }
    ]
  },
  {
    "source": "prior-roots.json#pi-emission-path",
    "id": "H-pi-emission-path",
    "observation": "Route and iterable text now use the same progressive publisher. emitAssistant closes and finalizes that stream rather than owning a separate text publisher; one boundary latch owns success/failure boundary reporting.",
    "cases": [
      {
        "file": "tests/voice/pi-streaming.test.mjs",
        "test": "real Pi-host injected iterable publishes public and normalized text before completion"
      }
    ]
  },
  {
    "source": "prior-roots.json#pi-failure-boundary",
    "id": "H-pi-failure-boundary",
    "observation": "Late iterable failure closes the actually opened SDK text stream and emits one model boundary, preserving partial text evidence.",
    "cases": [
      {
        "file": "tests/voice/pi-streaming.test.mjs",
        "test": "Pi-host late iterator failure closes SDK text and records exactly one model boundary"
      }
    ]
  },
  {
    "source": "prior-roots.json#pi-malformed-stream",
    "id": "H-pi-malformed-stream",
    "observation": "Tool validation failure uses the full text actually streamed, including text after a malformed tool, and closes it once without executing tools.",
    "cases": [
      {
        "file": "tests/voice/pi-streaming.test.mjs",
        "test": "malformed tool before text closes the actual streamed text once without tool entry"
      }
    ]
  },
  {
    "source": "prior-roots.json#pi-text-bound",
    "id": "H-pi-text-bound",
    "observation": "Pi-host cumulatively counts text bytes before publishing each delta, preventing successful over-limit output followed by export failure.",
    "cases": [
      {
        "file": "tests/voice/pi-streaming.test.mjs",
        "test": "cumulative streamed text stops at the published export bound"
      }
    ]
  },
  {
    "source": "prior-roots.json#policy-defaults",
    "id": "H-policy-defaults",
    "observation": "Session, playback, STT and retry implementation read voiceDefaults for named policy limits instead of independently copied literals. Static imports/uses and all timing regressions verify the policy.",
    "cases": [
      {
        "file": "tests/voice/realtime-redesign-regressions.test.mjs",
        "test": "historical shared policy, typed ledger, fresh lane and public source boundaries remain structural contracts"
      }
    ]
  },
  {
    "source": "prior-roots.json#provider-cleanup",
    "id": "H-provider-cleanup",
    "observation": "Loss and blocked-recovery transitions close detached provider handles in finally even if the state commit fails. A before-commit injected fault observes one close.",
    "cases": [
      {
        "file": "tests/voice/maintainability-regressions.test.mjs",
        "test": "loss transition closes its detached provider even when the journal rejects"
      }
    ]
  },
  {
    "source": "prior-roots.json#provider-event-bound",
    "id": "H-provider-event-bound",
    "observation": "Provider events are copied/validated and byte/count admitted before chaining. Provider sends and host callbacks have deadlines; overflow retires the connection.",
    "cases": [
      {
        "file": "tests/voice/review-regressions.test.mjs",
        "test": "stalled provider write cannot retain unbounded incoming events"
      }
    ]
  },
  {
    "source": "prior-roots.json#public-test-imports",
    "id": "H-public-test-imports",
    "observation": "Scenarios use public package specifiers with one checkout-only source resolver. Private Pi runtime resolution is explicit; worklet resolves through its public asset export. Installed verifier no longer rewrites top-level import strings. Nested fixture public imports execute in both modes.",
    "cases": [
      {
        "file": "tests/voice/agui.test.mjs",
        "test": "multiplexed orchestration and native sources validate independently with authoritative heard revision"
      }
    ]
  },
  {
    "source": "prior-roots.json#realtime-admission",
    "id": "H-realtime-admission",
    "observation": "Realtime accepted input atomically updates activity and voice.input observation. Delegated native work has separate pendingTasks/backendWorking state; ordinary speech does not fabricate a native task.",
    "cases": [
      {
        "file": "tests/voice/providers.test.mjs",
        "test": "Realtime committed audio admits without ASR; WS truncation maps 48000 Hz renderer to 1500 ms"
      }
    ]
  },
  {
    "source": "prior-roots.json#realtime-epoch-replacement",
    "id": "H-realtime-epoch-replacement",
    "observation": "Explicit replaceRealtimeEpoch requires authoritative old-conversation retirement/context restoration, retains unknown prior effects, carries waiting/followup facts and revokes unused grants.",
    "cases": [
      {
        "file": "tests/voice/review-regressions.test.mjs",
        "test": "explicit Realtime epoch replacement preserves pending tasks and waiting input, revokes unused grants"
      }
    ]
  },
  {
    "source": "prior-roots.json#reconnect-grace",
    "id": "H-reconnect-grace",
    "observation": "Reconnect deadline and attempts persist through opening/factory failures; post-await readiness rechecks grace and the fixed logical deadline.",
    "cases": [
      {
        "file": "tests/voice/maintainability-regressions.test.mjs",
        "test": "repeated failed automatic factories preserve original grace, attempts and epoch"
      }
    ]
  },
  {
    "source": "prior-roots.json#recovered-audio-fence",
    "id": "H-recovered-audio-fence",
    "observation": "A matching observed response.created can reconcile an unknown create; authoritative active reconciliation and attachment restore audio admission without cancelling the known response.",
    "cases": [
      {
        "file": "tests/voice/review-regressions.test.mjs",
        "test": "lost response-create notification reconciles from the observed matching response and restores audio"
      }
    ]
  },
  {
    "source": "prior-roots.json#recovery-policy",
    "id": "H-recovery-policy",
    "observation": "Removed unused process-memory VoiceRecovery and VoiceLane APIs. Session nextRetry and the public pure voiceRecoveryDelay share persisted attempts, bounded jitter and the fixed grace deadline. Lane depth is one named constant used by session and driver.",
    "cases": [
      {
        "file": "tests/voice/regression.test.mjs",
        "test": "automatic attempts survive reconstruction and manual Resume can reopen after exhaustion"
      }
    ]
  },
  {
    "source": "prior-roots.json#renderer-oracle",
    "id": "H-renderer-oracle",
    "observation": "Integrated real Pi-host stub, Aura protocol and actual worklet VM persist zero samples before rendering and an ACK while agent completion remains gated.",
    "cases": [
      {
        "file": "tests/voice/pi-streaming.test.mjs",
        "test": "real Pi-host through Aura and worklet persists rendered ACK before completion"
      }
    ]
  },
  {
    "source": "prior-roots.json#renderer-rate",
    "id": "H-renderer-rate",
    "observation": "Worklet reports measured sampleRate on attachment/ACK; mismatch fences the client. Audio overflow terminates that generation instead of continuing offsets across a hole.",
    "cases": [
      {
        "file": "tests/voice/review-regressions.test.mjs",
        "test": "browser rejects measured renderer-rate mismatch and old worklet capture blocks"
      }
    ]
  },
  {
    "source": "prior-roots.json#replay-privacy",
    "id": "H-replay-privacy",
    "observation": "Public replay snapshots expose cursor, public materialization and playback only; internal operations/grants stay on host read.",
    "cases": [
      {
        "file": "tests/voice/regression.test.mjs",
        "test": "compacted public replay never includes private operation or grant payloads"
      }
    ]
  },
  {
    "source": "prior-roots.json#required-budgets",
    "id": "H-required-budgets",
    "observation": "Every required budget and descriptor field is explicitly validated; missing JavaScript properties cannot bypass numeric comparisons.",
    "cases": [
      {
        "file": "tests/voice/realtime-redesign-regressions.test.mjs",
        "test": "historical pure ACK, bounded identity ledgers and required budgets retain their public contracts"
      }
    ]
  },
  {
    "source": "prior-roots.json#response-ack-deadline",
    "id": "H-response-ack-deadline",
    "observation": "Creation/cancellation deadlines persist; timeout/error becomes unknown, and authoritative proof can reconcile creating/cancelling/unknown without resending.",
    "cases": [
      {
        "file": "tests/voice/review-regressions.test.mjs",
        "test": "unacknowledged response creation expires into reconcilable unknown without replaying its write"
      }
    ]
  },
  {
    "source": "prior-roots.json#response-receipts",
    "id": "H-response-receipts",
    "observation": "Observed creation and terminal events update durable response effect/delivery receipts.",
    "cases": [
      {
        "file": "tests/voice/realtime-queue.test.mjs",
        "test": "synchronous send receipts and terminal media settle before held transport completion"
      }
    ]
  },
  {
    "source": "prior-roots.json#response-recovery",
    "id": "H-response-recovery",
    "observation": "Durable response lane retains intent, active, cancellation and unknown states; reconciliation never resends an unknown create.",
    "cases": [
      {
        "file": "tests/voice/session.test.mjs",
        "test": "lost commit notification and reconstruction never resend an unknown effect"
      }
    ]
  },
  {
    "source": "prior-roots.json#retired-acks",
    "id": "H-retired-acks",
    "observation": "Bounded retired browser identities continue forwarding authenticated late terminal receipts.",
    "cases": [
      {
        "file": "tests/voice/regression.test.mjs",
        "test": "browser generations share a media epoch, reject old audio and retain final retired ACKs"
      }
    ]
  },
  {
    "source": "prior-roots.json#retired-reservations",
    "id": "H-retired-reservations",
    "observation": "Client PCM reservations span active and retired generations until worklet terminal evidence releases them; a stalled port cannot reset the aggregate audio cap.",
    "cases": [
      {
        "file": "tests/voice/review-regressions.test.mjs",
        "test": "retired client PCM reservations persist while the worklet port is stalled"
      }
    ]
  },
  {
    "source": "prior-roots.json#revision-restart-rejected",
    "id": "H-revision-restart-rejected",
    "observation": "Rejected against plan 02 line 73: later normalized text from a fenced opaque native run remains task/caption output until explicit new speech authorization. A fresh spoken-output generation is supported and tested; automatically restarting the same output would violate that rule.",
    "cases": [
      {
        "file": "tests/voice/regression.test.mjs",
        "test": "source revision requires a fresh authorized output rather than auto-restarting old speech"
      }
    ]
  },
  {
    "source": "prior-roots.json#semantic-receipts",
    "id": "H-semantic-receipts",
    "observation": "Command semantic payload excludes both resource version and authorization fence; current fence is independently checked and duplicate receipts remain resolvable after takeover.",
    "cases": [
      {
        "file": "tests/voice/review-regressions.test.mjs",
        "test": "control versions ignore playback churn and operation IDs cannot impersonate bridge namespaces"
      },
      {
        "file": "tests/voice/realtime-redesign-regressions.test.mjs",
        "test": "semantic control receipt survives a higher owner fence without repeating its effect"
      }
    ]
  },
  {
    "source": "prior-roots.json#settlement-notification",
    "id": "H-settlement-notification",
    "observation": "A lost task-settlement notification re-reads the committed completed result and preserves its outbox instead of downgrading it.",
    "cases": [
      {
        "file": "tests/voice/regression.test.mjs",
        "test": "lost settlement notification preserves the committed complete effect and outbox"
      }
    ]
  },
  {
    "source": "prior-roots.json#short-burst-ack",
    "id": "H-short-burst-ack",
    "observation": "Worklet emits a playing high-water when a nonempty queue empties even before generation finish; terminal drained remains tied to finish.",
    "cases": [
      {
        "file": "tests/voice/review-regressions.test.mjs",
        "test": "renderer acknowledges short open bursts and rejects old capture across reattachment"
      }
    ]
  },
  {
    "source": "prior-roots.json#single-interrupt",
    "id": "H-single-interrupt",
    "observation": "Removed the stale-snapshot connection-level Realtime interrupt helper. Session command is the orchestration owner and uses latest durable cutoff plus finishInterrupt.",
    "cases": [
      {
        "file": "tests/voice/regression.test.mjs",
        "test": "public interruption truncates from committed ACK and supports successive issued ranges"
      }
    ]
  },
  {
    "source": "prior-roots.json#snapshot-peer-doc",
    "id": "H-snapshot-peer-doc",
    "observation": "Architecture documentation now identifies voiceConversationSnapshot as the optional Zod/schema consumer; ordinary AG-UI projections still load peer-free.",
    "cases": [
      {
        "file": "tests/voice/realtime-redesign-regressions.test.mjs",
        "test": "historical shared policy, typed ledger, fresh lane and public source boundaries remain structural contracts"
      }
    ]
  },
  {
    "source": "prior-roots.json#speech-clear-race",
    "id": "H-speech-clear-race",
    "observation": "Speech fences before immediate clear, suppresses late clause publication and clears after the held submission settles; Aura itself retires its immutable sink synchronously.",
    "cases": [
      {
        "file": "tests/voice/review-regressions.test.mjs",
        "test": "a held speech submit cannot publish a clause after interruption"
      }
    ]
  },
  {
    "source": "prior-roots.json#store-failure-owner",
    "id": "H-store-failure-owner",
    "observation": "transact alone owns store-failure blocking and renderer stop; duplicate catch layers were removed from change and command.",
    "cases": [
      {
        "file": "tests/voice/regression.test.mjs",
        "test": "a command-store failure blocks new admission until reconciliation without affecting ACK monotonicity"
      }
    ]
  },
  {
    "source": "prior-roots.json#stt-finalize-race",
    "id": "H-stt-finalize-race",
    "observation": "Finalize deadline is established before tail/control writes, so an immediate provider final result is associated correctly.",
    "cases": [
      {
        "file": "tests/voice/regression.test.mjs",
        "test": "Nova final evidence arriving before Finalize write resolution still settles once"
      }
    ]
  },
  {
    "source": "prior-roots.json#stt-resume",
    "id": "H-stt-resume",
    "observation": "Explicit resumeCapture resets the capped turn after host confirmation/discard; failed transport epochs cannot resume.",
    "cases": [
      {
        "file": "tests/voice/regression.test.mjs",
        "test": "explicit STT confirmation permits capture after an uncertain utterance cap"
      }
    ]
  },
  {
    "source": "prior-roots.json#stt-write-unknown",
    "id": "H-stt-write-unknown",
    "observation": "PCM is removed from the pending aggregate before write; ambiguous writes fence that STT epoch and are never replayed.",
    "cases": [
      {
        "file": "tests/voice/regression.test.mjs",
        "test": "uncertain STT write cannot resend its capture range on the next frame"
      }
    ]
  },
  {
    "source": "prior-roots.json#stt-writer",
    "id": "H-stt-writer",
    "observation": "Capture and Finalize share a serialized bounded writer; cap fences new capture immediately. A held cadence write prevents tail/control entry, and its failure prevents both from entering.",
    "cases": [
      {
        "file": "tests/voice/maintainability-regressions.test.mjs",
        "test": "utterance finalization cannot overtake a held or failed STT cadence write"
      }
    ]
  },
  {
    "source": "prior-roots.json#tool-expiry",
    "id": "H-tool-expiry",
    "observation": "Eligibility is checked against injected time at response.done, independently of tick ordering.",
    "cases": [
      {
        "file": "tests/voice/regression.test.mjs",
        "test": "expired tool arguments never execute even if response.done beats tick"
      }
    ]
  },
  {
    "source": "prior-roots.json#tool-followup",
    "id": "H-tool-followup",
    "observation": "Function output creates a durable tool-result followup response without fabricating another user turn.",
    "cases": [
      {
        "file": "tests/voice/regression.test.mjs",
        "test": "a provider-assigned response ID binds the prior grant, and tool continuation grants no fresh input"
      }
    ]
  },
  {
    "source": "prior-roots.json#truncate-current-only",
    "id": "H-truncate-current-only",
    "observation": "Interrupt snapshots only unretired, playing, still-issued provider generations; an older drained item cannot block current truncation.",
    "cases": [
      {
        "file": "tests/voice/realtime-contracts.test.mjs",
        "test": "one immutable interrupt plan deduplicates targets and requires every planned receipt"
      }
    ]
  },
  {
    "source": "prior-roots.json#tts-setup-independent",
    "id": "H-tts-setup-independent",
    "observation": "Failed, stalled or unsettled synthesis setup falls back to native task execution with a speech gap, preserving admission and settlement.",
    "cases": [
      {
        "file": "tests/voice/review-regressions.test.mjs",
        "test": "failed Aura replacement preserves native task execution"
      }
    ]
  },
  {
    "source": "prior-roots.json#typed-ledger",
    "id": "H-typed-ledger",
    "observation": "Kept the atomic operation ledger but centralized checked typed grant/response readers, key constructors and unused-grant revocation in records.ts. Grant construction and response writes are type checked. This fixes the cross-module contract drift without splitting host compaction/receipt semantics across new maps.",
    "cases": [
      {
        "file": "tests/voice/realtime-redesign-regressions.test.mjs",
        "test": "historical shared policy, typed ledger, fresh lane and public source boundaries remain structural contracts"
      }
    ]
  },
  {
    "source": "prior-roots.json#voice-matrix",
    "id": "H-voice-matrix",
    "observation": "Installed voice CUSTOM and MESSAGES_SNAPSHOT output is required in the shared collector before canonical/TypeScript/Python matrix validation.",
    "cases": [
      {
        "file": "tests/voice/agui.test.mjs",
        "test": "multiplexed orchestration and native sources validate independently with authoritative heard revision"
      }
    ]
  },
  {
    "source": "prior-roots.json#voice-single-terminal",
    "id": "H-voice-single-terminal",
    "observation": "Voice projection closes admission after its first terminal without changing other projection callers' lifecycle semantics.",
    "cases": [
      {
        "file": "tests/voice/maintainability-regressions.test.mjs",
        "test": "voice projection closes from mapped terminal events rather than re-reading caller facts"
      }
    ]
  },
  {
    "source": "prior-roots.json#waiting-asr",
    "id": "H-waiting-asr",
    "observation": "Accepted input and waiting response are durable before response creation; ASR revises the same accepted input identity.",
    "cases": [
      {
        "file": "tests/voice/regression.test.mjs",
        "test": "waiting inputs and early ASR survive reconstruction; overflow waits on durable deletion"
      }
    ]
  },
  {
    "source": "prior-roots.json#webrtc-mute",
    "id": "H-webrtc-mute",
    "observation": "WebRTC interrupt preserves explicit microphone mute when retiring remote output.",
    "cases": [
      {
        "file": "tests/voice/regression.test.mjs",
        "test": "WebRTC Interrupt preserves explicit microphone mute"
      }
    ]
  },
  {
    "source": "prior-roots.json#webrtc-output-owner",
    "id": "H-webrtc-output-owner",
    "observation": "Remote sink retirement is idempotent and checks media-element ownership; late close of retired A cannot detach B.",
    "cases": [
      {
        "file": "tests/voice/maintainability-regressions.test.mjs",
        "test": "late close of a retired WebRTC sink cannot detach the replacement owner"
      }
    ]
  },
  {
    "source": "TRIAGE.md#1",
    "id": "T1-01",
    "observation": "documented versioned orchestration source wraps and replays the public CUSTOM payload.",
    "cases": [
      {
        "file": "tests/voice/triage-regressions.test.mjs",
        "test": "documented versioned orchestration source wraps and replays the public CUSTOM payload"
      }
    ]
  },
  {
    "source": "TRIAGE.md#2",
    "id": "T1-02",
    "observation": "missing required credentials skip before invoking probe work.",
    "cases": [
      {
        "file": "tests/live/harness.test.mjs",
        "test": "missing required credentials skip before invoking probe work"
      }
    ]
  },
  {
    "source": "TRIAGE.md#3",
    "id": "T1-03",
    "observation": "probe deadline aborts pending HTTP work and reports a local reason; input speech enforces PCM size, shape, cancellation and HTTP abort signal.",
    "cases": [
      {
        "file": "tests/live/harness.test.mjs",
        "test": "probe deadline aborts pending HTTP work and reports a local reason"
      },
      {
        "file": "tests/live/harness.test.mjs",
        "test": "input speech enforces PCM size, shape, cancellation and HTTP abort signal"
      }
    ]
  },
  {
    "source": "TRIAGE.md#4",
    "id": "T1-04",
    "observation": "Both conversation.item.added and conversation.item.created acknowledge the same function output; duplicate receipts create one continuation and the README names both.",
    "cases": [
      {
        "file": "tests/voice/maintainability-regressions.test.mjs",
        "test": "Realtime item.added acknowledges function output and duplicate ACKs start one continuation"
      }
    ]
  },
  {
    "source": "TRIAGE.md#5",
    "id": "T1-05",
    "observation": "standalone worklet gate rejects every module dependency form.",
    "cases": [
      {
        "file": "tests/worklet-package.test.mjs",
        "test": "standalone worklet gate rejects every module dependency form"
      }
    ]
  },
  {
    "source": "TRIAGE.md#6",
    "id": "T1-06",
    "observation": "public interruption waits for real truncation evidence without blocking receive or the next turn; missing truncate acknowledgement times out with the interruption barrier retained.",
    "cases": [
      {
        "file": "tests/voice/triage-regressions.test.mjs",
        "test": "public interruption waits for real truncation evidence without blocking receive or the next turn"
      },
      {
        "file": "tests/voice/triage-regressions.test.mjs",
        "test": "missing truncate acknowledgement times out with the interruption barrier retained"
      }
    ]
  },
  {
    "source": "TRIAGE.md#7",
    "id": "T1-07",
    "observation": "deletion deadline survives a different process monotonic clock.",
    "cases": [
      {
        "file": "tests/voice/triage-regressions.test.mjs",
        "test": "deletion deadline survives a different process monotonic clock"
      }
    ]
  },
  {
    "source": "TRIAGE.md#8",
    "id": "T1-08",
    "observation": "worklet terminal receipts are emitted once across stop, finish and the next quantum.",
    "cases": [
      {
        "file": "tests/voice/browser.test.mjs",
        "test": "worklet terminal receipts are emitted once across stop, finish and the next quantum"
      }
    ]
  },
  {
    "source": "TRIAGE.md#9",
    "id": "T1-09",
    "observation": "direct STT takes ownership before queue entry and empty Nova finals do not poison replay ranges.",
    "cases": [
      {
        "file": "tests/voice/triage-regressions.test.mjs",
        "test": "direct STT takes ownership before queue entry and empty Nova finals do not poison replay ranges"
      }
    ]
  },
  {
    "source": "TRIAGE.md#10",
    "id": "T1-10",
    "observation": "turn text budget counts UTF-8 and allows the exact configured limit.",
    "cases": [
      {
        "file": "tests/voice/triage-regressions.test.mjs",
        "test": "turn text budget counts UTF-8 and allows the exact configured limit"
      }
    ]
  },
  {
    "source": "TRIAGE.md#11",
    "id": "T1-11",
    "observation": "function-output acknowledgements reject malformed call identifiers without journal changes.",
    "cases": [
      {
        "file": "tests/voice/triage-regressions.test.mjs",
        "test": "function-output acknowledgements reject malformed call identifiers without journal changes"
      }
    ]
  },
  {
    "source": "TRIAGE.md#12",
    "id": "T1-12",
    "observation": "capture overflow reports the discarded device range and fences capture until a new attachment.",
    "cases": [
      {
        "file": "tests/voice/browser.test.mjs",
        "test": "capture overflow reports the discarded device range and fences capture until a new attachment"
      }
    ]
  },
  {
    "source": "TRIAGE.md#13",
    "id": "T1-13",
    "observation": "qualification requires audio, captions and completion from the same tool-result response.",
    "cases": [
      {
        "file": "tests/live/harness.test.mjs",
        "test": "qualification requires audio, captions and completion from the same tool-result response"
      }
    ]
  },
  {
    "source": "TRIAGE.md#14",
    "id": "T1-14",
    "observation": "documented versioned orchestration source wraps and replays the public CUSTOM payload.",
    "cases": [
      {
        "file": "tests/voice/triage-regressions.test.mjs",
        "test": "documented versioned orchestration source wraps and replays the public CUSTOM payload"
      }
    ]
  },
  {
    "source": "TRIAGE.md#15",
    "id": "T1-15",
    "observation": "server VAD does not advertise manual commit and unrelated commit errors preserve response state.",
    "cases": [
      {
        "file": "tests/voice/triage-regressions.test.mjs",
        "test": "server VAD does not advertise manual commit and unrelated commit errors preserve response state"
      }
    ]
  },
  {
    "source": "TRIAGE.md#16",
    "id": "T1-16",
    "observation": "observed response terminal survives a failed no-execution output.",
    "cases": [
      {
        "file": "tests/voice/triage-regressions.test.mjs",
        "test": "observed response terminal survives a failed no-execution output"
      }
    ]
  },
  {
    "source": "TRIAGE.md#17",
    "id": "T1-17",
    "observation": "stalled response preparation expires and its late resolution never sends a response.",
    "cases": [
      {
        "file": "tests/voice/triage-regressions.test.mjs",
        "test": "stalled response preparation expires and its late resolution never sends a response"
      }
    ]
  },
  {
    "source": "TRIAGE.md#18",
    "id": "T1-18",
    "observation": "shipped session configuration enables user input transcription.",
    "cases": [
      {
        "file": "tests/voice/triage-regressions.test.mjs",
        "test": "shipped session configuration enables user input transcription"
      }
    ]
  },
  {
    "source": "TRIAGE.md#19",
    "id": "T1-19",
    "observation": "journal failure prevents extending a playback authorization.",
    "cases": [
      {
        "file": "tests/voice/triage-regressions.test.mjs",
        "test": "journal failure prevents extending a playback authorization"
      }
    ]
  },
  {
    "source": "TRIAGE.md#20",
    "id": "T1-20",
    "observation": "closed sessions require manual resume on every opening path.",
    "cases": [
      {
        "file": "tests/voice/triage-regressions.test.mjs",
        "test": "closed sessions require manual resume on every opening path"
      }
    ]
  },
  {
    "source": "TRIAGE.md#21",
    "id": "T1-21",
    "observation": "capture takes ownership of Node Buffers before asynchronous admission; queued and decoded PCM is independent of the submitted Buffer; direct STT takes ownership before queue entry and empty Nova finals do not poison replay ranges; Aura output PCM remains owned when a transport reuses its Buffer.",
    "cases": [
      {
        "file": "tests/voice/triage-regressions.test.mjs",
        "test": "capture takes ownership of Node Buffers before asynchronous admission"
      },
      {
        "file": "tests/voice/triage-regressions.test.mjs",
        "test": "queued and decoded PCM is independent of the submitted Buffer"
      },
      {
        "file": "tests/voice/triage-regressions.test.mjs",
        "test": "direct STT takes ownership before queue entry and empty Nova finals do not poison replay ranges"
      },
      {
        "file": "tests/voice/triage-regressions.test.mjs",
        "test": "Aura output PCM remains owned when a transport reuses its Buffer"
      }
    ]
  },
  {
    "source": "TRIAGE.md#22",
    "id": "T1-22",
    "observation": "Hold continuation transport completion after function-output ACK; measured tool ACK latency stays at frame arrival and excludes the continuation write wait.",
    "cases": [
      {
        "file": "tests/voice/realtime-redesign-regressions.test.mjs",
        "test": "tool acknowledgement latency excludes a held continuation transport completion"
      }
    ]
  },
  {
    "source": "TRIAGE2.md#1",
    "id": "T2-01",
    "observation": "late recovery restores capture without a renderer terminal ACK, publishes listening evidence, and preserves subsequently issued playback; next-turn preparation and send failures retain an accepted interrupt; ACK during the wait releases receive and leaves no timers.",
    "cases": [
      {
        "file": "tests/voice/review2-regressions.test.mjs",
        "test": "late truncation recovery retires interrupted playback and restores capture"
      },
      {
        "file": "tests/voice/review2-regressions.test.mjs",
        "test": "truncation arriving during finishInterrupt releases the wait and cancels its timer"
      },
      {
        "file": "tests/voice/review2-regressions.test.mjs",
        "test": "interrupt settles independently of next response prepare failure"
      },
      {
        "file": "tests/voice/review2-regressions.test.mjs",
        "test": "interrupt settles independently of next response send failure"
      }
    ]
  },
  {
    "source": "TRIAGE2.md#2",
    "id": "T2-02",
    "observation": "late grant and context calls reject after another response is active; already queued journal/provider writes cannot cross their boundaries after expiry. The successful pre-response grant/context/tool lifecycle regression uses the new scope.",
    "cases": [
      {
        "file": "tests/voice/review2-regressions.test.mjs",
        "test": "preparation expiry fences a write already waiting at the provider boundary"
      },
      {
        "file": "tests/voice/review2-regressions.test.mjs",
        "test": "preparation expiry fences a write already waiting at the journal boundary"
      },
      {
        "file": "tests/voice/realtime-lifecycle.test.mjs",
        "test": "finish preserves one pending preparation and parks scoped context behind clear"
      }
    ]
  },
  {
    "source": "TRIAGE2.md#3",
    "id": "T2-03",
    "observation": "deletion grace expires across rollback, both with and without a preceding forward wall step. The existing restart/different-process-monotonic-clock regression also passes.",
    "cases": [
      {
        "file": "tests/voice/review2-regressions.test.mjs",
        "test": "deletion grace expires across a backward wall step after forward step 0"
      },
      {
        "file": "tests/voice/review2-regressions.test.mjs",
        "test": "deletion grace expires across a backward wall step after forward step 10000"
      },
      {
        "file": "tests/voice/triage-regressions.test.mjs",
        "test": "deletion deadline survives a different process monotonic clock"
      }
    ]
  },
  {
    "source": "TRIAGE2.md#4",
    "id": "T2-04",
    "observation": "no gap 75 ms after the send; a missing acknowledgement still expires after its full two-second window.",
    "cases": [
      {
        "file": "tests/voice/review2-regressions.test.mjs",
        "test": "preparation leaves a full creation acknowledgement window"
      }
    ]
  },
  {
    "source": "TRIAGE2.md#5",
    "id": "T2-05",
    "observation": "durable integration test includes ten muted and two playback-suppressed quanta, expects [13440, 13568), fences capture after overflow, and restarts delivered PCM offsets at zero under a new attachment.",
    "cases": [
      {
        "file": "tests/voice/browser.test.mjs",
        "test": "capture overflow reports the discarded device range and fences capture until a new attachment"
      }
    ]
  },
  {
    "source": "TRIAGE2.md#6",
    "id": "T2-06",
    "observation": "named/default/namespace/side-effect/dynamic imports, require, named/star/namespace re-exports and comment-separated forms reject. Comment/string prose and local export {} pass.",
    "cases": [
      {
        "file": "tests/worklet-package.test.mjs",
        "test": "standalone worklet gate rejects every module dependency form"
      }
    ]
  },
  {
    "source": "TRIAGE2.md#7",
    "id": "T2-07",
    "observation": "probe output retains input-speech-tts-http-401, input-speech-pcm-invalid and input-speech-timeout; a synthetic private provider body never appears in metrics.",
    "cases": [
      {
        "file": "tests/live/harness.test.mjs",
        "test": "input speech failures retain only local redacted reasons in probe reports"
      }
    ]
  },
  {
    "source": "TRIAGE2.md#8",
    "id": "T2-08",
    "observation": "wrong input_ref and duplicate provider IDs with matching metadata cannot pass; both are cancelled and provide no accepted media. The genuine continuation needs both accepted media kinds and its own completed terminal. README/qualification notes distinguish controlled evidence from paid provider qualification.",
    "cases": [
      {
        "file": "tests/voice/review2-regressions.test.mjs",
        "test": "qualification rejects unrelated tool-result media and requires adapter accepted continuation media"
      }
    ]
  },
  {
    "source": "TRIAGE3.md#1",
    "id": "T3-01",
    "observation": "recovered preparation emits the gap; post-preparation commit failure has zero writes and an unknown lane; delayed writer entry leaves the full acknowledgement grace; expired writer entry cannot send A after B.",
    "cases": [
      {
        "file": "tests/voice/review3-regressions.test.mjs",
        "test": "restart during preparation exposes a bounded unknown response"
      },
      {
        "file": "tests/voice/review3-regressions.test.mjs",
        "test": "failed post-preparation journal commit surfaces bounded reconciliation"
      },
      {
        "file": "tests/voice/review3-regressions.test.mjs",
        "test": "creation acknowledgement window begins at fenced transport admission"
      },
      {
        "file": "tests/voice/review3-regressions.test.mjs",
        "test": "expired uninvoked creation is rejected with no effect and cannot send after another response starts"
      }
    ]
  },
  {
    "source": "TRIAGE3.md#2",
    "id": "T3-02",
    "observation": "stale finish leaves next playback unretired and sends no response; matching finish waits for its missing truncate, then retires and promotes. Interruption during preparation and at queued writer entry preserves the accepted turn and creates it once after finish. Prepared grant remains unrevoked and host preparation runs once.",
    "cases": [
      {
        "file": "tests/voice/review3-regressions.test.mjs",
        "test": "old interrupt completion cannot retire the next playback before its truncate"
      },
      {
        "file": "tests/voice/review3-regressions.test.mjs",
        "test": "interrupt during preparation preserves the accepted turn until completion"
      },
      {
        "file": "tests/voice/review3-regressions.test.mjs",
        "test": "interrupt preserves prepared grants without repeating host preparation"
      },
      {
        "file": "tests/voice/review3-regressions.test.mjs",
        "test": "interrupt at queued writer entry defers creation until that interrupt completes"
      }
    ]
  },
  {
    "source": "TRIAGE3.md#3",
    "id": "T3-03",
    "observation": "a conforming scoped transport admits context before its delayed completion, preparation can expire, and completing that existing promise performs no additional write. Existing scope-at-provider-entry regression prevents a not-yet-admitted context after expiry.",
    "cases": [
      {
        "file": "tests/voice/review3-regressions.test.mjs",
        "test": "scoped transport admits context immediately while its promise reports delayed completion"
      }
    ]
  },
  {
    "source": "TRIAGE3.md#4",
    "id": "T3-04",
    "observation": "the corrected provider-boundary case fires only preparation expiry; it asserts zero context frames, revoked failed-preparation grant, no provider-operation-unknown gap and context effect none.",
    "cases": [
      {
        "file": "tests/voice/review2-regressions.test.mjs",
        "test": "preparation expiry fences a write already waiting at the provider boundary"
      }
    ]
  },
  {
    "source": "TRIAGE3.md#5",
    "id": "T3-05",
    "observation": "shared timestamp is 42000 after correction; 10 ms preparation with a wall jump sends exactly one response.create without gaps. Existing rollback/deletion and different-process monotonic-clock tests remain passing.",
    "cases": [
      {
        "file": "tests/voice/review3-regressions.test.mjs",
        "test": "provider deadline estimate does not contaminate host timestamps after wall correction"
      },
      {
        "file": "tests/voice/review3-regressions.test.mjs",
        "test": "preparation lifetime uses elapsed time across a forward wall step"
      }
    ]
  },
  {
    "source": "TRIAGE3.md#6",
    "id": "T3-06",
    "observation": "a completed continuation receiving zero bytes and empty text remains incomplete; positive audio alone remains incomplete; its positive caption completes it. Existing unrelated/duplicate-response adapter regressions still pass.",
    "cases": [
      {
        "file": "tests/live/harness.test.mjs",
        "test": "qualification requires audio, captions and completion from the same tool-result response"
      }
    ]
  },
  {
    "source": "TRIAGE3.md#7",
    "id": "T3-07",
    "observation": "imports/re-exports after interpolated templates, a regex containing a comment-like sequence before an import, and require?.() all reject. Regex /import/, nested templates and template prose mentioning import/require pass. Shipped standalone asset and package consumer gate are covered by the requested suite.",
    "cases": [
      {
        "file": "tests/worklet-package.test.mjs",
        "test": "standalone gate parses templates, regular expressions and optional calls"
      }
    ]
  },
  {
    "source": "TRIAGE3.md#8",
    "id": "T3-08",
    "observation": "errored-stream HTTP 503 preserves input-speech-tts-http-503 and never emits the synthetic private body/error text. Existing HTTP 401, invalid PCM and timeout cases pass.",
    "cases": [
      {
        "file": "tests/live/harness.test.mjs",
        "test": "input speech failures retain only local redacted reasons in probe reports"
      }
    ]
  },
  {
    "source": "TRIAGE3.md#9",
    "id": "T3-09",
    "observation": "Create at wall 1000, advance wall to 4000 with 10 elapsed ms, then tick: report unknown/reconcile, retain one create write and never resend. Broader trusted-clock policy stays deferred.",
    "cases": [
      {
        "file": "tests/voice/realtime-redesign-regressions.test.mjs",
        "test": "forward wall step conservatively requires reconciliation without create replay"
      }
    ]
  },
  {
    "source": "round4-opus.json#0",
    "id": "R4-stale-interrupt-supersession",
    "observation": "Timeout first interrupt, deliver late ACK, then interrupt with a new ID: union captured generations, supersede barrier owner, retire once when complete and promote. Old finish cannot release new barrier. Repeat with cancel/clear/truncate failure and restart in relay and sideband.",
    "cases": [
      {
        "file": "tests/voice/realtime-lifecycle.test.mjs",
        "test": "wrong cutoff, duplicate receipts and superseded finish cannot release a fresh interrupt plan"
      },
      {
        "file": "tests/voice/realtime-lifecycle.test.mjs",
        "test": "late exact evidence releases timed-out finish without replaying its host control"
      },
      {
        "file": "tests/voice/realtime-lifecycle.test.mjs",
        "test": "sideband done and stopped cannot substitute for the captured clear receipt"
      },
      {
        "file": "tests/voice/realtime-redesign-regressions.test.mjs",
        "test": "stale interruption supersession after relay cancel failure restart=false"
      },
      {
        "file": "tests/voice/realtime-redesign-regressions.test.mjs",
        "test": "stale interruption supersession after relay cancel failure restart=true"
      },
      {
        "file": "tests/voice/realtime-redesign-regressions.test.mjs",
        "test": "stale interruption supersession after relay clear failure restart=false"
      },
      {
        "file": "tests/voice/realtime-redesign-regressions.test.mjs",
        "test": "stale interruption supersession after relay clear failure restart=true"
      },
      {
        "file": "tests/voice/realtime-redesign-regressions.test.mjs",
        "test": "stale interruption supersession after relay truncate failure restart=false"
      },
      {
        "file": "tests/voice/realtime-redesign-regressions.test.mjs",
        "test": "stale interruption supersession after relay truncate failure restart=true"
      },
      {
        "file": "tests/voice/realtime-redesign-regressions.test.mjs",
        "test": "stale interruption supersession after sideband cancel failure restart=false"
      },
      {
        "file": "tests/voice/realtime-redesign-regressions.test.mjs",
        "test": "stale interruption supersession after sideband cancel failure restart=true"
      },
      {
        "file": "tests/voice/realtime-redesign-regressions.test.mjs",
        "test": "stale interruption supersession after sideband clear failure restart=false"
      },
      {
        "file": "tests/voice/realtime-redesign-regressions.test.mjs",
        "test": "stale interruption supersession after sideband clear failure restart=true"
      },
      {
        "file": "tests/voice/realtime-redesign-regressions.test.mjs",
        "test": "stale interruption supersession after sideband truncate failure restart=false"
      },
      {
        "file": "tests/voice/realtime-redesign-regressions.test.mjs",
        "test": "stale interruption supersession after sideband truncate failure restart=true"
      }
    ]
  },
  {
    "source": "round4-sol.json#0",
    "id": "R4-drained-retire-without-truncate",
    "observation": "Drained/full-offset generation plus playing generation: truncate only outstanding item, retire both captured generations once, finish accepted and next input creates.",
    "cases": [
      {
        "file": "tests/voice/realtime-redesign-regressions.test.mjs",
        "test": "public interruption retires drained and playing turns once and admits the next input"
      },
      {
        "file": "tests/voice/realtime-contracts.test.mjs",
        "test": "one immutable interrupt plan deduplicates targets and requires every planned receipt"
      }
    ]
  },
  {
    "source": "round4-sol.json#1",
    "id": "R4-clear-preempts-pending-media",
    "observation": "Hold create completion, enqueue created/audio/caption before clear, release completion: no old media callback after clear ingress and no re-opening by late created.",
    "cases": [
      {
        "file": "tests/voice/realtime-redesign-regressions.test.mjs",
        "test": "clear preempts created audio and captions while create completion remains held"
      },
      {
        "file": "tests/voice/realtime-queue.test.mjs",
        "test": "clear called inside publication revokes the next callback before it begins"
      }
    ]
  },
  {
    "source": "round4-sol.json#2",
    "id": "R4-admission-before-completion-takeover",
    "observation": "Hold writer entry 1950ms and completion across lease takeover: same-owner ACK window starts at actual entry, recovered owner immediately reports unknown; never infer completion or resend from old provisional deadline.",
    "cases": [
      {
        "file": "tests/voice/review3-regressions.test.mjs",
        "test": "creation acknowledgement window begins at fenced transport admission"
      },
      {
        "file": "tests/voice/realtime-lifecycle.test.mjs",
        "test": "higher fence takeover advances epoch before replacement and refuses lost-owner work"
      }
    ]
  },
  {
    "source": "round4-sol.json#3",
    "id": "R4-new-epoch-reprepares",
    "observation": "Prepared deferred input replaced into new epoch: revoke unused old grant, strip preparation evidence, run preparation once in new epoch, admit fresh unused-grant replacement but never duplicate a consumed delegation.",
    "cases": [
      {
        "file": "tests/voice/realtime-lifecycle.test.mjs",
        "test": "restart of completed preparation parked by clear requires reconciliation and new-epoch preparation"
      },
      {
        "file": "tests/voice/realtime-lifecycle.test.mjs",
        "test": "a revoked same-epoch grant still blocks a new delegation until authoritative retirement"
      },
      {
        "file": "tests/voice/providers.test.mjs",
        "test": "grant consumption is durable: duplicate new call IDs inspect, changed payload and no-grant reject"
      }
    ]
  },
  {
    "source": "round4-sol.json#4",
    "id": "R4-preentry-dual-expiry-no-effect",
    "observation": "Hold context writer entry past preparation and send timers in both orders: zero frames, rejected/effect none receipt, revoked grant, no ambiguous-write gap. Contrast admitted write timeout => unknown.",
    "cases": [
      {
        "file": "tests/voice/realtime-redesign-regressions.test.mjs",
        "test": "preentry dual expiry has no effect in preparation-first order"
      },
      {
        "file": "tests/voice/realtime-redesign-regressions.test.mjs",
        "test": "preentry dual expiry has no effect in writer-first order"
      },
      {
        "file": "tests/voice/review3-regressions.test.mjs",
        "test": "scoped transport admits context immediately while its promise reports delayed completion"
      }
    ]
  },
  {
    "source": "round4-sol.json#5",
    "id": "R4-shared-host-anchor",
    "observation": "Create session at wall 1000, provider during 41000 spike, correct wall and advance elapsed: shared lastHostTime and lastActivityAt stay in session domain and valid reconnect succeeds.",
    "cases": [
      {
        "file": "tests/voice/clock-contracts.test.mjs",
        "test": "session connect shares its original host anchor with Realtime through wall correction and reconnect"
      }
    ]
  },
  {
    "source": "round4-sol.json#6",
    "id": "R4-parenthesized-require",
    "observation": "Standalone AST gate rejects direct parenthesized and nested-parenthesized require, including optional invocation; shipped worklet still passes. Isolated scripts/support/worklet.mjs correction; no publishing change.",
    "cases": [
      {
        "file": "tests/worklet-package.test.mjs",
        "test": "standalone gate rejects parenthesized require including optional invocation"
      }
    ]
  },
  {
    "source": "round4-agy.json#0",
    "id": "R4-drained-retire-without-truncate",
    "observation": "Same named case as sol#0, with two consecutive turns and a public interrupt command.",
    "cases": [
      {
        "file": "tests/voice/realtime-redesign-regressions.test.mjs",
        "test": "public interruption retires drained and playing turns once and admits the next input"
      },
      {
        "file": "tests/voice/realtime-contracts.test.mjs",
        "test": "one immutable interrupt plan deduplicates targets and requires every planned receipt"
      }
    ]
  },
  {
    "source": "round4-agy.json#1",
    "id": "R4-partial-truncate-ack-keeps-waiting",
    "observation": "Capture two required truncations before intents exist; first ACK or unrelated duplicate does not settle finish. Second exact ACK releases once; timeout retains unknown barrier.",
    "cases": [
      {
        "file": "tests/voice/realtime-contracts.test.mjs",
        "test": "one immutable interrupt plan deduplicates targets and requires every planned receipt"
      },
      {
        "file": "tests/voice/realtime-lifecycle.test.mjs",
        "test": "wrong cutoff, duplicate receipts and superseded finish cannot release a fresh interrupt plan"
      }
    ]
  },
  {
    "source": "round4-agy.json#2",
    "id": "R4-new-epoch-reprepares",
    "observation": "Same as sol#3; explicitly cover bridge delegation limit rejecting revoked-unused old grants incorrectly, while consumed old grants still prevent a second task.",
    "cases": [
      {
        "file": "tests/voice/realtime-lifecycle.test.mjs",
        "test": "restart of completed preparation parked by clear requires reconciliation and new-epoch preparation"
      },
      {
        "file": "tests/voice/realtime-lifecycle.test.mjs",
        "test": "a revoked same-epoch grant still blocks a new delegation until authoritative retirement"
      },
      {
        "file": "tests/voice/providers.test.mjs",
        "test": "grant consumption is durable: duplicate new call IDs inspect, changed payload and no-grant reject"
      }
    ]
  },
  {
    "source": "round4-agy.json#3",
    "id": "R4-retirement-host-time",
    "observation": "Forward wall spike/correction: retirement uses shared host time, late ACK past 30 seconds rejects, ordering/eviction matches session-retired generations.",
    "cases": [
      {
        "file": "tests/voice/clock-contracts.test.mjs",
        "test": "Realtime retirement uses the shared host clock and expires late ACK retention"
      },
      {
        "file": "tests/voice/realtime-redesign-regressions.test.mjs",
        "test": "retirement ordering and eviction match the session host clock across wall correction"
      }
    ]
  },
  {
    "source": "round4-agy.json#4",
    "id": "R4-live-clear-contract",
    "observation": "Live cascade caller passes stable explicit interruption ID. Type/controlled harness check catches a missing ID without a paid call; bounded live cascade still clears.",
    "cases": [
      {
        "file": "tests/live/harness.test.mjs",
        "test": "live cascade passes a stable explicit interruption identity"
      }
    ]
  },
  {
    "source": "refinement#N-sync-send-callbacks",
    "id": "N-sync-send-callbacks",
    "observation": "send synchronously invokes created, done and clear callbacks: InvocationStarted precedes all of them, completion cannot overwrite terminal facts, no nested journal lock acquisition occurs",
    "cases": [
      {
        "file": "tests/voice/realtime-queue.test.mjs",
        "test": "synchronous send receipts and terminal media settle before held transport completion"
      },
      {
        "file": "tests/voice/realtime-lifecycle.test.mjs",
        "test": "clear and finish reentered from send retain synchronous create invocation before its journal notification"
      }
    ]
  },
  {
    "source": "refinement#N-reentrant-publication",
    "id": "N-reentrant-publication",
    "observation": "onAudio/onCaption/onGap/stopRenderer call clear, drained, receive, finish or close; each callback runs outside the pump and the next publication needs fresh admission",
    "cases": [
      {
        "file": "tests/voice/realtime-queue.test.mjs",
        "test": "clear called inside publication revokes the next callback before it begins"
      }
    ]
  },
  {
    "source": "refinement#N-public-clear-boundary",
    "id": "N-public-clear-boundary",
    "observation": "after accepted control intent, direct provider.clear reaches the pump while an adapter commit is held; no outer session withFence delays it; rejected/replayed intents add no effects",
    "cases": [
      {
        "file": "tests/voice/realtime-queue.test.mjs",
        "test": "public interrupt enters adapter clear directly and fences media while its journal request is held"
      }
    ]
  },
  {
    "source": "refinement#N-plan-pending",
    "id": "N-plan-pending",
    "observation": "clear fences immediately, durable clear captures the latest generation/ACK set, finish waits for plan commit, duplicate supersession cannot capture later playback",
    "cases": [
      {
        "file": "tests/voice/realtime-contracts.test.mjs",
        "test": "one immutable interrupt plan deduplicates targets and requires every planned receipt"
      },
      {
        "file": "tests/voice/realtime-lifecycle.test.mjs",
        "test": "wrong cutoff, duplicate receipts and superseded finish cannot release a fresh interrupt plan"
      }
    ]
  },
  {
    "source": "refinement#N-capability-binding",
    "id": "N-capability-binding",
    "observation": "missing/forged/cross-journal/wrong-fence scopes and tool permits reject without writes; same-store different wrappers are explicitly rejected",
    "cases": [
      {
        "file": "tests/voice/authority-contracts.test.mjs",
        "test": "scoped grant rejects missing, cloned and cross-journal authority before a transaction"
      },
      {
        "file": "tests/voice/authority-contracts.test.mjs",
        "test": "terminal tool callback requires exact live capability and strips it before JSON copying"
      }
    ]
  },
  {
    "source": "refinement#N-guard-outcomes",
    "id": "N-guard-outcomes",
    "observation": "unsupported hosts, including no-prepareResponse configurations, reject attach with zero transport writes; expired/stale candidate commits no authority/envelope and frees the transaction slot; lease loss, storage failure and lost notification take their distinct paths",
    "cases": [
      {
        "file": "tests/voice/clock-contracts.test.mjs",
        "test": "Realtime qualifies guard and current-state writer even without preparation"
      },
      {
        "file": "tests/voice/clock-contracts.test.mjs",
        "test": "guarded journal refuses a held candidate without committing state or envelopes"
      },
      {
        "file": "tests/voice/authority-contracts.test.mjs",
        "test": "scoped storage failure closes positive authority and reports its distinct outcome"
      },
      {
        "file": "tests/voice/authority-contracts.test.mjs",
        "test": "scoped lease-lost failure closes positive authority and reports its distinct outcome"
      }
    ]
  },
  {
    "source": "refinement#N-terminal-tool-authority",
    "id": "N-terminal-tool-authority",
    "observation": "completed response with matching live permit invokes once; no remaining activeResponseId check rejects it; restart-before-hydration or a delayed expired callback cannot execute",
    "cases": [
      {
        "file": "tests/voice/authority-contracts.test.mjs",
        "test": "terminal tool callback requires exact live capability and strips it before JSON copying"
      },
      {
        "file": "tests/voice/authority-contracts.test.mjs",
        "test": "a new adapter incarnation invalidates a live tool at guarded commit before native work"
      },
      {
        "file": "tests/voice/realtime-lifecycle.test.mjs",
        "test": "terminal tool permit rejects changed completed arguments before any native callback"
      }
    ]
  },
  {
    "source": "refinement#N-consumed-task-inspection",
    "id": "N-consumed-task-inspection",
    "observation": "operationRef inspection across a retired epoch remains authorized, while a consumed old grant cannot admit a second task",
    "cases": [
      {
        "file": "tests/voice/providers.test.mjs",
        "test": "grant consumption is durable: duplicate new call IDs inspect, changed payload and no-grant reject"
      },
      {
        "file": "tests/voice/realtime-redesign-regressions.test.mjs",
        "test": "consumed task inspection survives epoch retirement without admitting a second task"
      }
    ]
  },
  {
    "source": "refinement#N-stale-commit-merge",
    "id": "N-stale-commit-merge",
    "observation": "held commit/result crosses clear, expiry and independent ACK/task updates; receipts assimilate once, current gates remain closed, latest shared fields survive read-back",
    "cases": [
      {
        "file": "tests/voice/realtime-queue.test.mjs",
        "test": "clear, scope expiry and ACK advancement survive a held scoped commit result"
      },
      {
        "file": "tests/voice/realtime-lifecycle.test.mjs",
        "test": "uninvoked create retirement keeps its receipt and refuses the delayed old writer after a fresh attempt"
      }
    ]
  },
  {
    "source": "refinement#N-offline-replacement-owner",
    "id": "N-offline-replacement-owner",
    "observation": "same-fence replacement succeeds after durable epoch advancement even if old close is held/fails; a lost owner needs higher fence plus new epoch; held old preparation/writer entry cannot write in new epoch, including through different wrappers",
    "cases": [
      {
        "file": "tests/voice/realtime-lifecycle.test.mjs",
        "test": "higher fence takeover advances epoch before replacement and refuses lost-owner work"
      },
      {
        "file": "tests/voice/realtime-lifecycle.test.mjs",
        "test": "replacement requires committed epoch advancement and retains unknown effects with old close held"
      },
      {
        "file": "tests/voice/realtime-lifecycle.test.mjs",
        "test": "real session transport-lost replaces the epoch at the same fence with old close held and failing"
      },
      {
        "file": "tests/voice/realtime-lifecycle.test.mjs",
        "test": "real session blocked-resume replaces the epoch at the same fence with old close held and failing"
      },
      {
        "file": "tests/voice/realtime-lifecycle.test.mjs",
        "test": "committed epoch invalidation fences held prepare through another wrapper"
      },
      {
        "file": "tests/voice/realtime-lifecycle.test.mjs",
        "test": "committed epoch invalidation fences held writer through another wrapper"
      },
      {
        "file": "tests/voice/realtime-lifecycle.test.mjs",
        "test": "committed epoch invalidation fences held commit through another wrapper"
      }
    ]
  },
  {
    "source": "refinement#N-sideband-receipts",
    "id": "N-sideband-receipts",
    "observation": "done-before-cleared retains buffer response identity; wrong/missing response ID, duplicate receipt, stopped-as-clear, known-drained and missing-receipt timeout/replacement follow explicit rules",
    "cases": [
      {
        "file": "tests/voice/realtime-lifecycle.test.mjs",
        "test": "sideband done and stopped cannot substitute for the captured clear receipt"
      },
      {
        "file": "tests/voice/realtime-lifecycle.test.mjs",
        "test": "sideband positively drained buffer before clear needs no new cleared receipt"
      }
    ]
  },
  {
    "source": "refinement#N-correlated-errors",
    "id": "N-correlated-errors",
    "observation": "error.error.event_id selects the exact effect; server event ID does not; invoked create error stays unknown, cancel after known terminal is benign, unrelated empty-commit/error does not demote current response",
    "cases": [
      {
        "file": "tests/voice/realtime-lifecycle.test.mjs",
        "test": "only nested exact client error correlation changes an outstanding create to unknown"
      },
      {
        "file": "tests/voice/realtime-lifecycle.test.mjs",
        "test": "uncorrelated errors and cancel rejection after known terminal preserve active next response"
      }
    ]
  },
  {
    "source": "refinement#N-finish-before-preparation",
    "id": "N-finish-before-preparation",
    "observation": "finish before the pending in-process preparation settles resumes that same attempt without a second callback; success while interrupted promotes once, expiry never restores authority",
    "cases": [
      {
        "file": "tests/voice/realtime-lifecycle.test.mjs",
        "test": "finish preserves one pending preparation and parks scoped context behind clear"
      },
      {
        "file": "tests/voice/realtime-lifecycle.test.mjs",
        "test": "parked context expires with effect none and does not gain an interrupt grace period"
      }
    ]
  },
  {
    "source": "redesign-c1#sol-0",
    "id": "C1-FIFO",
    "observation": "FIFO preserves causal evidence and admission boundaries.",
    "cases": [
      {
        "file": "tests/voice/realtime-c1-regressions.test.mjs",
        "test": "stale receipt retry preserves created before terminal and latest clear ownership"
      },
      {
        "file": "tests/voice/realtime-c1-regressions.test.mjs",
        "test": "clear as first call initializes before taking the durable barrier"
      }
    ]
  },
  {
    "source": "redesign-c1#agy-0",
    "id": "C1-FIFO",
    "observation": "FIFO preserves causal evidence and admission boundaries.",
    "cases": [
      {
        "file": "tests/voice/realtime-c1-regressions.test.mjs",
        "test": "stale receipt retry preserves created before terminal and latest clear ownership"
      },
      {
        "file": "tests/voice/realtime-c1-regressions.test.mjs",
        "test": "clear as first call initializes before taking the durable barrier"
      }
    ]
  },
  {
    "source": "redesign-c1#agy1-0",
    "id": "C1-FIFO",
    "observation": "FIFO preserves causal evidence and admission boundaries.",
    "cases": [
      {
        "file": "tests/voice/realtime-c1-regressions.test.mjs",
        "test": "stale receipt retry preserves created before terminal and latest clear ownership"
      },
      {
        "file": "tests/voice/realtime-c1-regressions.test.mjs",
        "test": "clear as first call initializes before taking the durable barrier"
      }
    ]
  },
  {
    "source": "redesign-c1#agy-2",
    "id": "C1-invocation",
    "observation": "invocation preserves causal evidence and admission boundaries.",
    "cases": [
      {
        "file": "tests/voice/realtime-c1-regressions.test.mjs",
        "test": "a committed passive snapshot cannot erase physical create invocation evidence"
      },
      {
        "file": "tests/voice/realtime-c1-regressions.test.mjs",
        "test": "invocation evidence survives an unrelated commit before the invoked receipt"
      }
    ]
  },
  {
    "source": "redesign-c1#agy1-1",
    "id": "C1-invocation",
    "observation": "invocation preserves causal evidence and admission boundaries.",
    "cases": [
      {
        "file": "tests/voice/realtime-c1-regressions.test.mjs",
        "test": "a committed passive snapshot cannot erase physical create invocation evidence"
      },
      {
        "file": "tests/voice/realtime-c1-regressions.test.mjs",
        "test": "invocation evidence survives an unrelated commit before the invoked receipt"
      }
    ]
  },
  {
    "source": "redesign-c1#agy-3",
    "id": "C1-clear-merge",
    "observation": "clear merge preserves causal evidence and admission boundaries.",
    "cases": [
      {
        "file": "tests/voice/realtime-c1-regressions.test.mjs",
        "test": "clear confirmation and release survive a safety generation advance"
      },
      {
        "file": "tests/voice/realtime-c1-regressions.test.mjs",
        "test": "admission refusal removes the speculative local clear barrier"
      }
    ]
  },
  {
    "source": "redesign-c1#agy1-3",
    "id": "C1-clear-merge",
    "observation": "clear merge preserves causal evidence and admission boundaries.",
    "cases": [
      {
        "file": "tests/voice/realtime-c1-regressions.test.mjs",
        "test": "clear confirmation and release survive a safety generation advance"
      },
      {
        "file": "tests/voice/realtime-c1-regressions.test.mjs",
        "test": "admission refusal removes the speculative local clear barrier"
      }
    ]
  },
  {
    "source": "redesign-c1#sol-4",
    "id": "C1-request-expiry",
    "observation": "request expiry preserves causal evidence and admission boundaries.",
    "cases": [
      {
        "file": "tests/voice/realtime-c1-regressions.test.mjs",
        "test": "expired queued and pending commands never acquire a later writer permit"
      }
    ]
  },
  {
    "source": "redesign-c1#agy-1",
    "id": "C1-request-expiry",
    "observation": "request expiry preserves causal evidence and admission boundaries.",
    "cases": [
      {
        "file": "tests/voice/realtime-c1-regressions.test.mjs",
        "test": "expired queued and pending commands never acquire a later writer permit"
      }
    ]
  },
  {
    "source": "redesign-c1#agy1-4",
    "id": "C1-request-expiry",
    "observation": "request expiry preserves causal evidence and admission boundaries.",
    "cases": [
      {
        "file": "tests/voice/realtime-c1-regressions.test.mjs",
        "test": "expired queued and pending commands never acquire a later writer permit"
      }
    ]
  },
  {
    "source": "redesign-c1#opus-0",
    "id": "C1-reconciliation",
    "observation": "reconciliation preserves causal evidence and admission boundaries.",
    "cases": [
      {
        "file": "tests/voice/realtime-c1-regressions.test.mjs",
        "test": "overflow terminal clears reconciliation and preserves the next input"
      },
      {
        "file": "tests/voice/realtime-c1-regressions.test.mjs",
        "test": "matching terminal resolves provider expiry without unrelated active frames reopening admission"
      },
      {
        "file": "tests/voice/realtime-c1-regressions.test.mjs",
        "test": "active reconciliation during clear cancels and clears the discovered response"
      },
      {
        "file": "tests/voice/realtime-c1-regressions.test.mjs",
        "test": "expired queued and pending commands never acquire a later writer permit"
      }
    ]
  },
  {
    "source": "redesign-c1#sol-8",
    "id": "C1-reconciliation",
    "observation": "reconciliation preserves causal evidence and admission boundaries.",
    "cases": [
      {
        "file": "tests/voice/realtime-c1-regressions.test.mjs",
        "test": "overflow terminal clears reconciliation and preserves the next input"
      },
      {
        "file": "tests/voice/realtime-c1-regressions.test.mjs",
        "test": "matching terminal resolves provider expiry without unrelated active frames reopening admission"
      },
      {
        "file": "tests/voice/realtime-c1-regressions.test.mjs",
        "test": "active reconciliation during clear cancels and clears the discovered response"
      },
      {
        "file": "tests/voice/realtime-c1-regressions.test.mjs",
        "test": "expired queued and pending commands never acquire a later writer permit"
      }
    ]
  },
  {
    "source": "redesign-c1#agy-9",
    "id": "C1-reconciliation",
    "observation": "reconciliation preserves causal evidence and admission boundaries.",
    "cases": [
      {
        "file": "tests/voice/realtime-c1-regressions.test.mjs",
        "test": "overflow terminal clears reconciliation and preserves the next input"
      },
      {
        "file": "tests/voice/realtime-c1-regressions.test.mjs",
        "test": "matching terminal resolves provider expiry without unrelated active frames reopening admission"
      },
      {
        "file": "tests/voice/realtime-c1-regressions.test.mjs",
        "test": "active reconciliation during clear cancels and clears the discovered response"
      },
      {
        "file": "tests/voice/realtime-c1-regressions.test.mjs",
        "test": "expired queued and pending commands never acquire a later writer permit"
      }
    ]
  },
  {
    "source": "redesign-c1#sol-1",
    "id": "C1-sideband",
    "observation": "sideband preserves causal evidence and admission boundaries.",
    "cases": [
      {
        "file": "tests/voice/realtime-c1-regressions.test.mjs",
        "test": "late sideband response owner requires its exact buffer clear receipt"
      }
    ]
  },
  {
    "source": "redesign-c1#agy-6",
    "id": "C1-sideband",
    "observation": "sideband preserves causal evidence and admission boundaries.",
    "cases": [
      {
        "file": "tests/voice/realtime-c1-regressions.test.mjs",
        "test": "late sideband response owner requires its exact buffer clear receipt"
      }
    ]
  },
  {
    "source": "redesign-c1#agy1-5",
    "id": "C1-sideband",
    "observation": "sideband preserves causal evidence and admission boundaries.",
    "cases": [
      {
        "file": "tests/voice/realtime-c1-regressions.test.mjs",
        "test": "late sideband response owner requires its exact buffer clear receipt"
      }
    ]
  },
  {
    "source": "redesign-c1#sol-2",
    "id": "C1-session-fence",
    "observation": "session fence preserves causal evidence and admission boundaries.",
    "cases": [
      {
        "file": "tests/voice/realtime-c1-session.test.mjs",
        "test": "direct provider interruption is fenced and bounded"
      }
    ]
  },
  {
    "source": "redesign-c1#agy1-2",
    "id": "C1-session-fence",
    "observation": "session fence preserves causal evidence and admission boundaries.",
    "cases": [
      {
        "file": "tests/voice/realtime-c1-session.test.mjs",
        "test": "direct provider interruption is fenced and bounded"
      }
    ]
  },
  {
    "source": "redesign-c1#sol-3",
    "id": "C1-frozen-truncate",
    "observation": "frozen truncate preserves causal evidence and admission boundaries.",
    "cases": [
      {
        "file": "tests/voice/realtime-c1-session.test.mjs",
        "test": "superseding session interrupt reuses frozen truncate evidence after a late played ACK"
      }
    ]
  },
  {
    "source": "redesign-c1#agy-4",
    "id": "C1-frozen-truncate",
    "observation": "frozen truncate preserves causal evidence and admission boundaries.",
    "cases": [
      {
        "file": "tests/voice/realtime-c1-session.test.mjs",
        "test": "superseding session interrupt reuses frozen truncate evidence after a late played ACK"
      }
    ]
  },
  {
    "source": "redesign-c1#agy1-6",
    "id": "C1-frozen-truncate",
    "observation": "frozen truncate preserves causal evidence and admission boundaries.",
    "cases": [
      {
        "file": "tests/voice/realtime-c1-session.test.mjs",
        "test": "superseding session interrupt reuses frozen truncate evidence after a late played ACK"
      }
    ]
  },
  {
    "source": "redesign-c1#sol-5",
    "id": "C1-cancel-preparation",
    "observation": "cancel preparation preserves causal evidence and admission boundaries.",
    "cases": [
      {
        "file": "tests/voice/realtime-c1-regressions.test.mjs",
        "test": "plain cancel cannot be undone by a late preparation callback"
      }
    ]
  },
  {
    "source": "redesign-c1#agy-5",
    "id": "C1-prepared-proof",
    "observation": "prepared proof preserves causal evidence and admission boundaries.",
    "cases": [
      {
        "file": "tests/voice/realtime-c1-regressions.test.mjs",
        "test": "completed preparation proof survives its callback deadline while interrupted"
      }
    ]
  },
  {
    "source": "redesign-c1#agy1-7",
    "id": "C1-prepared-proof",
    "observation": "prepared proof preserves causal evidence and admission boundaries.",
    "cases": [
      {
        "file": "tests/voice/realtime-c1-regressions.test.mjs",
        "test": "completed preparation proof survives its callback deadline while interrupted"
      }
    ]
  },
  {
    "source": "redesign-c1#agy-8",
    "id": "C1-context-parking",
    "observation": "context parking preserves causal evidence and admission boundaries.",
    "cases": [
      {
        "file": "tests/voice/realtime-c1-regressions.test.mjs",
        "test": "preparation context parks at clear and retains the original deadline expire=false"
      },
      {
        "file": "tests/voice/realtime-c1-regressions.test.mjs",
        "test": "preparation context parks at clear and retains the original deadline expire=true"
      }
    ]
  },
  {
    "source": "redesign-c1#agy-13",
    "id": "C1-context-parking",
    "observation": "context parking preserves causal evidence and admission boundaries.",
    "cases": [
      {
        "file": "tests/voice/realtime-c1-regressions.test.mjs",
        "test": "preparation context parks at clear and retains the original deadline expire=false"
      },
      {
        "file": "tests/voice/realtime-c1-regressions.test.mjs",
        "test": "preparation context parks at clear and retains the original deadline expire=true"
      }
    ]
  },
  {
    "source": "redesign-c1#agy1-8",
    "id": "C1-context-parking",
    "observation": "context parking preserves causal evidence and admission boundaries.",
    "cases": [
      {
        "file": "tests/voice/realtime-c1-regressions.test.mjs",
        "test": "preparation context parks at clear and retains the original deadline expire=false"
      },
      {
        "file": "tests/voice/realtime-c1-regressions.test.mjs",
        "test": "preparation context parks at clear and retains the original deadline expire=true"
      }
    ]
  },
  {
    "source": "redesign-c1#agy-10",
    "id": "C1-preparation-refusal",
    "observation": "preparation refusal preserves causal evidence and admission boundaries.",
    "cases": [
      {
        "file": "tests/voice/realtime-c1-regressions.test.mjs",
        "test": "overflow terminal clears reconciliation and preserves the next input"
      },
      {
        "file": "tests/voice/realtime-c1-regressions.test.mjs",
        "test": "refused preparation cannot become a successful scope-free callback"
      }
    ]
  },
  {
    "source": "redesign-c1#agy1-10",
    "id": "C1-preparation-refusal",
    "observation": "preparation refusal preserves causal evidence and admission boundaries.",
    "cases": [
      {
        "file": "tests/voice/realtime-c1-regressions.test.mjs",
        "test": "overflow terminal clears reconciliation and preserves the next input"
      },
      {
        "file": "tests/voice/realtime-c1-regressions.test.mjs",
        "test": "refused preparation cannot become a successful scope-free callback"
      }
    ]
  },
  {
    "source": "redesign-c1#agy1-12",
    "id": "C1-grant-settlement",
    "observation": "grant settlement preserves causal evidence and admission boundaries.",
    "cases": [
      {
        "file": "tests/voice/realtime-c1-regressions.test.mjs",
        "test": "preparation expiry reports an already committed grant truthfully"
      }
    ]
  },
  {
    "source": "redesign-c1#sol-7",
    "id": "C1-input-order",
    "observation": "input order preserves causal evidence and admission boundaries.",
    "cases": [
      {
        "file": "tests/voice/realtime-c1-regressions.test.mjs",
        "test": "policy callbacks admit turns in provider commit order"
      }
    ]
  },
  {
    "source": "redesign-c1#sol-6",
    "id": "C1-completion-context",
    "observation": "completion context preserves causal evidence and admission boundaries.",
    "cases": [
      {
        "file": "tests/voice/realtime-c1-regressions.test.mjs",
        "test": "completion narration waits for successful context and refuses an interrupt boundary"
      }
    ]
  },
  {
    "source": "redesign-c1#agy-7",
    "id": "C1-completion-context",
    "observation": "completion context preserves causal evidence and admission boundaries.",
    "cases": [
      {
        "file": "tests/voice/realtime-c1-regressions.test.mjs",
        "test": "completion narration waits for successful context and refuses an interrupt boundary"
      }
    ]
  },
  {
    "source": "redesign-c1#agy1-9",
    "id": "C1-completion-context",
    "observation": "completion context preserves causal evidence and admission boundaries.",
    "cases": [
      {
        "file": "tests/voice/realtime-c1-regressions.test.mjs",
        "test": "completion narration waits for successful context and refuses an interrupt boundary"
      }
    ]
  },
  {
    "source": "redesign-c1#agy1-13",
    "id": "C1-reconcile-interrupt",
    "observation": "reconcile interrupt preserves causal evidence and admission boundaries.",
    "cases": [
      {
        "file": "tests/voice/realtime-c1-regressions.test.mjs",
        "test": "active reconciliation during clear cancels and clears the discovered response"
      }
    ]
  },
  {
    "source": "redesign-c1#agy-12",
    "id": "C1-nullable-error",
    "observation": "nullable error preserves causal evidence and admission boundaries.",
    "cases": [
      {
        "file": "tests/voice/realtime-c1-protocol.test.mjs",
        "test": "nullable provider error fields produce a provider gap"
      }
    ]
  },
  {
    "source": "redesign-c1#agy1-11",
    "id": "C1-nullable-error",
    "observation": "nullable error preserves causal evidence and admission boundaries.",
    "cases": [
      {
        "file": "tests/voice/realtime-c1-protocol.test.mjs",
        "test": "nullable provider error fields produce a provider gap"
      }
    ]
  },
  {
    "source": "redesign-c1#agy-11",
    "id": "C1-context-time",
    "observation": "context time preserves causal evidence and admission boundaries.",
    "cases": [
      {
        "file": "tests/voice/realtime-c1-regressions.test.mjs",
        "test": "context continuation uses commit time rather than rewinding the provider clock"
      }
    ]
  },
  {
    "source": "redesign-c1#sol-9",
    "id": "C1-drain-credit",
    "observation": "drain credit preserves causal evidence and admission boundaries.",
    "cases": [
      {
        "file": "tests/voice/realtime-c1-regressions.test.mjs",
        "test": "drain cannot spend reserved unpublished audio"
      }
    ]
  },
  {
    "source": "redesign-c2#agy-2",
    "id": "C2-overflow",
    "observation": "overflow preserves causal ownership and observable completion.",
    "cases": [
      {
        "file": "tests/voice/realtime-c2-regressions.test.mjs",
        "test": "overflow queued behind its terminal cannot fence an idle successor"
      }
    ]
  },
  {
    "source": "redesign-c2#sol-1",
    "id": "C2-overflow",
    "observation": "overflow preserves causal ownership and observable completion.",
    "cases": [
      {
        "file": "tests/voice/realtime-c2-regressions.test.mjs",
        "test": "overflow queued behind its terminal cannot fence an idle successor"
      }
    ]
  },
  {
    "source": "redesign-c2#agy-0",
    "id": "C2-finish-errors",
    "observation": "finish errors preserves causal ownership and observable completion.",
    "cases": [
      {
        "file": "tests/voice/realtime-c2-regressions.test.mjs",
        "test": "finish rejects storage refusal and deadline instead of reporting success"
      }
    ]
  },
  {
    "source": "redesign-c2#agy-5",
    "id": "C2-authority-settlement",
    "observation": "authority settlement preserves causal ownership and observable completion.",
    "cases": [
      {
        "file": "tests/voice/realtime-c2-regressions.test.mjs",
        "test": "fault rejects pending and queued authority requests"
      }
    ]
  },
  {
    "source": "redesign-c2#sol-2",
    "id": "C2-authority-settlement",
    "observation": "authority settlement preserves causal ownership and observable completion.",
    "cases": [
      {
        "file": "tests/voice/realtime-c2-regressions.test.mjs",
        "test": "fault rejects pending and queued authority requests"
      }
    ]
  },
  {
    "source": "redesign-c2#agy-4",
    "id": "C2-committed-facts",
    "observation": "committed facts preserves causal ownership and observable completion.",
    "cases": [
      {
        "file": "tests/voice/realtime-c2-regressions.test.mjs",
        "test": "provider expiry during committed readback preserves created and terminal recovery"
      },
      {
        "file": "tests/voice/realtime-c2-regressions.test.mjs",
        "test": "committed created and terminal facts survive newer safety generations"
      }
    ]
  },
  {
    "source": "redesign-c2#agy-1",
    "id": "C2-cancel-preparation",
    "observation": "cancel preparation preserves causal ownership and observable completion.",
    "cases": [
      {
        "file": "tests/voice/realtime-c2-regressions.test.mjs",
        "test": "cancelled preparation never releases parked grant context after finish"
      }
    ]
  },
  {
    "source": "redesign-c2#sol-8",
    "id": "C2-idle-promotion",
    "observation": "idle promotion preserves causal ownership and observable completion.",
    "cases": [
      {
        "file": "tests/voice/realtime-c2-regressions.test.mjs",
        "test": "failed preparation promotes an accepted successor without another event"
      }
    ]
  },
  {
    "source": "redesign-c2#sol-5",
    "id": "C2-input-barrier",
    "observation": "input barrier preserves causal ownership and observable completion.",
    "cases": [
      {
        "file": "tests/voice/realtime-c2-regressions.test.mjs",
        "test": "policy for prior input preserves the next utterance commit barrier"
      },
      {
        "file": "tests/voice/realtime-c2-regressions.test.mjs",
        "test": "a duplicate prior commit cannot clear a newer identified speech barrier"
      }
    ]
  },
  {
    "source": "redesign-c2#sol-4",
    "id": "C2-policy-slots",
    "observation": "policy slots preserves causal ownership and observable completion.",
    "cases": [
      {
        "file": "tests/voice/realtime-c2-regressions.test.mjs",
        "test": "duplicate input commits settle individually and release policy slots"
      },
      {
        "file": "tests/voice/realtime-c2-regressions.test.mjs",
        "test": "refused input deletion retries and policy admission refusal releases its successor"
      }
    ]
  },
  {
    "source": "redesign-c2#agy-7",
    "id": "C2-policy-slots",
    "observation": "policy slots preserves causal ownership and observable completion.",
    "cases": [
      {
        "file": "tests/voice/realtime-c2-regressions.test.mjs",
        "test": "duplicate input commits settle individually and release policy slots"
      },
      {
        "file": "tests/voice/realtime-c2-regressions.test.mjs",
        "test": "refused input deletion retries and policy admission refusal releases its successor"
      }
    ]
  },
  {
    "source": "redesign-c2#opus2-0",
    "id": "C2-cancel-error-owner",
    "observation": "cancel error owner preserves causal ownership and observable completion.",
    "cases": [
      {
        "file": "tests/voice/realtime-c2-regressions.test.mjs",
        "test": "unowned cancel errors preserve idle and active response admission"
      },
      {
        "file": "tests/voice/realtime-c2-regressions.test.mjs",
        "test": "late cancel error after authoritative settlement cannot require reconciliation without a response identity"
      }
    ]
  },
  {
    "source": "redesign-c2#agy-3",
    "id": "C2-cancel-error-owner",
    "observation": "cancel error owner preserves causal ownership and observable completion.",
    "cases": [
      {
        "file": "tests/voice/realtime-c2-regressions.test.mjs",
        "test": "unowned cancel errors preserve idle and active response admission"
      },
      {
        "file": "tests/voice/realtime-c2-regressions.test.mjs",
        "test": "late cancel error after authoritative settlement cannot require reconciliation without a response identity"
      }
    ]
  },
  {
    "source": "redesign-c2#sol-7",
    "id": "C2-cancel-error-owner",
    "observation": "cancel error owner preserves causal ownership and observable completion.",
    "cases": [
      {
        "file": "tests/voice/realtime-c2-regressions.test.mjs",
        "test": "unowned cancel errors preserve idle and active response admission"
      },
      {
        "file": "tests/voice/realtime-c2-regressions.test.mjs",
        "test": "late cancel error after authoritative settlement cannot require reconciliation without a response identity"
      }
    ]
  },
  {
    "source": "redesign-c2#agy-6",
    "id": "C2-cancel-intent",
    "observation": "cancel intent preserves causal ownership and observable completion.",
    "cases": [
      {
        "file": "tests/voice/realtime-c2-regressions.test.mjs",
        "test": "cancel intent survives unknown create and late creation rearms cancellation"
      }
    ]
  },
  {
    "source": "redesign-c2#sol-6",
    "id": "C2-cancel-intent",
    "observation": "cancel intent preserves causal ownership and observable completion.",
    "cases": [
      {
        "file": "tests/voice/realtime-c2-regressions.test.mjs",
        "test": "cancel intent survives unknown create and late creation rearms cancellation"
      }
    ]
  },
  {
    "source": "redesign-c2#sol-3",
    "id": "C2-reconcile-deadline",
    "observation": "reconcile deadline preserves causal ownership and observable completion.",
    "cases": [
      {
        "file": "tests/voice/realtime-c2-regressions.test.mjs",
        "test": "active proof keeps recovered audio after the expired create timer"
      }
    ]
  },
  {
    "source": "redesign-c2#opus1-0",
    "id": "C2-refused-writes",
    "observation": "refused writes preserves causal ownership and observable completion.",
    "cases": [
      {
        "file": "tests/voice/realtime-c2-regressions.test.mjs",
        "test": "refused safety writes and completion context retry with fresh correlation"
      },
      {
        "file": "tests/voice/realtime-c2-regressions.test.mjs",
        "test": "refused input deletion retries and policy admission refusal releases its successor"
      },
      {
        "file": "tests/voice/realtime-c2-regressions.test.mjs",
        "test": "completion context retries a refused write and preserves successful replay evidence"
      }
    ]
  },
  {
    "source": "redesign-c2#opus1-1",
    "id": "C2-refused-writes",
    "observation": "refused writes preserves causal ownership and observable completion.",
    "cases": [
      {
        "file": "tests/voice/realtime-c2-regressions.test.mjs",
        "test": "refused safety writes and completion context retry with fresh correlation"
      },
      {
        "file": "tests/voice/realtime-c2-regressions.test.mjs",
        "test": "refused input deletion retries and policy admission refusal releases its successor"
      },
      {
        "file": "tests/voice/realtime-c2-regressions.test.mjs",
        "test": "completion context retries a refused write and preserves successful replay evidence"
      }
    ]
  },
  {
    "source": "redesign-c2#agy-8",
    "id": "C2-refused-writes",
    "observation": "refused writes preserves causal ownership and observable completion.",
    "cases": [
      {
        "file": "tests/voice/realtime-c2-regressions.test.mjs",
        "test": "refused safety writes and completion context retry with fresh correlation"
      },
      {
        "file": "tests/voice/realtime-c2-regressions.test.mjs",
        "test": "refused input deletion retries and policy admission refusal releases its successor"
      },
      {
        "file": "tests/voice/realtime-c2-regressions.test.mjs",
        "test": "completion context retries a refused write and preserves successful replay evidence"
      }
    ]
  },
  {
    "source": "redesign-c2#sol-9",
    "id": "C2-public-operations",
    "observation": "public operations preserves causal ownership and observable completion.",
    "cases": [
      {
        "file": "tests/voice/realtime-c2-regressions.test.mjs",
        "test": "public replay includes provider operation intents and observations"
      }
    ]
  },
  {
    "source": "redesign-c2#sol-10",
    "id": "C2-reconcile-validation",
    "observation": "reconcile validation preserves causal ownership and observable completion.",
    "cases": [
      {
        "file": "tests/voice/realtime-c2-regressions.test.mjs",
        "test": "active reconciliation retires the create deadline and rejects invalid proof"
      }
    ]
  },
  {
    "source": "redesign-c2#sol-0",
    "id": "C2-capture-revocation",
    "observation": "capture revocation preserves causal ownership and observable completion.",
    "cases": [
      {
        "file": "tests/voice/realtime-c2-regressions.test.mjs",
        "test": "mute and media retirement revoke microphone admission at the queued physical writer"
      },
      {
        "file": "tests/voice/realtime-c2-regressions.test.mjs",
        "test": "Deepgram queued PCM and buffered tails honor capture revocation"
      }
    ]
  },
  {
    "source": "redesign-c3#opus1-0",
    "id": "C3-cancel-media",
    "observation": "Confirmed regression: cancel ingress suppresses audio already queued for persistence.",
    "cases": [
      {
        "file": "tests/voice/realtime-c3-regressions.test.mjs",
        "test": "cancel ingress suppresses audio already queued for persistence"
      },
      {
        "file": "tests/voice/realtime-interleavings.test.mjs",
        "test": "seeded cancel and policy schedules preserve ingress fences and input priority"
      },
      {
        "file": "tests/voice/realtime-model.test.mjs",
        "test": "admission statecharts fence physical effects and require positive completion evidence"
      }
    ]
  },
  {
    "source": "redesign-c3#opus2-0",
    "id": "C3-renderer-credit",
    "observation": "Confirmed regression: renderer stop releases discarded audio credit for the next response.",
    "cases": [
      {
        "file": "tests/voice/realtime-c3-regressions.test.mjs",
        "test": "renderer stop releases discarded audio credit for the next response"
      },
      {
        "file": "tests/voice/realtime-model.test.mjs",
        "test": "admission statecharts fence physical effects and require positive completion evidence"
      }
    ]
  },
  {
    "source": "redesign-c3#sol-0",
    "id": "C3-capture-entry",
    "observation": "Confirmed regression: Deepgram physical chunks and finalization tails recheck session ownership and playback.",
    "cases": [
      {
        "file": "tests/voice/realtime-c3-regressions.test.mjs",
        "test": "Deepgram physical chunks and finalization tails recheck session ownership and playback"
      },
      {
        "file": "tests/voice/realtime-model.test.mjs",
        "test": "admission statecharts fence physical effects and require positive completion evidence"
      }
    ]
  },
  {
    "source": "redesign-c3#sol-1",
    "id": "C3-direct-plan",
    "observation": "Confirmed regression: direct providers returning plans remain fenced and retire playback.",
    "cases": [
      {
        "file": "tests/voice/realtime-c3-regressions.test.mjs",
        "test": "direct providers returning plans remain fenced and retire playback"
      },
      {
        "file": "tests/voice/realtime-model.test.mjs",
        "test": "admission statecharts fence physical effects and require positive completion evidence"
      }
    ]
  },
  {
    "source": "redesign-c3#sol-2",
    "id": "C3-clear-hydration",
    "observation": "Confirmed regression: completed clear replay as first request leaves the restarted adapter usable.",
    "cases": [
      {
        "file": "tests/voice/realtime-c3-regressions.test.mjs",
        "test": "completed clear replay as first request leaves the restarted adapter usable"
      },
      {
        "file": "tests/voice/realtime-model.test.mjs",
        "test": "admission statecharts fence physical effects and require positive completion evidence"
      }
    ]
  },
  {
    "source": "redesign-c3#sol-3",
    "id": "C3-finish-evidence",
    "observation": "Confirmed regression: finish refuses unknown and unfinished superseded interruption IDs.",
    "cases": [
      {
        "file": "tests/voice/realtime-c3-regressions.test.mjs",
        "test": "finish refuses unknown and unfinished superseded interruption IDs"
      },
      {
        "file": "tests/voice/realtime-model.test.mjs",
        "test": "admission statecharts fence physical effects and require positive completion evidence"
      }
    ]
  },
  {
    "source": "redesign-c3#sol-4",
    "id": "C3-input-policy",
    "observation": "Confirmed regression: pending input policy blocks promotion completion and rejected-input exposure.",
    "cases": [
      {
        "file": "tests/voice/realtime-c3-regressions.test.mjs",
        "test": "pending input policy blocks promotion completion and rejected-input exposure"
      },
      {
        "file": "tests/voice/realtime-c3-regressions.test.mjs",
        "test": "pending input policy holds tool followup and quiet boundary completion"
      },
      {
        "file": "tests/voice/realtime-interleavings.test.mjs",
        "test": "seeded cancel and policy schedules preserve ingress fences and input priority"
      },
      {
        "file": "tests/voice/realtime-model.test.mjs",
        "test": "admission statecharts fence physical effects and require positive completion evidence"
      }
    ]
  },
  {
    "source": "redesign-c3#sol-5",
    "id": "C3-reconcile-identity",
    "observation": "Confirmed regression: reconciliation cannot contradict an observed response identity.",
    "cases": [
      {
        "file": "tests/voice/realtime-c3-regressions.test.mjs",
        "test": "reconciliation cannot contradict an observed response identity"
      },
      {
        "file": "tests/voice/realtime-model.test.mjs",
        "test": "admission statecharts fence physical effects and require positive completion evidence"
      },
      {
        "file": "tests/voice/realtime-model.test.mjs",
        "test": "recovery statechart preserves response identity cancel intent and deadline ownership"
      }
    ]
  },
  {
    "source": "redesign-c3#sol-6",
    "id": "C3-context-validation",
    "observation": "Confirmed regression: invalid grant context leaves no intent and permits corrected retry.",
    "cases": [
      {
        "file": "tests/voice/realtime-c3-regressions.test.mjs",
        "test": "invalid grant context leaves no intent and permits corrected retry"
      },
      {
        "file": "tests/voice/realtime-model.test.mjs",
        "test": "admission statecharts fence physical effects and require positive completion evidence"
      }
    ]
  },
  {
    "source": "redesign-c3#sol-7",
    "id": "C3-asr-retirement",
    "observation": "Confirmed regression: rejected input deletion releases early transcription capacity.",
    "cases": [
      {
        "file": "tests/voice/realtime-c3-regressions.test.mjs",
        "test": "rejected input deletion releases early transcription capacity"
      },
      {
        "file": "tests/voice/realtime-model.test.mjs",
        "test": "admission statecharts fence physical effects and require positive completion evidence"
      }
    ]
  },
  {
    "source": "redesign-c3#agy-0",
    "id": "C3-input-policy",
    "observation": "Confirmed regression: pending input policy blocks promotion completion and rejected-input exposure.",
    "cases": [
      {
        "file": "tests/voice/realtime-c3-regressions.test.mjs",
        "test": "pending input policy blocks promotion completion and rejected-input exposure"
      },
      {
        "file": "tests/voice/realtime-c3-regressions.test.mjs",
        "test": "speech stopped identity preserves the next utterance barrier on old commit replay"
      },
      {
        "file": "tests/voice/realtime-c3-regressions.test.mjs",
        "test": "pending input policy holds tool followup and quiet boundary completion"
      },
      {
        "file": "tests/voice/realtime-interleavings.test.mjs",
        "test": "seeded cancel and policy schedules preserve ingress fences and input priority"
      },
      {
        "file": "tests/voice/realtime-model.test.mjs",
        "test": "admission statecharts fence physical effects and require positive completion evidence"
      }
    ]
  },
  {
    "source": "redesign-c3#agy-1",
    "id": "C3-context-cancel",
    "observation": "Confirmed regression: cancel ingress fences pending private context before physical invocation.",
    "cases": [
      {
        "file": "tests/voice/realtime-c3-regressions.test.mjs",
        "test": "cancel ingress fences pending private context before physical invocation"
      },
      {
        "file": "tests/voice/realtime-model.test.mjs",
        "test": "admission statecharts fence physical effects and require positive completion evidence"
      }
    ]
  },
  {
    "source": "redesign-c3#agy-2",
    "id": "C3-clear-hydration",
    "observation": "Confirmed regression: completed clear replay as first request leaves the restarted adapter usable.",
    "cases": [
      {
        "file": "tests/voice/realtime-c3-regressions.test.mjs",
        "test": "completed clear replay as first request leaves the restarted adapter usable"
      },
      {
        "file": "tests/voice/realtime-model.test.mjs",
        "test": "admission statecharts fence physical effects and require positive completion evidence"
      }
    ]
  },
  {
    "source": "redesign-c3#agy-3",
    "id": "C3-context-retry",
    "observation": "Confirmed regression: refused scoped context retries physically instead of reporting empty success.",
    "cases": [
      {
        "file": "tests/voice/realtime-c3-regressions.test.mjs",
        "test": "refused scoped context retries physically instead of reporting empty success"
      },
      {
        "file": "tests/voice/realtime-model.test.mjs",
        "test": "admission statecharts fence physical effects and require positive completion evidence"
      }
    ]
  },
  {
    "source": "redesign-c3#agy-4",
    "id": "C3-completion-evidence",
    "observation": "Confirmed regression: completion correlated failure survives writer settlement and retry cannot claim success.",
    "cases": [
      {
        "file": "tests/voice/realtime-c3-regressions.test.mjs",
        "test": "completion correlated failure survives writer settlement and retry cannot claim success"
      },
      {
        "file": "tests/voice/realtime-c3-regressions.test.mjs",
        "test": "completion retry with invoked unknown context reports false"
      },
      {
        "file": "tests/voice/realtime-model.test.mjs",
        "test": "admission statecharts fence physical effects and require positive completion evidence"
      }
    ]
  },
  {
    "source": "redesign-c3#agy-5",
    "id": "C3-capture-entry",
    "observation": "Confirmed regression: Deepgram physical chunks and finalization tails recheck session ownership and playback.",
    "cases": [
      {
        "file": "tests/voice/realtime-c3-regressions.test.mjs",
        "test": "Deepgram physical chunks and finalization tails recheck session ownership and playback"
      },
      {
        "file": "tests/voice/realtime-model.test.mjs",
        "test": "admission statecharts fence physical effects and require positive completion evidence"
      }
    ]
  },
{
  "source": "redesign-m1#sol-1",
  "id": "M1-STT-ENTRY",
  "observation": "Transport failures after physical STT entry fence the epoch regardless of error class; only proven pre-entry refusals permit retry.",
  "cases": [
    {
      "file": "tests/voice/realtime-m1-regressions.test.mjs",
      "test": "STT errors after physical send entry fence cadence tails and finalization commands"
    },
    {
      "file": "tests/voice/realtime-m1-regressions.test.mjs",
      "test": "STT pre-entry refusal preserves retry while tail lease loss rejects finalization"
    }
  ]
},
{
  "source": "redesign-m1#sol-2",
  "id": "M1-UNKNOWN-EVENT",
  "observation": "Bounded unsupported provider frames neither initialize nor persist and cannot fault the adapter on storage failure.",
  "cases": [
    {
      "file": "tests/voice/realtime-m1-regressions.test.mjs",
      "test": "unsupported realtime events remain inert after attach during storage failure"
    },
    {
      "file": "tests/voice/realtime-m1-regressions.test.mjs",
      "test": "unsupported realtime events do not initialize a provider lane"
    }
  ]
},
{
  "source": "redesign-m1#agy-4",
  "id": "M1-STT-LEASE",
  "observation": "A buffered tail refused by authoritative lease takeover rejects finalization and cascade commitInput without sending.",
  "cases": [
    {
      "file": "tests/voice/realtime-m1-regressions.test.mjs",
      "test": "STT pre-entry refusal preserves retry while tail lease loss rejects finalization"
    },
    {
      "file": "tests/voice/realtime-m1-regressions.test.mjs",
      "test": "cascade commitInput reports lease takeover while flushing a buffered session tail"
    }
  ]
}
];
