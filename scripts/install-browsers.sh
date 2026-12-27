#!/usr/bin/env bash
# Installs Playwright browsers on a CI runner: bash scripts/install-browsers.sh chromium
# A download can hang without an error, so each attempt has a time limit.
set -euo pipefail
pnpm exec playwright install-deps "$@"
for attempt in 1 2 3; do
  if timeout --kill-after 5 120 pnpm exec playwright install "$@"; then exit 0; fi
  echo "Browser download attempt $attempt failed or took over two minutes." >&2
done
exit 1
