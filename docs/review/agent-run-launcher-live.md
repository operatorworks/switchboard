# Launcher live qualification

Status: PASS. All four live proof cases passed on the final candidate after three correctness rounds and the maintainability pass.

Environment: Linux aarch64, Node 24.22.3, npm 11.19.1. The built package artifact `dist/launcher/cli.js` was used; its SHA-256 is recorded below and matched the artifact the driver reported for every case.

| Case | Command | Result |
| --- | --- | --- |
| claude/sonnet | `env -u CLAUDE_CODE_OAUTH_TOKEN DD_INSTRUMENT_SERVICE_WITH_APM=false AGENT_RUN_LIVE=1 node scripts/launcher-live.mjs --cli claude --model sonnet` | PASS launcher live claude exit=0 marker=DONE last=LAUNCHER_OK |
| codex/sol | `env -u CLAUDE_CODE_OAUTH_TOKEN DD_INSTRUMENT_SERVICE_WITH_APM=false AGENT_RUN_LIVE=1 node scripts/launcher-live.mjs --cli codex --model sol` | PASS launcher live codex exit=0 marker=DONE last=LAUNCHER_OK |
| agy/neon | `env -u CLAUDE_CODE_OAUTH_TOKEN DD_INSTRUMENT_SERVICE_WITH_APM=false AGENT_RUN_LIVE=1 node scripts/launcher-live.mjs --cli agy --model neon` | PASS launcher live agy exit=0 marker=DONE output=LAUNCHER_OK |
| stub failover | `env -u CLAUDE_CODE_OAUTH_TOKEN DD_INSTRUMENT_SERVICE_WITH_APM=false AGENT_RUN_LIVE=1 node scripts/launcher-live.mjs --stub-failover` | PASS launcher stub-failover attempts=codex:limit,agy:ok cooldown=codex marker=DONE exit=0 |

Proof date: 2026-12-15. Raw transcripts and private state are kept outside the repository.

```json
{
  "schema": 1,
  "version": "0.1.0",
  "inputs_sha256": "90d82ac12bbe72d15cd3457bed71eab432fe9347149bc8c9a2675b824effaa85",
  "candidate_sha": "01286256e3848909cf2f50819dc583cd1d009292",
  "artifact_sha256": "3f94f8cda464d4acd379d559c10bbbf86f9f4268a86f13f2d7f30a18b6999384",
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
