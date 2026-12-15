# 08 — Documentation and live integration proof

Current implementation status: Documentation and gated driver implemented; live proof deliberately NOT RUN in this session. See [validation and handoff](implementation-status.md). The original execution requirements below remain historical planning evidence.

Goal: document the new boundary and verify native CLI assumptions without claiming SDK qualification. Requires01–07; live calls only after stub parity and package/bundle gates. New docs/launcher.md, docs/release.md, docs/launcher-open-questions.md and docs/review/agent-run-launcher-live.md (existing docs/ is their parent). Shared doc edits are precisely listed in01. New scripts/launcher-live.mjs is an opt-in integration driver, not part of verify or CI. This planning session does not implement that driver or run these future model calls.

## Required documentation content

docs/launcher.md: installation via release and checkout; Node/coreutils requirements; full05 CLI flag table; typed runTask/loadRouting/planTask API with errors and abort lifetime; full02 task/alias/CLI rules; privacy merge examples; executable/config/state env precedence; logs and03 exit/end schemas; whole-run timeout vs initial wait; signal143 and child code collision; CPU and git activity limits; advisory footer vs enforced shim coverage; tmux naming and ownership; bare agy PATH shim and codex profiles/default opt-in; no caps; no automatic safe retry promise (a stalled/limited agent may already have changed files); secret/private output policy; rollback. A limit failover resends a task prompt, so the task itself must tolerate that workflow; do not present it as exactly-once execution.

README gains one launcher section, one export-table row and links to launcher/release docs, with a separate description from SDK adapter examples. boundaries.md explicitly revises package scope while preserving core/host-adapter responsibilities. host-adapter-contract.md explicitly scopes its no-launcher language to that contract and links the separate subsystem. reference.md describes the launcher subpath/bin, types and tests without rewriting adapter sections. docs/release.md covers07's full pipeline, schema formatting, origin overrides, pinned install, dry-run limitations, owner-approved annotated tag, promotion/recovery and no npm publication. Do not imply release smoke calls models or qualifies every OS/SDK.

## Open-question ledger with chosen defaults

Author docs/launcher-open-questions.md with the following; all are non-blocking for implementation, with explicit live release gates where noted. Owner is the launcher maintainer, with policy changes requiring the repository owner.

| Python PR question | Chosen default now | Evidence / revisit gate |
| --- | --- | --- |
| Live codex/agy limit wording and exit codes? | Keep exact shipped specific phrases; only nonzero exits; reactive logging/cooldown, no quota exhaustion experiment | First naturally occurring redacted limits.jsonl samples; add fixtures before tuning; unknown wording remains documented |
| Claude stream-json flags/result shape work live? | claude_stream=true, `--output-format stream-json --verbose`, last result string to last.md | Live claude probe below is required before release/adoption; if unsupported, fix flags plus fixture rather than hide a failing probe |
| Should tmux default on? | No, explicit --tmux only | Python code and tests; revisit only if caller workflow requires it |
| Where does ANTHROPIC_API_KEY live? | Remains caller-managed secret; launcher never discovers, moves or edits its storage; removes it from claude child env | Do not inspect shell profiles for values; Claude subscription auth verified with scrubbed environment |
| agy shim PATH order? | User-selected shim directory before real agy; runtime test shim directory remains first inside attempts | Print PATH instructions, never edit rc files or overwrite real agy; assert default insertion before -p |
| agy text streaming and model settings? | Explicit --model per call; no reliance on settings model key; retain CPU/git progress signals | Live agy task below, no unsupported stream-json assumption |
| Footer's plain timeout detaches test groups? | Recommend --foreground, retain an explanatory `timeout 900` phrase for old assertion, append unconditional recorded-PID safety text | Shim group-death test plus exact footer test; no guarantee for arbitrary setsid tools |

Unknown limit messages do not block writing code; actual native flags and cheap happy paths are release qualification gates. No user answers from this request are reopened.

## Exact live commands and expected acceptance

The proposed integration driver requires AGENT_RUN_LIVE=1; absent/other value prints `SKIP launcher live: set AGENT_RUN_LIVE=1` and exits0 without subprocess model calls. Refuse CI=true or GITHUB_ACTIONS=true even when gate is set. It creates an isolated temporary git repo, state/output dirs and prompt file per probe, resolves local configured CLI paths, uses02 scrub/markers, and launches the built bin with no tmux/worktree. Prefix PATH with the caller's configured CLI directory externally if needed; no machine-specific path belongs in committed code. All subprocesses get a120s task budget,60s stall and no-wait. Job concurrency1; no build or test concurrency above4. Prompt: 'Reply only LAUNCHER_OK. Do not run tools or modify files. Never use pkill, killall or pattern-based killing. Kill only PIDs you started and recorded.' The launcher appends its unconditional safety footer too. Never dump auth JSON, environment or native raw logs to the terminal.

From repository root after `npm run build`:

```sh
env -u CLAUDE_CODE_OAUTH_TOKEN DD_INSTRUMENT_SERVICE_WITH_APM=false AGENT_RUN_LIVE=1 node scripts/launcher-live.mjs --cli claude --model sonnet
env -u CLAUDE_CODE_OAUTH_TOKEN DD_INSTRUMENT_SERVICE_WITH_APM=false AGENT_RUN_LIVE=1 node scripts/launcher-live.mjs --cli codex --model sol
env -u CLAUDE_CODE_OAUTH_TOKEN DD_INSTRUMENT_SERVICE_WITH_APM=false AGENT_RUN_LIVE=1 node scripts/launcher-live.mjs --cli agy --model neon
env -u CLAUDE_CODE_OAUTH_TOKEN DD_INSTRUMENT_SERVICE_WITH_APM=false AGENT_RUN_LIVE=1 node scripts/launcher-live.mjs --stub-failover
```

Driver invokes the exact built CLI using `[process.execPath, realpath(dist/launcher/cli.js)]`: `node <built-cli> design --repo <private temp repo> --prompt-file <private prompt> --routing <frozen-routing-fixture> --model <requested alias> --cli <requested cli> --timeout 120s --stall 60s --no-wait --out <private out>` for each real probe. Model pin and CLI filter prevent unintended family fallback. Sonnet is the cheap Claude happy path, not a claimed Fable/Opus live qualification. Expected terminal lines, each only after assertions:

```text
PASS launcher live claude exit=0 marker=DONE last=LAUNCHER_OK
PASS launcher live codex exit=0 marker=DONE last=LAUNCHER_OK
PASS launcher live agy exit=0 marker=DONE output=LAUNCHER_OK
PASS launcher stub-failover attempts=codex:limit,agy:ok cooldown=codex marker=DONE exit=0
```

Claude/codex require last.md normalized content LAUNCHER_OK and exit0/DONE. agy requires that token in run.log and no invented last.md requirement. Parse/verify .end, runs.jsonl route/result/exit fields and configured family on every probe. A real limit is recorded as BLOCKED with sanitized CLI/reset, not PASS; postpone that probe until reset or rerun with a new explicitly selected alias of the same family. Never intentionally exhaust subscriptions.

--stub-failover creates unique scratch stub claude/codex/agy executables, sets all three executable overrides and isolated PATH, then runs implement with rotation0. Stub codex writes `usage limit reached; try again in 2 hours` and exits1; stub agy writes LAUNCHER_OK and exits0. Expected limits.jsonl one codex row with reset_guess=false; runs.jsonl limit,ok; codex cooldown about2h; .end0/DONE. This demo must never fall through to a real CLI; fail if any stub is missing. Stub transport behavior is already tested in06, so this command records operator-visible proof without forced live quota hits.

Record proof in new docs/review/agent-run-launcher-live.md: date, candidate SHA, architecture/Node/npm, CLI versions, alias/model, exact normalized command, marker/exit, sanitized acceptance output and gate status. Keep raw prompt/output/state private and uncommitted. No IP, hostname, username, home path or credential values in the proof. If blocked by auth/quota, record NOT RUN/BLOCKED accurately and the exact retry gate; do not weaken family constraints. No implementation release promotion until all three real probes and the stub demo have PASS proof.

Acceptance: every shared doc states the same boundary and chosen defaults; links resolve. Run the four commands with the gate, verify all four safe lines and record them; without the gate and in CI, verify zero model spawns. Live tests are intentionally excluded from npm test and npm run verify. No changes to external watchdogs, profiles, remote hosts or model SDKs.

## Proof determinism and admission record

Each probe passes an explicit frozen shipped routing fixture, preventing user routing/privacy from changing the acceptance contract. Native subscription login remains caller-managed; isolate launcher config/state/output without inventing another native account. Stub-failover also isolates HOME/XDG_CONFIG_HOME and every executable override, never a real fallback. Bare test:launcher-live without the gate skips0; with gate1 and no --cli/--stub-failover mode returns usage2. CI refuses real calls regardless of gate. Assert marker only in .end, and cli/model/result/exit in runs.jsonl.

Proof page includes07's strict JSON block with candidate provenance, exact version/input fingerprint and four PASS statuses; raw transcripts stay private. The driver must verify the built artifact identity/digest against fresh candidate inputs07 before PASS, and final proof follows the second gauntlet and version bump. Auth/quota failures are sanitized BLOCKED/NOT RUN, never PASS. This proof is a validate-job admission requirement, not just checklist prose. GNU timeout --foreground times its wrapped command; descendants remaining in the attempt group are covered by launcher teardown, not a claim that timeout alone bounds every descendant. Add the historical question 'Who owns old unrelated resumed processes?' with default out of scope: never signal any process not started/recorded by this launcher.
