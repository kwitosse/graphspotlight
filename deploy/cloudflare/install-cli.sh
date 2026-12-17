#!/usr/bin/env bash
set -euo pipefail
destination=${1:?CLI installation directory required}
mkdir -- "$destination"
cp -- "${BASH_SOURCE[0]%/*}/cli-lock.json" "$destination/package-lock.json"
cd -- "$destination"
# Redirecting straight to package.json exposes an empty manifest to Node.
node -e 'console.log(JSON.stringify(require("./package-lock.json").packages[""]))' > package.json.tmp
mv -- package.json.tmp package.json
npm ci --ignore-scripts --no-audit --no-fund
