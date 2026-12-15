#!/bin/sh
# Never use pkill, killall or pattern-based killing. Kill only PIDs/process groups you started and recorded.
name=$(basename "$0")
mkdir -p "$STUB_DIR/calls"
if [ "$name" = agy ] && [ "$1" = usage ]; then cat "$STUB_DIR/agy-usage.txt" 2>/dev/null; exit 0; fi
f="$STUB_DIR/calls/$(date +%s%N)-$name-$$"
{
  echo "ARGV: $*"
  echo "CWD: $PWD"
  for v in AGENT_RUN AGENT_RUN_ID AGENT_RUN_EXPECTED_SECONDS AGENT_RUN_CLI AGENT_BOT DD_INSTRUMENT_SERVICE_WITH_APM CLAUDE_CODE_OAUTH_TOKEN ANTHROPIC_API_KEY OPENAI_API_KEY ANTHROPIC_DEFAULT_SONNET_MODEL CLAUDECODE ANTHROPIC_BASE_URL OPENAI_BASE_URL; do
    val=$(printenv $v || echo "<unset>")
    echo "$v=$val"
  done
  echo "PATH0=$(echo "$PATH" | cut -d: -f1)"
  echo "PID=$$"
} > "$f"
if [ ! -t 0 ]; then cat > "$f.stdin" 2>/dev/null; fi
mode=ok
[ -f "$STUB_DIR/mode.$name" ] && mode=$(cat "$STUB_DIR/mode.$name")
case "$mode" in
  ok) echo "stub $name ok"; exit 0 ;;
  limit) cat "$STUB_DIR/limit.$name" >&2; exit 1 ;;
  error) echo "boom" >&2; exit 3 ;;
  noise) echo "FAILED test_retry: got 429 rate limit exceeded from local fixture"; exit 3 ;;
  kill) kill -9 $$ ;;
  stream) echo '{"type":"system","subtype":"init"}'; echo '{"type":"result","subtype":"success","is_error":false,"result":"final answer"}'; exit 0 ;;
  stall) echo "started"; sleep 60 ;;
  slow) sleep 2; echo done; exit 0 ;;
  exit2) echo "bad flag" >&2; exit 2 ;;
  longlimit) cat "$STUB_DIR/limit.$name" >&2; yes xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx | head -c 30000 >&2; exit 1 ;;
  hang) while :; do echo tick; sleep 0.2; done ;;
esac
