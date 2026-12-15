# Constructive refinement dispositions

First reviewed packet: see pass-1/prompt.md and manifest; exact bytes preserved. All-seat focused follow-up is required because these corrections materially specify boundaries. No implementation or live provider test occurred.

## Sol pass-1

| ID | Finding / verified evidence | Disposition and plan location |
| --- | --- | --- |
| S1 blocking | OP2 and CR2 both described durable owners without selecting one | Accepted: 07 selects OpenPane locally and Crew through-Crew, descriptor-bound attachments; duplicate cross-service fixture. |
| S2 blocking | Realtime can respond without agent tools; separate ASR from committed input | Accepted: 05 host-controlled response creation, durable accepted input, provider-response intent, optional agent intent; delayed/missing ASR fixtures. |
| S3 blocking | Global revision precondition would reject valid interleaved ACKs | Accepted: 02 separates journal cursor/resource version and monotonic atomic ACK merge; pure CAS retries only. |
| S4 blocking | Optional taskId did not enforce recovery correlation across call IDs | Accepted: 05 requires host-issued requestRef, optional inspect/resume operationRef and payload binding; unreferenced recovery request has zero dispatch. |
| S5 blocking | Separate commit/publication could lose canonical events | Accepted: 02 committed journal observations are canonical replay source; state/event atomic transaction, deterministic event sub-index and compaction snapshot gates. |
| S6 improvement | “No duplicate effect” exceeds existing native certainty | Accepted: 00/06 guarantee no duplicate library dispatch per admitted operation and no blind unknown retry, preserving external uncertainty. |
| S7 improvement | Assigned maintainer was not actually assigned | Accepted: 07 execution owner unassigned; Matt accountable for assignment/acceptance, separate from completion. |
| S8 improvement | Publication/model instructions missing from handoff | Accepted: 08 planning-only staged-path, identity, push/upstream/reference/model restrictions checklist; final actual verification record follows. |

## Opus pass-1

| ID | Finding / verified evidence | Disposition and plan location |
| --- | --- | --- |
| O1 blocking | Unobserved native built-ins make absence of tool events insufficient for replaceability | Accepted with stronger qualification: 03 effect visibility/speech-interrupt safety requires positive proof; opaque lanes stop speech only. 02/06 mirror and test. |
| O2 blocking | Through-Crew owner unselected | Accepted with S1 in 07; V1 verifies actual host reachability without adding pairing/attestation. |
| O3 blocking | Draft/readiness provenance and digest undocumented in packet | Accepted final readiness/packet evidence and explicit skill digest formula in 00. Rejected suggested canonical-JSON digest: plan-format requires NUL-separated versioned byte sequence. Actual digest recomputation passes. Ready set only after all workflow gates; no new owner approval invented. |
| O4 improvement | Fake streaming path could differ from deployed route | Accepted: 03 V1 adapter×consumer path/granularity/effect table and non-final deployed first path; known Codex-host delta seam verified at src/adapters/codex/index.ts:564–567. Pi final route remains honestly limited. |
| O5 improvement | Generated caption owner unspecified | Accepted: 05 cascade baseline owns TEXT, voice references spans via CUSTOM; Realtime speech TEXT owned by orchestration, agent task text remains child/tool. |
| O6 improvement | Merged overlapping raw AG-UI runs unverified | Accepted corrected framing: 05 host envelopes source/run IDs; validate each canonical source independently before combining state. First V5a fixture proves lifecycle/demultiplexing and consumers explicitly adopt envelope. Do not silently feed nested raw runs to single-run reducer. |
| O7 improvement | Long tool completion could collide with user speech | Accepted: 05 bounded fast wait, one immediate acceptance output for long work, eventual contextual completion at quiet boundary and per-epoch delivery journal; protocol schema gate. |
| O8 improvement | Root tsconfig lacks DOM; ACK producer duplicated/untested | Accepted based on actual tsconfig: 06 exclude browser sources, proposed tsconfig.browser.json with types:[], check/build/verifier wiring, worklet declarations/fake port tests. 07 OP3 wires library implementation. |
| O9 improvement | Cascade adoption needlessly waits on Realtime | Accepted: 05/08 V5a projector independent of V5b provider; 07 OP2 cascade after V4+V5a. |
| O10 improvement | Extension ownership/pin chain inconsistent | Accepted: 07 OP4 owned by OpenPane, CR3 by Crew, CR1 after V6 independent of OP1; matching source/artifact/client provenance; V1 discovers actual client consumption path. |
| O11 improvement | Monotonic stamps across domains were subtractable without mapping | Accepted: 02 domain-tagged timestamps/offset uncertainty, same-domain fallback; 06 summary/redaction tests. No assumption of exact cross-device clock sync. |
| O12 improvement | Publication checks/model attestation | Accepted explicit staged path/hash/identity/upstream checks and requested-model metadata. Rejected exclusion of Sol solely for unknown returned identity: panel.md explicitly permits missing reported identity with clear provenance, while forbidding false independent verification. Sol requested only gpt-6.1-sol, no auto or disallowed family; no identity guarantee fabricated. |
| O13 improvement | New tests could be undiscovered | Accepted: 06 runner-listed file/count evidence and unsafe negative-fixture failure through the same npm/installed paths. |

## Caller source correction

C1 accepted: official current Aura reference uses wire `Speak`, while supplied research says `Text`. Corrected numbered plan and added source-verification.md; reference files remain unchanged. This changes no hard constraint, criterion, architecture, application context or rollout policy, so proposal selection remains valid. Focused follow-up receives correction and revised plan.

C2 accepted: WebRTC old jitter-buffer audio cannot be fenced merely by a new buffer-start fact. 05 mutes/detaches locally, qualifies reuse boundary or replaces peer/epoch; strict sample profiles choose relay. No unsupported exact native-media guarantee.

## Grok pass-1

| ID | Finding / verified evidence | Disposition and location |
| --- | --- | --- |
| G-B1 | One dispatcher and local restart coverage missing | Accepted with S1/O2: 07 names owner per journey and adds local process-restart stored-intent zero-redispatch gate. |
| G-B2 | ACK and effect commits should not share caller CAS/fault fate | Accepted with S3: 02 distinct mergePlayedAck monotonic merge, independent fault semantics; 06 interleaved fault fixture. State/public observation record remains atomic per operation. |
| G-B3 | Idle/cap could kill silent pending task | Accepted: 02 defines capture/playback idle, closes only voice sockets, preserves task receipts and no redispatch; 06 held-open task timer fixture. |
| G-B4 | Snapshot/message/history authority ambiguous | Accepted host-only full-conversation materializer and durable consumer replay in 05. Rejected suggested mandatory second cascade caption message because it conflicts with O5/no-duplicate chosen ownership. Cascade baseline TEXT plus custom speech spans; Realtime orchestration speech TEXT plus separate child task text. Heard view is separately labelled materialization; snapshots retain full task/non-voice messages. |
| G-B5 | Host policy could bypass provider-call eligibility | Accepted: 05 verified active response/call eligibility mandatory; policy cannot override. Ambiguous/cancelled call has no dispatch. |
| G-B6 | Controlled runner discovery vague | Accepted concrete wiring in 06: current npm test glob discovers tests/voice/*.test.mjs with tripwire; installed verifier explicitly copies/runs voice.consumer.mjs. Rejected implication that deterministic tests must avoid npm test: actual script is controlled and tripwired. No native inference. |
| G-B7 | Browser files still in root include | Accepted with O8: root exclusion and separate browser project/check/build/verifier. |
| G-B8 | Duplicate ACK producer | Accepted with O8: library browser module is sole resampler/clock/ACK producer, OP3 only mounts/wires it. |
| G-B9 | Consumer ownership/pins/blocking inconsistent | Accepted with O10/S7: OP4 owned by OpenPane, CR3 by Crew, CR1 independent of OP1, integrated artifact is only adoption evidence; inventory gates shared-break landing. |
| G-I1 | Provider/speech ports needed before parallel work | Accepted: 02 freezes explicit internal provider connection port and V3 SpeechSink before V4/V5. No registry or imported Deepgram in neutral scheduler. |
| G-I2 | Half-duplex still submits capture/server VAD can cancel | Accepted: 02 sends zero input/mic track while output scheduled and disables provider-managed interruption; 06 one-manual-interrupt fixture. |
| G-I3 | Initial WebRTC topology unspecified | Accepted explicit strict-sample WS first profile in 07 and server-SDP broker+sideband in 05. Rejected mandate for ephemeral-secret-first: official Realtime WebRTC guide verifies server SDP brokerage and this keeps provider credentials off browser. Client secret topology deferred; no account-key lease. |
| G-I4 | Sample domains could mix capture/resampled offsets | Accepted: 02 sample domain IDs and stored mappings; 06 1:1 and resampled fixtures. |
| G-I5 | Utterance cap/second queued turn undefined | Accepted: 02 uncertain finalization never dispatches without confirmation; extra queued turn visibly rejected/not dispatched. |
| G-I6 | Text could wait on tool validation/Flush budget | Accepted: 03 forward text per event without waiting on tools; 04/06 exhausted-budget omission before completion, not final-answer batching. |
| G-I7 | Stage metrics not joinable | Accepted: 06 session/turn/generation/provider-epoch/domain fields and metadata-only redaction. |
| G-I8 | Credentials could fall into URL | Accepted: 04 rejects URL/query account credentials and requires header-capable injected transport or separately verified auth; no credential logging. |

All pass-1 material findings have accepted corrections or evidence-backed partial rejections. No remaining pass-1 blocker is knowingly unresolved. Revised ownership/contract details require the bounded all-seat focused follow-up before Ready. Supporting repository/provider evidence is in research/source-verification.md and original packets; this record is reasoning, not executed implementation proof.


## Focused follow-up — local closure after reviewed snapshot

Reviewed packet SHA-256: `3488a7393738c60986541eae8838b5b76832686688575f5125af7781e7bb727e`. The following corrections are later local edits within the selected ownership/interface design; do not claim these exact edited bytes were sent to reviewers. They resolve concrete findings without another architecture/competition pass. Final source/links/context/hash checks must pass before Ready.

### Opus focused

| ID | Disposition / closure evidence |
| --- | --- |
| B1 heard vs generated ownership | Accepted: 05 generated content never shrinks; heard ranges/evidence/uncertainty keyed to same public message ID; derived heard-transcript view and metadata snapshot preserve full task text. Golden test in 06. Host materializer emits full canonical snapshots directly so src/agui/internal.ts:138 does not re-key IDs across sourceKeys. |
| B2 requestRef delivery missing | Accepted missing issuance/delivery sequence, resolved in 05: host grants at accepted input, journals and injects source-verified context before eligible response.create; no-grant returns no dispatch, recovery revokes unused grants and restores inspect refs only. Rejected suggested removal of requestRef solely for call_id keys: new epoch/call IDs alone do not identify recovered host operations. Existing host reference design is coherent once provider delivery is explicit. |
| I1 overflow input reaches provider history | Accepted: 05 source-verified item deletion before next response; unconfirmed delete replaces provider epoch from accepted history, not a fabricated guarantee. |
| I2 half-duplex ring includes echo | Accepted: 02 starts half-duplex capture ring after sink stop only; no pre-interrupt samples submitted. |
| I3 native WebRTC interruption/gating | Accepted: 05 qualified provider-managed duplex; unqualified relay or disabled track from response start to buffer-stopped with weaker evidence. Host browser handler control restrictions and actual enforcement limits explicit. |
| I4 generation faster than playout | Accepted: 02 separate finite 30 s host pacing ceiling and 2 s client cap, Aura upstream withholding and Realtime generation/sample ceiling; 06 30 s answer test. Updates 01 engineering assumption, not owner requirement or provider limit. |
| I5 ACK journal volume | Deferred optimization, not blocker: finite 45 min/rate and host byte cap already bound records; compaction/volume fixture added in 06. Keep durable high-water/event atomicity rather than add an unverified register/outbox optimization. Implementer may coalesce only with crash/replay equivalence proof; do not claim coalescing already designed. |
| I6 compaction/projector state | Accepted: 02 journals encoded envelopes, compaction retains active projector/ID/native text state or required prefix; 06 mid-segment compaction test. |
| I7 consistency/packaging group | Accepted: 02 fenced opaque run remains caption-only; 05 idle completion persists text and does not auto-narrate; 07 SDP/sideband wording; 06 standalone worklet asset export/tarball/bundler gate; 01 official limit provenance. |

### Sol focused

| ID | Disposition / closure evidence |
| --- | --- |
| 1 late terminal ACK | Accepted: 02 bounded retired-generation evidence ledger, current host storage fence separate from prior renderer identity, safe late monotonic merge and terminal status rule; 06 interruption/reconnect race fixtures. Playback remains revoked. |
| 2 non-host text caption owner | Accepted: 05 selected native baseline where available or dedicated normalized text-run source with observed lifecycle; exactly one owner and custom speech span references. No HostSegmentResult fabrication. |
| 3 WebRTC admission authority | Accepted: 05 enumerates prohibited browser response/commit/cancel/settings commands, host path and limitation against arbitrary direct clients; strict admission/budget profiles use relay. |
| 4 grant visibility | Accepted with Opus B2 explicit issuance/provider context sequence; provider cannot mint grants. |
| 5 completion vs renewed speech | Accepted: 05 logical task/result revision outbox, provider attempts nested below it; text publication regardless of attachment, resume does not automatically repeat audible narration. |
| 6 idle/deadline semantics | Accepted: 02 qualified user speech/manual input/rendered output reset idle, silent frames/ACKs/heartbeats do not; persisted deadlines with conservative restart mapping; 06 silent mic/restart-near-cap tests. |

### Grok focused

| ID | Disposition / closure evidence |
| --- | --- |
| 1 blocking heard snapshot | Accepted, already closed by Opus B1 local correction: 05 immutable generated content, same-ID heard metadata/derived view and full host snapshots. No second assistant caption. |
| 2 blocking quiet-boundary wording | Accepted: 05 spells out no speech AND no awaiting input AND no active response; 06 race tests. This was grammar with behavioral consequence, not a topology change. |
| 3 blocking final ACK | Accepted, closed with Sol1 retired-generation report rights distinct from playback permission. 02 authenticates recorded prior renderer identity but storage uses current owner fence; this permits reconnect-final evidence without granting old leases new command authority. |
| 4 blocking OP2 credentials | Accepted, already closed by OpusI7 local SDP/sideband wording; no initial ephemeral brokerage. |
| admission improvement | Accepted: 05 accepted-input and response intent atomic journal commit before provider send, reconcile lost acknowledgement. |
| overflow improvement | Accepted: 02 one active/one waiting per native-session lane and independently per Realtime response lane, visible further rejection. Distinct long backend tasks do not block frontend speech. |
| eligibility hold improvement | Accepted: 05 injectable 2 s eligibility deadline to unknown/no-execution receipt and bounded provider error delivery, no indefinite lane stall. |
| ACK status improvement | Accepted: 02 forward playing→stopped/drained and concurrent terminal merge; old playing never reopens. |
| snapshot CAS improvement | Accepted: 02 ACK merge changes only generation state/playback observations, never stale full snapshot; materializer composes committed state. |
| timer/half-duplex improvement | Accepted intentional close cancels retry and explicit idle resume. Kept stricter OpusI2 no pre-stop half-duplex ring submission: replaying a mic ring collected during speakers would reintroduce Landr echo. Qualified full duplex may use pre-roll. |
| browser/export improvement | Accepted: 06 explicit browser/worklet exports and no runtime root/voice barrel import; OP3 forwards only the sole library renderer's ACKs. |
| consumer pins improvement | Accepted: 07 one tested upstream commit across every alias/adapter tarball; contract-only pins never count as adoption. |

## Closure

All three seats completed proposals, constructive refinement and one bounded focused follow-up. All known material findings now have concrete local corrections or justified partial rejections. No unresolved blocker remains. There was no further design competition or extra review loop. Post-snapshot edits retain selected ownership/architecture and are explicitly documented here; reviewers did not review their exact final bytes. The caller rechecked existing identity behavior, plan consistency, context digest, links and input hashes. Final artifact hashes are recorded separately in verification.json. Implementation/provider/device tests remain proposed, not run.
