# Launcher live qualification

Status: PASS. All four live proof cases passed on the final candidate after three correctness rounds and the maintainability pass.

Environment: Linux aarch64, Node 24.22.3, npm 11.19.1. The standalone artifact `release/agent-run.mjs` was used (`--artifact release/agent-run.mjs`); its SHA-256 is recorded below and matched the artifact the driver reported for every case. The proof was re-run after the release workflow gained a uv/Python setup step for `verify:package`.

| Case | Command | Result |
| --- | --- | --- |
| claude/sonnet | `env -u CLAUDE_CODE_OAUTH_TOKEN DD_INSTRUMENT_SERVICE_WITH_APM=false AGENT_RUN_LIVE=1 node scripts/launcher-live.mjs --artifact release/agent-run.mjs --cli claude --model sonnet` | PASS launcher live claude exit=0 marker=DONE last=LAUNCHER_OK |
| codex/sol | `env -u CLAUDE_CODE_OAUTH_TOKEN DD_INSTRUMENT_SERVICE_WITH_APM=false AGENT_RUN_LIVE=1 node scripts/launcher-live.mjs --artifact release/agent-run.mjs --cli codex --model sol` | PASS launcher live codex exit=0 marker=DONE last=LAUNCHER_OK |
| agy/neon | `env -u CLAUDE_CODE_OAUTH_TOKEN DD_INSTRUMENT_SERVICE_WITH_APM=false AGENT_RUN_LIVE=1 node scripts/launcher-live.mjs --artifact release/agent-run.mjs --cli agy --model neon` | PASS launcher live agy exit=0 marker=DONE output=LAUNCHER_OK |
| stub failover | `env -u CLAUDE_CODE_OAUTH_TOKEN DD_INSTRUMENT_SERVICE_WITH_APM=false AGENT_RUN_LIVE=1 node scripts/launcher-live.mjs --artifact release/agent-run.mjs --stub-failover` | PASS launcher stub-failover attempts=codex:limit,agy:ok cooldown=codex marker=DONE exit=0 |

Proof date: 2026-12-15. Raw transcripts and private state are kept outside the repository.

```json
{
  "schema": 1,
  "version": "0.1.0",
  "inputs_sha256": "88347ba811256649b8ef64ddc1da2c3a1178dcd24093e3de459a26cecd4f5c50",
  "candidate_sha": "35ac5951f72c46d4520aa85a4877b5e5520594c9",
  "artifact_sha256": "e5746df6d2d145590416e39b905b9d72fa973b9e2dde0c07d381a02bfb6ae01b",
  "tools": {
    "node": "24.22.3",
    "npm": "11.19.1",
    "claude": "2.1.337",
    "codex": "0.177.0",
    "agy": "1.5.31"
  },
  "checks": {
    "claude": "PASS",
    "codex": "PASS",
    "agy": "PASS",
    "stub-failover": "PASS"
  }
}
```
