#!/usr/bin/env bash
# Offline checks only. The release operator owns the separate approval step.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
if [[ $# != 3 && $# != 5 ]] || [[ $# == 5 && ( $4 != --origin || $5 == -* ) ]] || [[ $1 == -* || $2 == -* || $3 == -* ]]; then
  echo 'Usage: preflight.sh ARCHIVE MANIFEST NEW_OUTPUT [--origin HTTPS_ORIGIN]' >&2
  exit 2
fi
export WRANGLER_SEND_METRICS=false CLOUDFLARE_CF_FETCH_ENABLED=false
export WRANGLER_API_BASE_URL=http://127.0.0.1:1 NO_UPDATE_NOTIFIER=1
export CI=true WRANGLER_HIDE_BANNER=true WRANGLER_LOG=info
python3 -m unittest discover -s "$here"
python3 "$here/prepare.py" "$@"
cd -- "$3"
wrangler deploy --dry-run --config wrangler.json
wrangler dev --local --ip 127.0.0.1 --port 8787 --config wrangler.json >dev.log 2>&1 &
pid=$!
trap 'kill "$pid" 2>/dev/null || true' EXIT
for attempt in {1..60}; do
  if ! kill -0 "$pid" 2>/dev/null; then
    tail -30 dev.log >&2
    exit 1
  fi
  if grep -q 'Ready on http://127.0.0.1:8787' dev.log; then
    python3 "$here/check_local.py" .
    exit 0
  fi
  sleep 0.5
done
tail -30 dev.log >&2
exit 1
