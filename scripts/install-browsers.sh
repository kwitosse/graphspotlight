#!/usr/bin/env bash
# Installs Playwright browsers on a CI runner: bash scripts/install-browsers.sh chromium
# A download can hang without an error, so each attempt has a time limit.
set -euo pipefail
pnpm exec playwright install-deps "$@"
# It usually takes 20 seconds. The later limits leave room for a slow network.
for seconds in 60 60 120 180; do
  if timeout --kill-after 5 "$seconds" pnpm exec playwright install "$@"; then exit 0; fi
  echo "Browser download failed or took over $seconds seconds." >&2
done
exit 1
