#!/bin/sh
# Never use pkill, killall or pattern-based killing. Kill only PIDs/process groups you started and recorded.
set -eu
root=${AGENT_RUN_ASSET_ROOT:?asset root required}
owner=${AGENT_RUN_OWNER_ROOT:?owner root required}
bin_source=${AGENT_RUN_BIN_SOURCE:-}
dry=0
set_codex=0
for arg in "$@"; do case "$arg" in --dry-run) dry=1;; --set-codex-default) set_codex=1;; *) echo 'invalid helper option' >&2; exit 2;; esac; done
home=${HOME:-$(cd ~ && pwd -P)}
install_dir=${INSTALL_DIR:-$home/.local/bin}
config_dir=${XDG_CONFIG_HOME:-$home/.config}
shim_dir=${AGENT_RUN_SHIM_DIR:-$home/.local/shims}
codex_home=${CODEX_HOME:-$home/.codex}
link() {
  src=$1 dst=$2
  [ -f "$src" ] || { echo 'missing install asset' >&2; return 1; }
  if [ -e "$dst" ] && [ ! -L "$dst" ]; then echo 'Skipping caller-owned file' >&2; return 0; fi
  if [ -L "$dst" ]; then
    target=$(readlink -f "$dst" 2>/dev/null || true)
    if [ "$target" = "$src" ]; then echo 'ok owned link'; return 0; fi
    case "$target" in "$owner"/*) ;; *) echo 'Skipping foreign symlink' >&2; return 0;; esac
  fi
  if [ "$dry" = 1 ]; then echo '[dry-run] planned link'; return 0; fi
  mkdir -p "$(dirname "$dst")"
  ln -snf "$src" "$dst"
  echo 'linked owned asset'
}
[ -z "$bin_source" ] || link "$bin_source" "$install_dir/agent-run"
link "$root/routing.toml" "$config_dir/spark-agents/routing.toml"
link "$root/agy.sh" "$shim_dir/agy"
for profile in sol astra; do link "$root/$profile.config.toml" "$codex_home/$profile.config.toml"; done
if [ "$set_codex" = 1 ]; then
  cfg=$codex_home/config.toml
  if [ -L "$cfg" ]; then echo 'codex default left alone: symlink' >&2
  elif [ -f "$cfg" ]; then
    if [ "$dry" = 1 ]; then echo '[dry-run] would inspect codex default'; exit 0; fi
    tmp=$(mktemp "$codex_home/.agent-run-config.XXXXXX")
    trap 'rm -f "$tmp"' EXIT HUP INT TERM
    awk '
      { if (ml=="" && $0 ~ /^[ \t]*\[/) intable=1
        if (ml=="" && !done && !intable && $0 == "model = \"gpt-6.1-sol\"") {
          print "model = \"gpt-6.2-sol\""; done=1; next
        }
        print
        q=""
        for (i=1; i<=length($0); i++) {
          c=substr($0,i,1); three=substr($0,i,3)
          if ((q=="\"" || ml=="\"\"\"") && c=="\\") { i++; continue }
          if (ml!="") {
            if (three==ml) {
              i+=2
              while (substr($0,i+1,1)==c) i++
              ml=""
            }
          } else if(q!="") { if(c==q) q="" }
          else if(c=="#") break
          else if(three=="\"\"\"" || three=="\047\047\047") { ml=three; i+=2 }
          else if(c=="\"" || c=="\047") q=c
        }
      }' "$cfg" > "$tmp"
    if ! cmp -s "$tmp" "$cfg"; then
      if [ -e "$cfg.bak-agent-run" ] || [ -L "$cfg.bak-agent-run" ]; then echo 'existing backup preserved; default unchanged' >&2
      else cp -p "$cfg" "$cfg.bak-agent-run"; cat "$tmp" > "$cfg"; fi
    fi
    rm -f "$tmp"
    trap - EXIT HUP INT TERM
  fi
fi
