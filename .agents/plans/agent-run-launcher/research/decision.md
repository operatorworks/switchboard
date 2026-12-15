# Predeclared selection criteria

Hard gates: all user constraints in brief; Python parity; independent launcher; no SDK/native/frontend changes; zero runtime dependencies; portable release; full tests and three-seat refinement.

Score 1–5 with source evidence: (1) behavior fidelity and verifiability, (2) explicit state/process ownership and types, (3) smallest coherent dependency/build change, (4) concurrency and teardown reliability, (5) release/install reproducibility. Simplicity breaks ties. Scores and selection follow proposals.

## Compared approaches and selection

All3 CLI seats completed against identical packet8b950ca603427467e41d8d5a968b180cd0535ce424a84359586b5793cf5e53ad, with repository unchanged. Opus requested opus, reported claude-opus-5-5. Sol requested gpt-6.2-sol, serving identity unreported. Neon requested gemini-4-neon-high through agy, identity unreported. Neon is the user's explicit third-seat substitute, not a usage-limit fallback. No native-agent replacement or Grok/opencode call occurred. Opus/Sol helper doctor passed; the Neon transport was checked with agy --help for required permission/model/effort/headless flags. The installed helper has no agy seat, so an external runner reused its execute/preflight/snapshot code for Opus/Sol and an equivalent recorded-group agy call for Neon. Raw transports remain private; portable reports and metadata are committed here.

| Proposal | Fidelity | Ownership/types | Small coherent build | Concurrency/teardown | Release reproducibility | Total/25 |
| --- | --- | --- | --- | --- | --- | --- |
| Opus |5|4|3|3|4|19|
| Sol |5|5|4|5|3|22|
| Neon |4|4|3|2|4|17|

Select **Sol's typed, independently owned runner + dev-bundled parser + SQLite coordination** as the base. It avoids hand-maintaining a second TOML implementation and makes crash lock release a built-in responsibility. The schema/JSON files remain launcher contracts; SQLite is private coordination only. Its proposed archives bundling four Node runtimes are rejected: a single ESM Node artifact with an owned .mjs symlink meets the requested runtime prerequisite with less distribution complexity. Keep the current tsconfig and compile tests into private temporary output, adopting Sol's warning that package.test.mjs rebuilds/deletes dist concurrently.

Opus proposed a handwritten TOML parser plus a differential oracle, mkdir PID/start-time locks and .ts imports via a global compiler switch. Those are viable but add parser maintenance, stale-lock race questions and an avoidable shared compiler edit. Adopt Opus's round-half-even marker nuance, current-fixed-offset local timezone semantics, exact signal-exit collision distinction, extra-flag bypass defense, public type-first work order and the discovered observability version carve-out. Do not reproduce Python JSON whitespace/ensure_ascii bytes: tests/consumers depend on JSON shape and .end bytes, and no backward compatibility is required.

Neon proposed a monolithic flat launcher, full handwritten TOML1.0, exclusive lockfiles with age-based stale recovery, and a system-Node bundle. Keep its source-boundary explanations, callback scope and release smoke structure. Reject age-only lock theft because a live owner may pause. Do not adopt its erroneous12-class count: AST confirms15 classes and84 methods.

The designs converge on separate ./launcher, no core imports and CLI-only family enforcement because those are fixed requirements. They are materially distinct on parser ownership, module/test compilation, state locking and release runtime inclusion; no divergence pass is necessary. Final design uses Sol's coherent state/API ownership rather than averaging lock mechanisms. No separate packages/workspaces, SEA, remote host transport or service daemon.

## Local probes and remaining gates

Registry metadata verified esbuild0.28.2 and smol-toml1.9.1 (see sources.md). A disposable pinned-Node in-memory BEGIN IMMEDIATE/COMMIT probe passed without production code. SQLite multiprocess/crash/abort behavior is still a required implementation test, not claimed proven by this probe. Full implementation live qualification and release-job smoke remain gates08/09; live limit wording is a non-blocking evidence gap. User decisions are all fixed. No cross-repository request/dependency blocks implementation.

## Constructive refinement corrections

All3 completed pass1 and confirmed the84+18 ledger. Accepted findings are consolidated in refinement/dispositions-pass-1.md. Refined ownership adds a private same-bundle group anchor, strict trusted executable policy and route ceilings; source install becomes pure POSIX for parity; release validation enforces fingerprint-bound live proof. These preserve the selected architecture and hard constraints, but are material enough to require all3 fresh focused reviews. The interrupted-native-status null case is explicit rather than falsely claiming an observed raw status; all normal numeric status and public exit semantics remain Python parity.

## Final focused closure

All3 focused seats completed. Remaining concrete contracts were settled locally after verifying claims; refinement/dispositions-followup.md identifies each change and one rejected recommendation (changing user143/124 exits on unconfirmed cleanup). The final plan retains those user codes, anchored self-group signaling, explicit interrupted-status evidence and retained unsettled leases. Whole-suite test scheduling is1 file worker with4-way contention only, the smallest way to honor the global cap. Dry-run smoke now executes on both Linux architectures. The final plan is Ready for implementation; this is not provider approval of final edited bytes or a claim of runtime qualification.
