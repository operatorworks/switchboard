# Launcher live qualification

Status: PENDING. This implementation session deliberately performs no live provider proof and no review gauntlet. Release/adoption is blocked until the follow-up session completes two independent review passes and then all four proof cases on the final candidate inputs.

Use Node 24.22.3/npm 11.19.1, concurrency1, an explicit frozen routing fixture, and the built artifact whose input identity matches the candidate. The driver refuses CI and skips without AGENT_RUN_LIVE=1. Run after the final fixes and version selection:

```sh
env -u CLAUDE_CODE_OAUTH_TOKEN DD_INSTRUMENT_SERVICE_WITH_APM=false AGENT_RUN_LIVE=1 node scripts/launcher-live.mjs --cli claude --model sonnet
env -u CLAUDE_CODE_OAUTH_TOKEN DD_INSTRUMENT_SERVICE_WITH_APM=false AGENT_RUN_LIVE=1 node scripts/launcher-live.mjs --cli codex --model sol
env -u CLAUDE_CODE_OAUTH_TOKEN DD_INSTRUMENT_SERVICE_WITH_APM=false AGENT_RUN_LIVE=1 node scripts/launcher-live.mjs --cli agy --model neon
env -u CLAUDE_CODE_OAUTH_TOKEN DD_INSTRUMENT_SERVICE_WITH_APM=false AGENT_RUN_LIVE=1 node scripts/launcher-live.mjs --stub-failover
```

Record date, observed candidate SHA, architecture, normalized Node/npm/CLI versions, alias/model, exact normalized command, marker/exit and sanitized acceptance line. Keep raw transcripts/state private. Never use pkill, killall or pattern-based killing. Kill only PIDs/process groups you started and recorded. Never list, attach to or kill unrelated tmux sessions. No sudo. At most four build/test jobs. Do not print secrets.

The final page must contain exactly one fenced JSON proof record: schema1, version, inputs_sha256, candidate_sha, artifact_sha256, tools containing node/npm/claude/codex/agy versions, and checks containing claude/codex/agy/stub-failover with PASS values. No record is fabricated here. `distribution/release-check.mjs` rejects this pending page and stale fingerprints/digests. The input fingerprint excludes this page, permitting a proof-only commit. A real auth/quota failure stays BLOCKED/NOT RUN with a retry gate, never PASS.
