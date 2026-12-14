#!/usr/bin/env bash
set -euo pipefail

repo_url=https://github.com/kwitosse/graphspotlight.git
receiver=/usr/local/libexec/graphspotlight-preview-receive
current=/srv/graphspotlight-preview/current

fail() {
    printf '%s\n' "$*" >&2
    exit 1
}

configure_preview() {
    origin=${GRAPHSPOTLIGHT_PREVIEW_ORIGIN:-}
    origin=${origin%/}
    [[ $origin =~ ^https://([A-Za-z0-9.-]+|\[[A-Fa-f0-9:.]+\])(:[0-9]+)?$ ]] ||
        fail "Set GRAPHSPOTLIGHT_PREVIEW_ORIGIN to the HTTPS origin, without a path."
    ssh_host=${GRAPHSPOTLIGHT_PREVIEW_SSH_HOST:-}
    [[ $ssh_host =~ ^[A-Za-z0-9][A-Za-z0-9_.-]*$ ]] ||
        fail "Set GRAPHSPOTLIGHT_PREVIEW_SSH_HOST to the pinned SSH alias."
}

connect() {
    ssh -o BatchMode=yes -o StrictHostKeyChecking=yes -o ConnectTimeout=8 \
        -o ClearAllForwardings=yes -o ControlMaster=no -o ControlPath=none \
        "$ssh_host" "$@"
}

check_gate() {
    for route in / /source/ /docs/getting-started/react.md /revision.txt; do
        code=$(curl --disable --silent --show-error --max-time 15 \
            --output /dev/null --write-out '%{http_code}' "$origin$route")
        [[ $code == 401 ]] || fail "Expected anonymous HTTP 401 at $route, got $code"
        printf 'HTTP 401 %s\n' "$route"
    done
}

repo_git() {
    GIT_TERMINAL_PROMPT=0 git -c credential.helper= \
        -c 'credential.helper=!gh auth git-credential' "$@"
}

usage() {
    fail "Usage: bash deploy/private-preview/run.sh check | deploy <full-main-sha>"
}

case "${1:-}" in
    check)
        [[ $# == 1 ]] || usage
        configure_preview
        check_gate
        connect "sudo -n -u graphspotlight-preview readlink $current"
        ;;
    deploy)
        [[ $# == 2 && $2 =~ ^[a-f0-9]{40}$ ]] || usage
        revision=$2
        configure_preview
        check_gate

        umask 077
        job_dir=$(mktemp -d "${TMPDIR:-/tmp}/graphspotlight-preview.XXXXXXXX")
        trap 'rm -rf -- "$job_dir"' EXIT
        repo_git clone --quiet --no-checkout --depth 1 --single-branch --branch main \
            "$repo_url" "$job_dir/repo"
        cd "$job_dir/repo"
        [[ $(git rev-parse refs/remotes/origin/main) == "$revision" ]] ||
            fail "Requested commit differs from remote main"
        git -c advice.detachedHead=false checkout --quiet --detach "$revision"

        export GRAPHSPOTLIGHT_SITE_ORIGIN="$origin"
        export GRAPHORA_REVISION="$revision"
        pnpm install --frozen-lockfile
        pnpm --dir examples/geo-maplibre install --frozen-lockfile
        pnpm site:build
        pnpm site:check
        [[ $(cat dist/site/revision.txt) == "$revision" ]] || fail "Built revision mismatch"

        archive="$job_dir/site.tar.gz"
        COPYFILE_DISABLE=1 tar --format=ustar -C dist/site -cf - . | gzip -n > "$archive"
        sha256=$(openssl dgst -sha256 -r "$archive" | awk '{print $1}')
        [[ $sha256 =~ ^[a-f0-9]{64}$ ]] || fail "Could not determine archive SHA-256"
        printf 'Built archive SHA-256 %s\n' "$sha256"

        main_ref=$(repo_git ls-remote --exit-code "$repo_url" refs/heads/main)
        [[ ${main_ref%%[[:space:]]*} == "$revision" ]] || fail "Remote main advanced during the build"
        check_gate
        connect "sudo -n -u graphspotlight-preview $receiver deploy $revision $sha256" < "$archive"
        check_gate
        [[ $(connect "sudo -n -u graphspotlight-preview cat $current/revision.txt") == "$revision" ]] ||
            fail "Active preview revision differs. Check for a concurrent deployment."
        ;;
    *) usage ;;
esac
