# Checked static website

Deployment is **off by default**. The only deployment input is a reviewed ZIP plus
a separate SHA-256 list. No private checkout, source archive, raw `dist/site`,
receipt, logs or Git history go to Cloudflare. The VPS is independent. There is
no Worker script, binding, route edit, workers.dev or preview URL.

## Reproduce the current release

Use Bash, isolated Wrangler 4.173.1 on PATH, and the Python that packed the pinned
ZIP. The current pin used Python 3.13.18 with zlib 1.3. Other compressors can
change the ZIP hash even when the manifest matches. A mismatch must stop release. Keep the already filtered and
reviewed inputs outside the checkout. No credentials or network are needed.

```sh
python3 -m unittest discover -s deploy/cloudflare -v
archive="$RECEIPT/filtered.tar.gz"
manifest="$RECEIPT/filtered.SHA256SUMS.txt"
python3 deploy/cloudflare/reproduce.py "$archive" "$manifest"
bash deploy/cloudflare/preflight.sh "$archive" "$manifest" dist/worker-check
```

The golden test produces two independent exports, checks both against
[reviewed.json](reviewed.json), then compares the ZIP, sorted manifest and
receipt byte for byte. Preflight requires a fresh output directory and a free
loopback port 8787. It checks every asset, eight redirects with query preservation
and 22 real 404s through local Wrangler. Run `prepare.py` with the same arguments
for packaging alone. An optional `--origin` must equal the reviewed HTTPS origin.

The current source revision, file count, sizes and SHA-256 values are in
[reviewed.json](reviewed.json). Names inside the ZIP, times, permissions and file
contents are fixed. The docs search index differs between two builds of the same
source, so seal the export of one actual build and keep its filtered inputs.

Only `public/` supplies the Web files.
`public/_headers` is a [control file](https://developers.cloudflare.com/workers/static-assets/headers/).
`wrangler.json` stays above the webroot.
[Free limits](https://developers.cloudflare.com/workers/platform/limits/) apply
even on a larger account. The guard caps the assets directory at 20,000 files,
each at 25 MiB, total at 200 MiB, ZIP at 48 MiB and manifest at 4 MiB.

## Content boundary

- The two filtered input digests and full source revision are mandatory. Every
  member and route must match. There is no path for raw site uploads.
- Replace the three map pictures (two thumbnails and the app card) with the original fictional seven-node topology
  in `service-graph.webp`. Keep the interactive examples and 13 reviewed
  synthetic fixtures. Replace four Storybook icons with the site icon and
  remove four unconfirmed Nunito files and their declarations.
- The site serves one web font, Familjen Grotesk under the SIL Open Font
  License 1.1. `public_export.FONTS` pins `fonts/familjen-grotesk.woff2` and the
  license beside it, `fonts/OFL.txt`, by SHA-256. The export refuses any other
  font and any other file in that folder. The license has its own pin and is
  not part of the inventory below, which covers the notices of bundled code.
- Retain the pinned 222-file attribution inventory, including module lists. Verify all module records against their
  notices. No rights are inferred for future inputs from passing this test.
- Two compiled example chunks display paths without private source links.
  Both onboarding HTML and hydration code explain that this preview has no
  public npm install. Corrections match exact known chunks and occurrence counts.
- Preserve noindex on all 1,724 pages, disallow crawling and set private,
  no-store. These are not authentication controls. Use 1,720 canonical links
  excluding 404 pages and Storybook. Correct 3,190 social image tags.
- [HTML handling](https://developers.cloudflare.com/workers/static-assets/routing/advanced/html-handling/)
  serves folder indexes and redirects individual HTML pages to clean paths.
  The nearest 404 page returns 404. MapLibre worker scripts remain JavaScript
  assets. Live map tiles still depend on the configured external provider.

## Enable only after approval

The [search launch runbook](SEO.md) covers the separately approved indexing mode.

Use the [Checked website workflow](../../.github/workflows/website.yml).
[Workers Builds Free](https://developers.cloudflare.com/workers/ci-cd/builds/limits-and-pricing/)
provides 3,000 minutes per month with a 20-minute build limit. Connecting the
private repository would expose the checkout. Keep Workers Builds disconnected,
including branch previews. GitHub-hosted Linux runs the existing standalone SDK
checks (35-minute ceiling) and the isolated publication job (15 minutes, upload
at most four). Keep spending at zero. Stop if included minutes are unavailable.

1. Protect main with required PR checks and reviews for the workflow, pins,
   export scripts and CLI lock. Require a signed current tip. Configure a
   [protected GitHub environment](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments)
   named `graphspotlight-production`, main only, with required approval for every
   deployment and no administrator bypass. Prevent self-review except in the
   explicit [single-maintainer mode](ACTIVATION.md#single-maintainer-mode).
   Private GitHub Free lacks this protection. Leave the switch unset if
   unavailable. Do not upgrade or change visibility to unblock.
2. Verify the existing dedicated account and asset-only Worker
   `graphspotlight-site` already serve only `graphspotlight.dev`. Confirm preview
   URLs and workers.dev are disabled and record the previous full version ID.
   Only use environment-scoped `GRAPHSPOTLIGHT_ACCOUNT_ID` (variable) and
   `GRAPHSPOTLIGHT_SITE_TOKEN` (short-lived secret). Limit Workers Scripts Edit
   to that isolated account, without DNS, zone or route editing. That permission
   can cover other Workers in the account. Keep deployment off on shared
   accounts or if only broader credentials are available.
3. For the synchronized preview, follow the manual-only
   [sealed transport procedure](ACTIVATION.md#sealed-transport). Never publish
   this ZIP as a release asset. For inputs approved for public download,
   after independent review stage only the two approved files under the
   immutable, non-latest release tag `site-<full-source-sha>` in this repository.
   Use the exact transport names in the table. There is no release writer in CI.
   For subsequent content revisions, audit the filtered archive, update the
   revision-specific corrections, review all changes including rights, and
   replace input and output pins together in a dedicated review PR. Do not
   generate trusted pins automatically. The reviewed source must be an ancestor
   of current main with identical content outside deployment controls.
4. Leave repository variable `GRAPHSPOTLIGHT_WEBSITE_MODE` unset until these
   requirements are satisfied. Select `manual` and dispatch **Checked website**
   on main with the exact full main commit. Recheck the approval and hashes.
   Single-maintainer mode is manual only. Outside that mode, `auto` requires
   separate approval and applies only to protected main pushes updating
   `deploy/cloudflare/reviewed.json`. Retain environment protections.
   Other pushes and all PRs cannot publish. There is one non-cancelling deployment
   group. A superseded main fails the signature and freshness check before upload.
5. The release job validates the ZIP in memory before extraction, installs only
   the isolated hash-locked Linux CLI without lifecycle scripts, runs local HTTP
   checks, then rechecks the exact stage and main. Only the upload step gets
   the Cloudflare credential. The workflow never publishes packages.
6. The HTTPS smoke verifies revision, entry points, worker MIME, headers and
   negative routes. Cloudflare Web Analytics stays on, so the check accepts its
   one script tag before `</body>`; every other byte must match the release.
   Also open both Gallery maps, verify tiles, topology and
   interaction, and exercise Storybook search and API links. No local test proves
   these live account settings, DNS, TLS or edge behavior.

## Stop and roll back

Unset the mode, stop any queued deployments and check the actual version before
retrying a timeout. In Cloudflare Workers & Pages open `graphspotlight-site`,
Deployments, then roll back to the recorded previous known-good version. Verify
the previous revision and headers, 404s, Storybook and both maps. Keep the switch
off through incident review. No DNS or VPS change is needed.
