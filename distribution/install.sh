#!/bin/sh
# Never use pkill, killall or pattern-based killing. Kill only PIDs/process groups you started and recorded.
set -eu
checkout=
dry=0
set_codex=0
replace_source=
while [ "$#" -gt 0 ]; do
 case "$1" in --from-checkout|--replace-source-link) case "${2:-}" in ""|-*) exit 2;; esac;; esac
 case "$1" in
  --from-checkout) checkout=$2; shift 2;;
  --dry-run) dry=1; shift;;
  --set-codex-default) set_codex=1; shift;;
  --replace-source-link) replace_source=$2; shift 2;;
  *) echo 'invalid installer option' >&2; exit 2;;
 esac
done
if [ -n "$checkout" ]; then
 root=$(cd "$checkout" && pwd -P)
 [ -f "$root/dist/launcher/cli.js" ] && [ -f "$root/bin/agent-run" ] || { echo 'build checkout first' >&2; exit 1; }
 export AGENT_RUN_ASSET_ROOT=$root/src/launcher/assets AGENT_RUN_OWNER_ROOT=$root AGENT_RUN_BIN_SOURCE=$root/bin/agent-run
 set --
 [ "$dry" = 0 ] || set -- "$@" --dry-run
 [ "$set_codex" = 0 ] || set -- "$@" --set-codex-default
 exec sh "$root/src/launcher/assets/local-install.sh" "$@"
fi
fail() { echo "agent-run install: $1" >&2; exit 1; }
base=${BASE_URL:-https://github.com/operatorworks/switchboard/releases}
while [ "${base%/}" != "$base" ]; do base=${base%/}; done
case "$base" in https://*) protocol=https;; file:///*) protocol=file;; *) fail 'unsupported origin';; esac
case "$base" in *'"'*|*'\'*|*[[:space:][:cntrl:]]*) fail 'invalid origin';; esac
home=${HOME:-$(getent passwd "$(id -u)" | cut -d: -f6)}
[ -n "$home" ] || fail "home directory unavailable"
install_dir=${INSTALL_DIR:-$home/.local/bin}
data=${AGENT_RUN_INSTALL_DATA_DIR:-${XDG_DATA_HOME:-$home/.local/share}/agent-run/releases}
version=${INSTALL_VERSION:-latest}
valid_version() { printf '%s\n' "$1" | awk '/^v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$/ {ok=1} END {exit !(NR==1 && ok)}'; }
if [ "$version" = latest ] || [ -z "$version" ]; then manifest_url=$base/latest/download/agent-run-manifest.json; version=latest
else valid_version "$version" || fail 'invalid pinned version'; manifest_url=$base/download/$version/agent-run-manifest.json; fi
if [ "$dry" = 1 ]; then
 printf '[dry-run] %s\n' "$install_dir/agent-run" "$data/$version" "${XDG_CONFIG_HOME:-$home/.config}/spark-agents/routing.toml" "${AGENT_RUN_SHIM_DIR:-$home/.local/shims}/agy" "${CODEX_HOME:-$home/.codex}/sol.config.toml" "${CODEX_HOME:-$home/.codex}/astra.config.toml"
 [ "$set_codex" = 0 ] || printf '[dry-run] %s\n' "${CODEX_HOME:-$home/.codex}/config.toml"
 exit 0
fi
node_ref=${AGENT_RUN_NODE:-node}
node_path=$(command -v "$node_ref" 2>/dev/null) || fail 'supported Node required'
case "$node_path" in /*) ;; *) fail 'absolute Node executable required';; esac
"$node_path" -e 'const [a,b,c]=process.versions.node.split(".").map(Number);if(process.release.name!=="node"||a!==24||b<22||(b===22&&c<3))process.exit(1)' >/dev/null 2>&1 || fail 'Node >=24.22.3 <25 required'
fetch() { curl -q -fsSL --globoff --proto "=$protocol" --proto-redir "=$protocol" --connect-timeout 10 --retry 2 --max-time 120 "$1" -o "$2"; }
sha() {
 if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1" | awk '{print $1}'
 elif command -v shasum >/dev/null 2>&1; then shasum -a 256 "$1" | awk '{print $1}'
 elif command -v openssl >/dev/null 2>&1; then openssl dgst -sha256 "$1" | awk '{print $NF}'
 else fail 'SHA256 utility required'; fi
}
manifest_tmpdir=$(mktemp -d "${TMPDIR:-/tmp}/agent-run-install.XXXXXX")
stage=
link_stage=
runtime_stage=
activation_lock=
bin_lock=
cleanup() { [ -z "$bin_lock" ] || rmdir "$bin_lock"; [ -z "$activation_lock" ] || rmdir "$activation_lock"; [ -z "$runtime_stage" ] || rm -rf "$runtime_stage"; [ -z "$stage" ] || rm -rf "$stage"; [ -z "$link_stage" ] || rm -rf "$link_stage"; rm -rf "$manifest_tmpdir"; }
trap cleanup EXIT
trap 'exit 1' HUP INT TERM
fetch "$manifest_url" "$manifest_tmpdir/manifest" || fail 'manifest download failed'
# Parse only the complete canonical schema, never the first matching duplicate key.
awk '
 NR==1 { if($0!="{")exit 1 }
 NR==2 { if($0!="  \"schema\": 1,")exit 1 }
 NR==3 { if($0!~/^  "version": "(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)",$/)exit 1 }
 NR==4 { if($0!~/^  "tag": "v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)",$/)exit 1 }
 NR==5 { if($0!="  \"assets\": {")exit 1 }
 NR==6 { if($0!~/^    "node": "[^"\\[:space:]]+"$/)exit 1 }
 NR==7 { if($0!="  },")exit 1 }
 NR==8 { if($0!="  \"sha256\": {")exit 1 }
 NR==9 { if($0!~/^    "node": "[0-9a-f]+"$/ || length($0)!=78)exit 1 }
 NR==10 { if($0!="  }")exit 1 }
 NR==11 { if($0!="}")exit 1 }
 NR>11 {exit 1}
 END {if(NR!=11)exit 1}
' "$manifest_tmpdir/manifest" || fail 'invalid manifest schema'
field() { awk -v row="$1" 'NR==row {split($0,a,"\"");print a[4]}' "$manifest_tmpdir/manifest"; }
[ -z "$(tail -c 1 "$manifest_tmpdir/manifest")" ] || fail 'manifest must end with LF'
manifest_version=$(field 3)
tag=$(field 4)
asset_url=$(field 6)
digest=$(field 9)
[ "$tag" = "v$manifest_version" ] || fail 'version mismatch'
[ "$version" = latest ] || [ "$tag" = "$version" ] || fail 'pinned version mismatch'
[ "$asset_url" = "$base/download/$tag/agent-run.mjs" ] || fail 'asset origin mismatch'
[ "${#digest}" = 64 ] || fail 'invalid digest'
while [ "$data" != / ] && [ "${data%/}" != "$data" ]; do data=${data%/}; done
[ ! -L "$data" ] || fail 'foreign release root'
mkdir -p "$data"
data=$(cd "$data" && pwd -P)
chmod 700 "$data"
mkdir -p "$install_dir"
bin=$install_dir/agent-run
AGENT_RUN_REPLACED_CHECKOUT=
if [ -n "$replace_source" ]; then AGENT_RUN_REPLACED_CHECKOUT=$(cd "$replace_source" && pwd -P); fi
export AGENT_RUN_REPLACED_CHECKOUT
check_bin() {
if [ -e "$bin" ] || [ -L "$bin" ]; then
 [ -L "$bin" ] || fail 'foreign executable preserved'
 target=$(readlink -f "$bin" 2>/dev/null || true)
 case "$target" in "$data"/*/agent-run)
   prior=${target%/agent-run}
   [ "${prior%/*}" = "$data" ] && valid_version "${prior##*/}" && [ -f "$prior/.agent-run-owned" ] && [ ! -L "$prior/.agent-run-owned" ] && [ -f "$target" ] || fail 'foreign release link';;
  *)
   [ -n "$replace_source" ] || fail 'foreign/source link preserved; explicit transition required'
   [ "$target" = "$AGENT_RUN_REPLACED_CHECKOUT/bin/agent-run" ] || fail 'source link authorization mismatch';;
 esac
fi
}
check_bin
stage=$(mktemp -d "$data/.stage.XXXXXX")
chmod 700 "$stage"
fetch "$asset_url" "$stage/agent-run.mjs" || fail 'artifact download failed'
[ "$(sha "$stage/agent-run.mjs")" = "$digest" ] || fail 'checksum mismatch'
chmod 600 "$stage/agent-run.mjs"
"$node_path" -e 'const {spawnSync}=require("node:child_process");const r=spawnSync(process.execPath,process.argv.slice(1),{timeout:10000,killSignal:"SIGKILL",stdio:["ignore","inherit","ignore"]});process.exit(r.status===0?0:1)' "$stage/agent-run.mjs" --version > "$stage/version" 2>/dev/null || fail 'artifact version smoke failed'
[ "$(cat "$stage/version")" = "agent-run $tag" ] || fail 'artifact version mismatch'
rm -f "$stage/version"
"$node_path" -e 'const {spawnSync}=require("node:child_process");const r=spawnSync(process.execPath,process.argv.slice(1),{timeout:10000,killSignal:"SIGKILL",stdio:["ignore","ignore","ignore"]});process.exit(r.status===0?0:1)' "$stage/agent-run.mjs" --help >/dev/null 2>&1 || fail 'artifact help smoke failed'
"$node_path" "$stage/agent-run.mjs" --internal-install-assets "$stage/assets" >/dev/null 2>&1 || fail 'asset materialization failed'
final=$data/$tag
shell_quote() { printf "'%s'" "$(printf '%s' "$1" | sed "s/'/'\\\\''/g")"; }
{
 echo '#!/bin/sh'
 echo '# Generated by agent-run: owned release entry.'
 echo '# Never use pkill, killall or pattern-based killing. Kill only PIDs/process groups you started and recorded.'
 printf 'IFS= read -r node_path < '; shell_quote "$final/node-path"; printf ' || exit 1\n'
 printf 'exec "${AGENT_RUN_NODE:-$node_path}" '
 shell_quote "$final/agent-run.mjs"; printf ' "$@"\n'
} > "$stage/agent-run"
chmod 755 "$stage/agent-run"
printf '%s\n' "$digest" > "$stage/.agent-run-owned"
printf '%s\n' "$node_path" > "$stage/node-path"
# Serialize publication across pins. A killed installer leaves a visible lock for owner recovery.
# Defer handled signals until the acquired directory is recorded for cleanup.
interrupted=0
trap 'interrupted=1' HUP INT TERM
lock() {
 tries=0
 until mkdir "$1" 2>/dev/null; do
  [ "$interrupted" = 0 ] || exit 1
  tries=$((tries + 1))
  [ "$tries" -lt 30 ] || fail 'release activation busy'
  sleep 1
 done
}
lock "$data/.activation-lock"
activation_lock=$data/.activation-lock
[ "$interrupted" = 0 ] || exit 1
lock "$install_dir/.agent-run-bin-lock"
bin_lock=$install_dir/.agent-run-bin-lock
trap 'exit 1' HUP INT TERM
[ "$interrupted" = 0 ] || exit 1
check_bin
if [ ! -e "$final" ] && [ ! -L "$final" ] &&
 "$node_path" -e 'require("node:fs").renameSync(process.argv[1], process.argv[2])' "$stage" "$final" 2>/dev/null; then
 stage=
else
 [ ! -L "$final" ] && [ -d "$final" ] && [ -f "$final/.agent-run-owned" ] || fail 'foreign version directory'
 [ ! -L "$final/assets" ] && [ -d "$final/assets" ] || fail 'foreign assets directory'
 for file in agent-run.mjs agent-run .agent-run-owned assets/routing.toml assets/agy.sh assets/sol.config.toml assets/astra.config.toml assets/local-install.sh; do
  [ -f "$final/$file" ] && [ ! -L "$final/$file" ] && cmp -s "$stage/$file" "$final/$file" || fail 'immutable version mismatch'
 done
 rm -rf "$stage"; stage=
fi
# Keep an immutable version once helper links may reference it, even on a later failure.
[ -f "$final/node-path" ] && [ ! -L "$final/node-path" ] || fail 'foreign runtime entry'
export AGENT_RUN_ASSET_ROOT=$final/assets AGENT_RUN_OWNER_ROOT=$data AGENT_RUN_BIN_SOURCE=
set --
[ "$set_codex" = 0 ] || set -- --set-codex-default
sh "$final/assets/local-install.sh" "$@" || fail 'helper failed; verified version retained, prior bin preserved'
link_stage=$(mktemp -d "$install_dir/.agent-run-link.XXXXXX")
ln -s "$final/agent-run" "$link_stage/agent-run"
runtime_stage=$(mktemp -d "$data/.runtime.XXXXXX")
printf '%s\n' "$node_path" > "$runtime_stage/node"
"$node_path" -e 'require("node:fs").renameSync(process.argv[1], process.argv[2])' "$runtime_stage/node" "$final/node-path"
rmdir "$runtime_stage"; runtime_stage=
check_bin
"$node_path" -e 'require("node:fs").renameSync(process.argv[1], process.argv[2])' "$link_stage/agent-run" "$bin"
rmdir "$link_stage"; link_stage=
echo "installed agent-run $tag; add the configured install and shim directories to PATH"

