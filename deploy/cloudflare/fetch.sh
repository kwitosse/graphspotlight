#!/usr/bin/env bash
# Called after guard.sh. No production secrets here.
set -euo pipefail
umask 077
[[ $GITHUB_REPOSITORY == kwitosse/graphspotlight && $GITHUB_REPOSITORY_ID == 1476540846 ]]
pins=deploy/cloudflare/reviewed.json
source_sha=$(jq -er .revision "$pins")
[[ $source_sha =~ ^[0-9a-f]{40}$ ]]
tag="site-$source_sha"
transport=$(jq -er '
  if has("sealed_sha256") then
    if (.sealed_sha256 | strings | test("^[a-f0-9]{64}$")) then "sealed" else error("Bad pin") end
  elif has("preview_sha256") then error("Media requires sealed transport")
  else "public" end' "$pins")

if [[ $transport == sealed ]]; then
  [[ ${RUNNER_DEBUG:-0} != 1 ]]
  [[ $MODE == manual && $GITHUB_EVENT_NAME == workflow_dispatch && $REQUESTED == "$GITHUB_SHA" ]]
  [[ $(gh api "repos/$GITHUB_REPOSITORY/commits/$tag" --jq '.sha') == "$source_sha" ]]
  gh api "repos/$GITHUB_REPOSITORY/releases/tags/$tag" |
    jq -e --arg tag "$tag" '.draft == false and .tag_name == $tag and
      (.assets | length == 1) and (.assets[0] | .name == "checked.gcm" and
      .state == "uploaded" and .size > 32 and .size <= 54525984)' >/dev/null
  mkdir "$RUNNER_TEMP/sealed"
  gh release download "$tag" -R "$GITHUB_REPOSITORY" --dir "$RUNNER_TEMP/sealed" --pattern checked.gcm
  echo 'sealed=true' >> "$GITHUB_OUTPUT"
else
  [[ $transport == public ]]
  gh api "repos/$GITHUB_REPOSITORY/releases/tags/$tag" |
    jq -e '(.draft == false) and ([.assets[] | select(.name == "checked.zip" and .size <= 50331648)] | length == 1)
      and ([.assets[] | select(.name == "checked.SHA256SUMS.txt" and .size <= 4194304)] | length == 1)'
  mkdir "$RUNNER_TEMP/in"
  gh release download "$tag" -R "$GITHUB_REPOSITORY" --dir "$RUNNER_TEMP/in" \
    --pattern checked.zip --pattern checked.SHA256SUMS.txt
fi
