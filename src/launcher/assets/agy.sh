#!/bin/sh
# agy default-model shim: a bare "agy" gets Neon unless a model is already named.
# Put its directory (the configured shim directory) ahead of the real agy in PATH. The real binary is never replaced,
# so "agy update" keeps working. Override the default with AGY_DEFAULT_MODEL.
here=$(cd "$(dirname "$0")" && pwd -P)
real=
IFS=:
# Search the suffix following the invoked shim, including when several releases are on PATH.
search=$PATH:
suffix=$PATH
for d in $PATH; do
  search=${search#*:}
  if [ -n "$d" ] && [ "$(cd "$d" 2>/dev/null && pwd -P)" = "$here" ]; then
    suffix=$search
    break
  fi
done
for d in $suffix; do
  [ -n "$d" ] || continue
  [ "$(cd "$d" 2>/dev/null && pwd -P)" = "$here" ] && continue
  [ "$d/agy" -ef "$0" ] && continue
  if [ -f "$d/agy" ] && [ -x "$d/agy" ]; then real="$d/agy"; break; fi
done
unset IFS
if [ -z "$real" ]; then echo "agy: real agy not found in PATH" >&2; exit 127; fi
# Subcommands never take a model.
case "$1" in
  usage|models|login|logout|update|install|changelog|help|conversations|agent|agents|mcp|plugin|plugins|acp|remote-control|mic-serve|-h|--help|--version|version)
    exec "$real" "$@" ;;
esac
# A model is already named before the prompt flag: leave the command alone.
for a in "$@"; do
  case "$a" in
    --model|--model=*) exec "$real" "$@" ;;
    -p|--print|--prompt|-i|--prompt-interactive) break ;;
  esac
done
default=gemini-4-neon-high
[ -n "$AGY_DEFAULT_MODEL" ] && default=$AGY_DEFAULT_MODEL
exec "$real" --model "$default" "$@"
