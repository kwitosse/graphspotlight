#!/usr/bin/env bash
# Offline checks only. The release operator owns the separate approval step.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
if [[ $# != 3 && $# != 5 ]] || [[ $# == 5 && ( $4 != --origin || $5 == -* ) ]] || [[ $1 == -* || $2 == -* || $3 == -* ]]; then
  echo 'Usage: preflight.sh ARCHIVE MANIFEST NEW_OUTPUT [--origin HTTPS_ORIGIN]' >&2
  exit 2
fi
python3 -m unittest discover -s "$here"
python3 "$here/prepare.py" "$@"
bash "$here/loopback.sh" "$3" "$(realpath "$3/checked.SHA256SUMS.txt")"
