# Live voice review gauntlet

Complete. Switchboard library only; no active users, no compatibility requirement, no flags. No consumer-repository edits, PR, merge, paid voice-provider calls, provider API keys or local model inference. Remote subscription review CLIs were explicitly requested. `.agents/research/` remains untracked and was not changed by this work.

145 reported candidates merge into **107 fixed / 2 rejected roots**, with no unresolved library finding. [Every candidate](findings.json) retains its source and disposition; [merged roots](roots.json) contain the concrete evidence and reason. Counts include earlier incomplete-panel reports but never treat a failed seat as a clean review.

## Panel and scope

The Opus planner selected all three requested seats for both passes because persistence, concurrent media/control lanes, external effects and heard evidence cross many boundaries. Its approved fallback split was used after packet-size and CLI bootstrap/latency failures: A covers session/journal/recovery/playback/driver/Pi-host; B covers providers, AG-UI, browser and packaging. Every final seat reviewed the identical packet hash for each unit. Shared contracts and scenario oracles cover the seams. See [planner](planner.json), [packet hashes](packets.json) and [seat statuses](panels.json).

| Pass | Reviewed revision | Unit A | Unit B |
| --- | --- | --- | --- |
| Correctness | `4460dc87182d6f6fbf868cfab88a256dc2f3b8ec` | Opus, Sol, Grok complete | Opus, Sol, Grok complete |
| Maintainability | `3046359ff788fe4d85bad00905b318fde17157eb` | Opus, Sol, Grok complete | Opus, Sol, Grok complete |

Requested routes: Opus through Claude (`opus`, observed `claude-opus-5-5`), Sol through Codex (`gpt-6.2-sol`), Grok through installed Cursor (`grok-4.7-high`). Sol/Cursor returned no serving-model metadata; their actual serving models are unreported. All routes used subscription authentication with inherited API credentials/overrides stripped. No quota substitutions or extra reviewer seats were used; no fable/astra model was invoked.

Initial attempts are explicitly incomplete: one packet exceeded Sol input limits; the PATH Cursor/agent alias resolved to a native Grok shim that could not bootstrap in this container; another Grok attempt timed out. Two runner-copy setup failures invoked no seats. Those attempts stopped advancement. The planned two-unit fallback and direct installed Cursor CLI remedied the infrastructure; the failed final-unit-A Grok seat was retried with its unchanged packet and completed. Cursor Ask mode remained read-only, with OS sandbox disabled only for the fresh artifact workspace because container user namespaces were unavailable. No global account setting/login was changed. A temporary owned diagnostic daemon was stopped. Raw account-bearing CLI output is retained only in temporary artifacts, not this repository.

Coverage gaps are disposed separately: historical generated planning transcripts (~3.3 MB) were inventoried by hash rather than copied into packets; canonical plans 00–08 were supplied in full, and Opus judged this nonblocking provenance context. The full generated lockfile was omitted as disclosed while its exact diff was supplied. Reports noting counterpart-unit sources as absent are covered by the same three seats reviewing the other unit, with shared interfaces and all scenario oracles. No changed implementation path was omitted from the union.

## Verification and checkpoints

Pinned merge base: `55e04a1d255ce4d5acf6302a900f57e0bb718b70`. Correctness checkpoint `3046359ff788fe4d85bad00905b318fde17157eb` and maintainability checkpoint `b5a0c1b00c668f31fc187129c37c3426a7214daf` were each verified against their inspected staged tree/parent, pushed to the explicit branch ref and checked with `ls-remote`. Both author and committer are Matt Spurlin as requested. [Checkpoint evidence](checkpoints.json).

All required gates pass after the maintained implementation: `npm run check`, `npm run build`, `npm run lint`, `npm test` (948 passed, including 112 voice scenarios), `npm run verify:package` (112 installed voice scenarios, browser DOM-only declarations/import isolation and real emitted voice events in the canonical schema/TypeScript/Python matrix), `npm run verify:agui` (31 event types / 98 definitions / 219 pinned fixtures), and `git diff --check`. Node 24.22.3 / npm 11.19.1. [Correctness logs](gates/correctness) and [maintainability logs](gates/maintainability).

Lead evidence includes exact lease takeover after committed intent (zero stale-owner writes), ACK during held clear (new high-water cutoff), loss/close/store faults, delayed tool callback versus atomic no-execution claim, ambiguous output acknowledgement versus continuation, held/failed STT cadence before finalization, Nova replay-tail ranges, user speech versus parked task follow-up, Aura Clear versus early Flush, mapped terminal versus proxy facts, and late WebRTC close ownership. Earlier defects were reproduced with synthetic transports and the pre-fix installed build; all final regressions pass from source and installed JavaScript. Pure static claims (duplicated policy/readers/constructors and missing documentation) were checked directly and fixed without manufacturing low-value tests.

## Rejected roots

- A source revision cannot silently authorize a new speech generation from the same fenced opaque native run. Plan 02 explicitly requires new speech authorization; an explicit fresh output remains supported and tested.
- Generation tombstones, short late-ACK details and compact heard evidence intentionally have different retention. The 4096-entry session uniqueness cap bounds aggregate growth; dropping tombstones permits identity reuse, and dropping compact evidence loses replay knowledge. Their roles/cap are documented.

Some accepted remedies were narrowed to the established contract: already-entered external effects cannot be undone by a deadline; consumed task references remain inspectable under current authorization after provider replacement; shared checked record readers preserve one atomic receipt ledger instead of introducing separate storage domains. Each candidate records that reasoning.

## Deferred qualification

OpenPane OP-VOICE, Crew CREW-VOICE and immutable consumer repins remain out of scope. GPT-Live evaluation and alternative transports/providers remain later work. Every real account/provider, durable production-store, browser/device/AEC, acoustic, latency, cost and end-to-end consumer qualification step remains pending for Matt in [live voice qualification](../../qualification/live-voice.md). Fixtures establish software ordering only, never physical hearing or live-provider performance.

## Commits before this record

```text
a011e24 Add host-owned voice session, media and playback contracts
9f22723 Stream Pi-host text progressively and add bounded spoken-output drivers
d3aaea3 Add injected Deepgram STT, bounded Aura and incremental cascade
8f87521 Add Realtime relay, delegated task receipts and voice AG-UI projection
df5a4b2 Fence reconnect media and preserve task and played-evidence boundaries
bd4105b Package isolated browser voice capture and renderer with offline qualification
4460dc8 Harden live voice admission, recovery and playback under injected faults
3046359 Fence voice effects and persist provider recovery evidence
b5a0c1b Unify voice state policy and arbitrate delayed provider work
```

The following documentation commit publishes this record; it changes no implementation and is pushed to the same branch.
