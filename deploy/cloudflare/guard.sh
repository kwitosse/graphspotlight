#!/usr/bin/env bash
set -euo pipefail
[[ $GITHUB_REPOSITORY == kwitosse/graphspotlight && $GITHUB_REF == refs/heads/main ]]
[[ $GITHUB_SHA =~ ^[0-9a-f]{40}$ && $(git rev-parse HEAD) == "$GITHUB_SHA" ]]
[[ $MODE == manual && $GITHUB_EVENT_NAME == workflow_dispatch && $REQUESTED == "$GITHUB_SHA" ||
   $MODE == auto && $GITHUB_EVENT_NAME == push && $AFTER == "$GITHUB_SHA" ]]
source_sha=$(jq -er '.revision' deploy/cloudflare/reviewed.json)
[[ $source_sha =~ ^[0-9a-f]{40}$ ]]
git merge-base --is-ancestor "$source_sha" "$GITHUB_SHA"
# Allow a review-only commit to pin an earlier source tree.
git diff --quiet "$source_sha" "$GITHUB_SHA" -- . ':(exclude)deploy/cloudflare/**' \
  ':(exclude).github/workflows/website.yml' ':(exclude).github/workflows/verify.yml' ':(exclude).gitignore'
actual=$(gh api "repos/$GITHUB_REPOSITORY/commits/main" \
  --jq 'select(.commit.verification.verified == true) | .sha')
[[ $actual == "$GITHUB_SHA" ]]
