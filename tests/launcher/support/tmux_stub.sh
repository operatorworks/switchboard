#!/bin/sh
# Never use pkill, killall or pattern-based killing. Kill only PIDs/process groups you started and recorded.
echo "$@" >> "$STUB_DIR/tmux.calls"
exit 0
