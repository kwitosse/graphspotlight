#!/usr/bin/env bash
# Installs Playwright browsers on a CI runner: bash scripts/install-browsers.sh chromium
# A download can hang without an error, so each attempt has a time limit.
set -euo pipefail

# Runs a command until it ends in time: attempt "what" "60 120" command...
attempt() {
  local name=$1 limits=$2
  shift 2
  for seconds in $limits; do
    if "$@" "$seconds"; then return 0; fi
    echo "$name failed or took over $seconds seconds." >&2
  done
  return 1
}

browsers=("$@")
playwright=node_modules/.bin/playwright
# Only root can stop apt-get, so root also runs the time limit.
root=()
if [ "$(id -u)" != 0 ]; then root=(sudo env "PATH=$PATH"); fi

system_packages() {
  "${root[@]}" timeout --kill-after 5 "$1" "$playwright" install-deps "${browsers[@]}" && return 0
  # An attempt that was stopped can leave packages half installed.
  "${root[@]}" dpkg --configure -a || true
  return 1
}
downloads() {
  timeout --kill-after 5 "$1" "$playwright" install "${browsers[@]}"
}

# They usually take 20 to 60 seconds. The later limits leave room for a slow network.
attempt "Installing system packages" "180 180 240" system_packages
attempt "Browser download" "60 60 120 180" downloads
