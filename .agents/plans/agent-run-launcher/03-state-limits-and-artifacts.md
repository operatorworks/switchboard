# 03 — Durable state, limits and run artifacts

Goal: preserve cross-process rotation, monotonic cooldown and complete poller artifacts. Requires 01/02. New `src/launcher/state.ts`, `limits.ts`, `artifacts.ts`; no database or observability peer. Python anchors: next_counter/read_cooldown/set_cooldown/append_jsonl/parse_reset/parse_agy_usage/reset_for/finish/write_status.

## State ownership and synchronization

One local state root owns rotation.json, runs.jsonl, limits.jsonl, cooldown/<cli>.json and runs/<id>/. A run owns its output directory and child groups. Simultaneous runs sharing `--out` must refuse with exit1/STOP before altering another owner's artifacts; do not declare an active run finished. The same nonblocking canonical lease check guards early parser/config failure writes and tmux rollback. An invalid contender returns its own2 (a valid busy-output request returns1), writes no .end/status into the live owner's directory, and reports only a safe stderr error. Hold that directory's ownership lock for its entire run. Recover stale run ownership only after confirming the recorded process identity has exited. Generated run IDs retain timestamp plus cryptographic random suffix; reject control characters, slashes and traversal in user-supplied IDs and unsafe aliases used in filenames.

Atomic replacement uses an exclusive temporary sibling, private permissions, close and rename, with finally cleanup. JSONL append serializes each complete record under a per-log cross-process lock. Rotation read/increment/write is one transaction keyed by task, not model or repository; malformed/missing rotation behaves as empty. A dry-run may inspect current counter but never advances it. Advance once only after preflight, privacy, shim creation and initial cooldown wait succeed, just before selecting attempts. Pinned/fixed-seat/invalid/blocked runs consume no slot. Keep CLI-wide cooldown max(current active reset,new reset) under one lock; a later hit never shortens an active window. Malformed/missing/expired cooldown behaves as absent as in Python. limits.jsonl records the observed reset, even if persisted cooldown is later; .end for a pinned limit uses the effective maximum reset.

Lock implementation is selected in 01: lazy node:sqlite coordination transactions around short synchronous file mutations. Do not claim atomic rename or O_APPEND alone replaces Python flock transactions. Add real multiprocess contention tests, cancellation while queued and owner-crash recovery. Do not coordinate state over network filesystems. No quota caps, usage budgeting or shared daemon.

## Detection and reset parsing

Only inspect nonzero CLI exits after timeout/stall classification. Exit0 wins even if output quotes a limit. Search the final 1MiB of stderr plus CLI-specific stdout tails (claude16384,codex2048,agy4096 bytes), combining stderr first; match configured regex with case-insensitive search. Preserve the Python match window:80 chars before through160 after; limits matched_text is at most400 chars after redaction. Avoid broad standalone429/rate-limit patterns; an ordinary failing test mentioning429 must stop with its ordinary code and no cooldown.

Ship literal patterns from the spec:

| CLI | Pattern |
| --- | --- |
| claude | `hit your (?:\w+ )?limit\|usage_limit\|usage limit reached\|5-hour limit reached` |
| codex | `usage limit\|hit your (?:\w+ )?limit` |
| agy | `RESOURCE_EXHAUSTED\|quota (?:exceeded\|exhausted\|reached)\|usage limit\|(?:weekly\|five.hour) limit` |

The escaped pipe in the Markdown cells means regex alternation, not a literal backslash in the TOML. Copy the actual TOML from the inventory, not this display. Regex validity is checked at load. JavaScript regex syntax is the documented launcher contract; reject Python-only inline flags/lookbehinds unsupported by the selected Node engine rather than silently changing meaning. Shipped patterns must compare against the Python corpus. This is a no-active-users port, not arbitrary Python-regex compatibility.

parseReset(text,now) returns UTC ISO seconds or null. Scan all ISO candidates and ignore past log timestamps; naive ISO is UTC. Then parse named month/day with ordinal suffix, optional year/clock/AM-PM/parenthesized zone; absent zone means the current fixed local UTC offset, matching Python datetime.now().astimezone().tzinfo, unknown named zone falls back to UTC. A missing year rolls to next year only when the date is more than a day behind. Explicit calendar-component round-trip validation occurs for ISO and named-month values, before and after year rollover; invalid dates including Feb29 in a non-leap target year return null/fall through, never silently roll into March and never throw. Then relative `in`/`after` day/hour/minute/second combinations; finally clock-only reset uses next occurrence. Use Intl.DateTimeFormat for explicit IANA zones and deterministic conversion against `now`; use the current host offset for an omitted zone; explicitly test year rollover, offset timestamps and DST gaps/folds rather than relying on Date's locale parser. Preserve tests for America/New_York without embedding a machine timezone. For explicit named-date IANA transitions match Python zoneinfo fold=0: first occurrence in a fold and offset before the change for a gap. Clock-only initial replace preserves the fold of now.astimezone(zone), as Python does; advancing one wall-clock day uses Python datetime arithmetic semantics. Pin both first/second repeated-hour cases. No external date library.

If no future reset was parsed for agy, run only the configured `agy usage` with the agy child environment, cwd and a10s bound. Parse tab-delimited Gemini rows; consider only0% windows, pick the later reset when both are exhausted, ignore non-Gemini model rows. Past/no/invalid reset falls back to defaults.reset_guess (1h) with reset_guess=true. This query follows a limit; it never admits/refuses based on remaining percentage.

Before attempts, if all candidates are cooling down, default --wait waits for the earliest reset only when elapsedWait + max(0,earliestReset-now) <= maxWait; otherwise it exits75 IMMEDIATELY without sleeping to use up the budget. For an admissible wait, refreshing STATUS.md and rechecking at most every30s. Default --max-wait6h includes time already spent waiting; --no-wait or exceeding max-wait exits75 with reset_at=. The timeout budget starts after this initial wait. Cancellation interrupts sleeps. Mid-run exhaustion exits75 with earliest active reset; it does not loop back into waiting. Stalls/missing-only exhaustion with no cooldown exits1 STOP. Failover time and teardown count against one whole-run monotonic timeout.

## Durable record schemas and privacy

Use these exact JSON fields, timestamps UTC `%Y-%m-%dT%H:%M:%SZ`, one newline per record. runs.jsonl: ts,bot,task,cli,alias,model,repo,run_id,attempt,exit_code,duration_s,result (plus optional termination_signal only for supervised forced termination with no native wait status). exit_code is the observed native integer, or null only in that explicit interrupted-status case04; never infer a wait status. result enum is ok|limit|stall|timeout|error|missing. duration_s rounds to two decimals. limits.jsonl: ts,bot,task,cli,model,repo,run_id,exit_code,reset_at,reset_guess,matched_text. cooldown/<cli>.json: reset_at,model,run_id,set_at. Rotation is a task->integer object; counters must remain safe nonnegative integers. Keep record construction explicit; never spread native payloads or parent env into logs.

New state directories0700/files0600 by default; generated executable shims0755. Capture child stdout/stderr to private files, not a console tee. Never print secret values. Construct metadata field-by-field; never run substitution over serialized JSON keys, fixed enums or status schema. Never echo environment values. Apply known-value redaction to untrusted free-form matched_text/reason and argv value fields (only non-whitespace secret values at least8 characters), plus known credential-token patterns; synthetic one-character t/k/o fixture values must not corrupt testbot/ok or keys. Long sentinel tests cover chunk splits when captures are sanitized. Native transcripts and the user-supplied prompt are sensitive private artifacts, not safe telemetry. Do not claim arbitrary model-generated content is a validated non-secret. A configured env/key name may be documented, its value may not.

Run directory: prompt.md; current run.log/run.err; STATUS.md; .end; optional last.md; every attempt archived as run.<n>.<alias>.log, .err and .last.md when present; shims/. Remove stale .end,last.md,current run.log/run.err and numbered attempt files at the start of a reused owned output directory; leave unrelated files intact. Clear last.md before every attempt; never show an earlier answer beside a later DONE. Archive successful and failed attempts. Codex -o supplies last.md, Claude result extraction supplies it, agy may leave none. STATUS.md fields: run,bot,task,repo,state,started,heartbeat,timeout,stall plus cli/model/attempt/reset at/exit as relevant; update at heartbeat30s and every state transition, using atomic replacement.

.end is always atomic:

```text
EXIT=<public rc> CLI=<cli or -> MODEL=<model or ->
DONE|BLOCKED|STOP
reset_at=<UTC timestamp> OR reason=<single-line text>
```

The third line is optional. Preserve `cli_exit=<raw rc>` in the reason when a child exit collides. Write .end on all run terminal paths including explicit-out config/usage failures and signals during waiting/teardown, subject to the same ownership check. Publish .end LAST, after required archive/log and terminal STATUS writes settle; a failed required write cannot publish DONE. If possible, a fallback STOP1/end names a fixed io reason; otherwise return evidence-write failure and safe stderr, never false success. Parse enough raw argv to find a valid --out even when another argument is invalid; do not follow unsafe output paths from a malformed value. Without explicit --out, preflight failures need not invent a run directory. If disk permissions prevent .end, emit one fixed redacted error and a nonzero exit; do not falsely claim durability. Programmatic API returns artifacts even when no callback listens.

| Public code | Meaning / marker |
| --- | --- |
|0|completed / DONE|
|1|STOP: exhausted stalls/missing, internal failure, or colliding child code|
|2|usage/config error / STOP|
|75|all candidates limited or pinned/seat limited / BLOCKED; reset_at|
|78|privacy leaves no candidate / BLOCKED|
|124|whole-run timeout / STOP; reason=timeout or reason=run timeout budget used|
|143|launcher SIGTERM/SIGHUP/SIGINT or programmatic abort / STOP|
|128+N|child died from signalN; subject to collision below / STOP|
|other nonzero|ordinary CLI failure passed through / STOP|

Collision rule: an ordinary child exit2,75,78,124,143 returns1 and .end records cli_exit=<n>; raw child code remains in runs.jsonl. Child signal9=>137 passes through; child SIGTERM=>143 collides and returns1 with cli_exit=143. Launcher receiving any of SIGTERM/SIGHUP/SIGINT always returns143, independent of the child's own result. Timeout classification returns124 irrespective of the subsequent TERM/KILL code. Missing launch logs result=missing,exit_code127 and can fail over, but total missing exhaustion is1.

Acceptance: all mapped rotation/failover/parsing/limits/progress/regression tests plus new contention, secret-canary and collision subcases pass. No lock corruption under4 competing launcher processes. Exclude Datadog forwarding and workflow replay.

## Remaining artifact and failure bytes

Serialize the waiting phase as `- state: waiting-for-reset` and `- reset at: <ISO>`, with underscore-to-space field spelling. Signal terminal reason is reason=agent-run terminated; only unconfirmed cleanup appends cleanup=unconfirmed on the same line. For each launched native attempt with observed status append `\nEXIT=<normalized native rc> (<cli>)\n` to run.log before numbered copies. Ordinary nonzero reasons carry `reason=cli exited non-zero cli_exit=<rc>` even when no collision; whole budget exhaustion between attempts uses reason=run timeout budget used, deadline inside attempt uses reason=timeout. Initial cooldown refusal consumes no rotation; mid-run BLOCKED has already consumed its one slot. Dry-run reads missing state as empty without creating directories or SQLite files.

Include .agent-run-lease.sqlite and possible private journal sidecars in the output inventory, exclude them from stale artifact deletion, and force0600 even when caller's existing --out is0755. Refuse foreign symlinks at launcher-managed log/status/end/prompt/shim paths before mutating them. Do not delete unrelated caller files.

SQLite serializes file mutations but cannot roll them back after a crash. JSONL appends remember original length, write the complete bounded record under lock, and on a caught partial-write failure try restoring that exact original length before releasing. A process crash may leave a non-newline final tail: the next writer detects it under lock, refuses append with a fixed io diagnostic, preserves all previous complete lines and the torn tail for owner repair, and writes STOP1/end if possible. It never silently truncates or fuses records. Clean crash-held DB locks release automatically; torn-file recovery is distinct from lock recovery. Test both outcomes under TS.concurrent_jsonl_and_owner_recovery.

Unknown native status has exact private-log bytes `\nEXIT=- (<cli>)\n`, matching exit_code:null and optional observed controller termination_signal; never print an invented numeric CLI code. Missing executable has the synthetic known result=missing,exit_code127 and is not an observed launched native termination. Stable reason strings are: privacy `reason=privacy: [privacy] allow leaves no model for this task`; pinned non-limit exhaustion `reason=stall` or `reason=missing`; general exhaustion `reason=every candidate failed (<comma-space result kinds>)`; ordinary CLI failure `reason=cli exited non-zero cli_exit=<rc>`; timeout/budget/signal as above. Internal/IO diagnostics remain fixed/redacted rather than Python repr. STATUS layout retains source order (run,bot,task,repo,state,started,heartbeat,timeout,stall; then cli/model/attempt/reset at/exit as applicable), blank header separator and terminal marker states.

Apply known-long-value/pattern checks to every caller-controlled rendered string value, including bot, repo, displayed paths and API diagnostics, never keys or fixed enums. Reject a secret-bearing identifier with a fixed usage diagnostic before publication; sanitize displayed path values while retaining true paths only for private filesystem operations. Add long --bot/path canaries to TS.secret_canary_and_safe_prompts. Short t/k/o synthetic fixture values do not trigger blanket metadata rewriting. Output recovery checks settled group ownership, not just parent PID: a dead launcher with a live anchor/group cannot have its logs/end reused.
