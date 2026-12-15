# Launcher open questions

Owner: launcher maintainer. Policy changes require the repository owner. Defaults are settled for implementation; evidence gates remain open.

| Question | Chosen default | Revisit evidence |
| --- | --- | --- |
| Codex/agy live limit wording and exit codes? | Specific shipped phrases, only nonzero exit; reactive logs/cooldown/failover, no quota exhaustion experiment | First naturally occurring redacted limit samples; add fixtures before changing patterns |
| Claude stream-json flags/result shape? | claude_stream=true, output-format stream-json plus verbose; last result string becomes last.md | Required cheap Claude happy path before release/adoption |
| Tmux default? | Explicit --tmux only | Revisit for a demonstrated workflow need |
| Where does ANTHROPIC_API_KEY live? | Caller-managed; never discovered, moved or edited; removed from Claude child | Subscription login verified after scrub; never inspect profiles for secret values |
| agy shim PATH order? | User-selected shim directory before real agy; per-run test shims first inside attempts | No rc edits or real CLI replacement; default insertion precedes -p |
| agy streaming/model settings? | Explicit model each call, no settings-model assumption; retain CPU/git activity | Required live agy happy path |
| Does plain timeout detach tests? | Recommend --foreground; footer retains explanatory timeout 900 phrase and unconditional recorded-PID rule | Shim teardown tests; arbitrary setsid tools remain outside containment |
| Who owns old unrelated resumed processes? | Out of scope; never signal anything this launcher did not start and record | Separate explicit ownership design if ever required |

Native happy paths and the fully stubbed forced-failover proof are NOT RUN in this implementation session. Two fresh gauntlet passes also remain pending. See [proof status](review/agent-run-launcher-live.md). macOS/Windows execution, real quota exhaustion, remote execution, SDK integration, telemetry forwarding and automatic updates are deferred.
