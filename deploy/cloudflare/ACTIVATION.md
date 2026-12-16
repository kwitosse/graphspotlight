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
   approver for release controls by default. If unavailable, keep release off
   unless the [single-maintainer mode](#single-maintainer-mode) applies.
2. Require the **Checked website / test** job for changes to the exporter and
   its workflows in release review. It is path-filtered. A global required
   check for this job would stall unrelated PRs. Confirm the job passed on
   the actual release-pin PR before approving the merge.
3. In **Actions → General**, use read-only workflow permissions and require
   approval for all outside collaborators. Review workflow diffs before approving
   runs. Use standard hosted Linux for PRs. Keep persistent self-hosted runners
   inaccessible to public PR code, including modified workflow files.
4. In **Environments**, create `graphspotlight-production` with selected
   deployment **branch** `main` only, no tags, required reviewers and no
   administrator bypass. Keep **Prevent self-review** on by default.
   For Cloudflare use environment variable
   `GRAPHSPOTLIGHT_ACCOUNT_ID` and environment secret `GRAPHSPOTLIGHT_SITE_TOKEN`.
   The optional [sealed transport](#sealed-transport) uses a separate one-release
   environment secret. Never copy secrets to repository or organization scope.
5. Leave repository variable `GRAPHSPOTLIGHT_WEBSITE_MODE` unset. Set it to
   `manual` only after the release requirements below pass. Dispatch on `main`
   with `sha` equal to its current signed 40-character commit. Outside
   single-maintainer mode, `auto` requires separate approval and applies only
   to protected main pushes updating `deploy/cloudflare/reviewed.json`.
   Reviewers still approve production. Unset the mode and cancel pending runs
   to stop.

## Single-maintainer mode

Only the owner of `kwitosse/graphspotlight`, @kwitosse, may explicitly opt in
for a manual release. This allows the same account to dispatch and approve
the deployment in two separate actions. All other release controls still apply.

1. Keep deployment off until `main` is protected and an independent subagent has
   reviewed the exact head of each code and pin PR before merge. Record the
   reviews and repeat them on changes. Honor every required GitHub check and
   PR approval. If any requirement cannot be met, stop.
2. In **Settings → Environments → graphspotlight-production**, keep **Selected
   branches and tags** limited to the branch `main` only. Enable **Required
   reviewers** with @kwitosse as the sole reviewer. Clear **Prevent self-review**
   and keep **Allow administrators to bypass configured protection rules**
   unchecked. Save and verify the rules. They apply to the entire environment.
3. After the release checks below, use `manual` only. Never enable `auto`.
   As @kwitosse, run **Checked website** on `main` with its exact signed SHA.
   When the publish job waits, verify the initiator, current SHA, successful
   checks and reviewed digests. Choose **Review deployments**, select
   `graphspotlight-production`, then **Approve and deploy**. Reject other
   initiators or mismatches. The workflow does not restrict dispatch by actor.
4. Unset `GRAPHSPOTLIGHT_WEBSITE_MODE` after the run. Restore **Prevent
   self-review** when leaving single-maintainer mode.

## Exact release inputs

Build from a frozen main revision **after** integrating site and unrelated code
changes. The original `d862c728` export is a reproducibility reference. It is
stale for later main commits with changes outside the narrow deployment controls.
Use a fresh reviewed release pin. Never widen the source comparison to reuse it.

- Follow the [reproduction and rights checks](README.md). Review all changes
  to corrections, licenses, example fixtures, digests, file counts and byte
  totals in a dedicated PR. Require the golden test and local HTTP checks.
- Follow [sealed transport](#sealed-transport) for any package containing the
  synchronized preview. For releases approved for public download only,
  stage `checked.zip` and `checked.SHA256SUMS.txt` in the same repository
  as an immutable, non-latest release tagged `site-<full-source-sha>` on the
  frozen source. Release assets are public. Only stage approved public bytes.
  Both SHA-256 values must equal the reviewed pins. Never use PR artifacts.
- The release-control commit may follow the source commit. Confirm
  `guard.sh` accepts its ancestry, tree difference and verified main tip.
  The existing SDK verification must pass. The release job verifies the ZIP,
  runs Wrangler 4.173.1 with Node 22.23.5 on Ubuntu 24.04, tests the local HTTP
  responses and rechecks all staged bytes and main before upload.

## Sealed transport

Use this path in manual mode only. A reviewed `preview_sha256` requires it.
The source revision S is the frozen signed commit used to build the export.
The later signed main tip M includes the reviewed transport and pins. Do not
replace S with M. Keep the mode unset during preparation.

1. Independently verify the filtered export and the existing rights, reproduction
   and HTTP gates. Outside Git, put only `checked.zip` and
   `checked.SHA256SUMS.txt` in a fresh private input directory. Use the reviewed
   pins for S without `sealed_sha256`. Never upload the plaintext or reuse a key.
2. On an authorized machine, use the reviewed helper with Node 22.23.5.
   Provide a fresh random 256-bit key as 64 lowercase hexadecimal characters
   on stdin. Keep it only in memory until it is provisioned as environment
   secret `GRAPHSPOTLIGHT_SITE_KEY` in `graphspotlight-production`, then discard
   the local value. Use a trusted pipe with tracing and logging off. Never put
   the key in arguments, shell history, files, dispatch inputs or build outputs.

   ```sh
   node deploy/cloudflare/sealed.mjs seal "$PINS" "$INPUT" "$PRIVATE/checked.gcm"
   ```

   The command prints only the ciphertext SHA-256. Verify it independently.
   AES-256-GCM authenticates the repository, environment, format and all input
   pins. Each encryption uses a new 96-bit nonce. Only the resulting ciphertext
   hash is excluded from authenticated data.

3. After approval, stage **only** `checked.gcm` at the immutable non-latest
   release `site-<S>` pointing to S. Use a review PR to record the same pins
   plus `sealed_sha256`. Stop if the tag is taken, a pin changed, the source
   diff exceeds the guard, or protected environment review is unavailable.
4. Dispatch on protected main with M after the required checks and approvals.
   Use the exact signed M as the input SHA. Debug mode must be off. Only the
   offline opening step gets the key. It authenticates and checks both hashes
   before writing either file to a fresh private runner directory. The same
   export verifier, dry run, HTTP gate and final main check still apply.
   Never cache or upload the runner files. After verification, remove the
   one-release key and use the existing Worker version for rollback if needed.
   A failed sealed run must never fall back to public plaintext.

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
