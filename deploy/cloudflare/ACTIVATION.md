# Production approval checklist

Keep deployment disabled during setup. This checklist describes settings for the
[checked website workflow](../../.github/workflows/website.yml). It does not
grant approval or create credentials.

## GitHub repository

1. In **Settings → Rules → Rulesets**, protect `main`. Require pull requests,
   review of workflow and export changes, up-to-date branches, resolution of
   comments and successful **Storybook coverage** from GitHub Actions. Block
   force pushes and deletions. Do not grant bypasses. Require signed main tips.
   Check the signature on the actual merge commit. Require an independent
   approver for release controls. If no reviewer is available, keep release off.
2. Require the **Checked website / test** job for changes to the exporter and
   its workflows in release review. It is path-filtered. A global required
   check for this job would stall unrelated PRs. Confirm the job passed on
   the actual release-pin PR before approving the merge.
3. In **Actions → General**, use read-only workflow permissions and require
   approval for all outside collaborators. Review workflow diffs before approving
   runs. Use standard hosted Linux for PRs. Keep persistent self-hosted runners
   inaccessible to public PR code, including modified workflow files.
4. In **Environments**, create `graphspotlight-production` with selected
   deployment **branch** `main` only, no tags, required reviewers, no self-review
   and no administrator bypass. Use only environment variable
   `GRAPHSPOTLIGHT_ACCOUNT_ID` and environment secret `GRAPHSPOTLIGHT_SITE_TOKEN`.
   Never duplicate the secret at repository or organization scope.
5. Leave repository variable `GRAPHSPOTLIGHT_WEBSITE_MODE` unset. Set it to
   `manual` only after the release requirements below pass. Dispatch on `main`
   with `sha` equal to its current signed 40-character commit. After independent
   approval, `auto` allows a push to protected main changing
   `deploy/cloudflare/reviewed.json` to enter the same gates. Reviewers still
   approve production. Unset the mode and cancel pending runs to stop.

## Exact release inputs

Build from a frozen main revision **after** integrating site and unrelated code
changes. The original `d862c728` export is a reproducibility reference. It is
stale for later main commits with changes outside the narrow deployment controls.
Use a fresh reviewed release pin. Never widen the source comparison to reuse it.

- Follow the [reproduction and rights checks](README.md). Review all changes
  to corrections, licenses, example fixtures, digests, file counts and byte
  totals in a dedicated PR. Require the golden test and local HTTP checks.
- Stage only `checked.zip` and `checked.SHA256SUMS.txt` in the same repository
  as an immutable, non-latest release tagged `site-<full-source-sha>` on the
  frozen source. Release assets are public. Only stage approved public bytes.
  Both SHA-256 values must equal the reviewed pins. Never use PR artifacts.
- The release-control commit may follow the source commit. Confirm
  `guard.sh` accepts its ancestry, tree difference and verified main tip.
  The existing SDK verification must pass. The release job verifies the ZIP,
  runs Wrangler 4.173.1 with Node 22.23.5 on Ubuntu 24.04, tests the local HTTP
  responses and rechecks all staged bytes and main before upload.

## Cloudflare

Use the existing asset-only Worker `graphspotlight-site` on
`https://graphspotlight.dev`. Leave Workers Builds disconnected, with no
build command, Git app, additional domains, workers.dev or preview URLs.
Use [worker.json](worker.json) unchanged as `wrangler.json`. Its only asset
directory is `./public`, with `auto-trailing-slash`, `404-page` and compatibility
date `2026-06-01`. There is no Worker script. Keep `_headers` in the asset
directory. Keep receipts, configuration and logs outside it.

Confirm the account is isolated to this Worker before accepting a short-lived
Workers Scripts Edit credential scoped to that account. Do not grant DNS or
route permissions. Keep release off if the scope would include other Workers.
Record the previous full version ID and review the [rollback steps](README.md#stop-and-roll-back)
before approving. Verify revision, response headers, negative routes and both
interactive maps after release.
