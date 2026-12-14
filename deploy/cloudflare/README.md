# Workers Static Assets preflight

This configuration has no active deployment trigger, account, domain, bindings or Worker script.
It consumes a reviewed **filtered archive** and its separate SHA-256 list. Never point
Wrangler at `dist/site`. The full SDK site includes source downloads, evidence and routes
with a different disclosure policy. The VPS and its receiver are independent.

## Run locally

Use Python 3.11+, Bash and an isolated Wrangler 4.173.1 on PATH. No login, Git integration
or token is needed. Keep the two inputs outside the checkout. From the repository root
with `RECEIPT` set to their directory, run the following.

```sh
python3 -m unittest discover -s deploy/cloudflare -v
bash deploy/cloudflare/preflight.sh \
  "$RECEIPT/public-site-d862c72.tar.gz" \
  "$RECEIPT/PUBLIC-PREVIEW-SHA256SUMS-d862c72.txt" \
  dist/worker-check
```

Each invocation needs a fresh output directory and a free loopback port 8787. For a
manifest-only check without Wrangler, replace `bash deploy/cloudflare/preflight.sh` with
`python3 deploy/cloudflare/prepare.py`. Append `--origin https://docs.example` to exercise
absolute canonical links in a separate output. Use an approved, lowercase HTTPS origin
without a path, port or trailing slash. No domain is assumed, registered or contacted.

The operator-reviewed pins in `reviewed.json` bind both input hashes to a full Git revision.
A new release requires a fresh filtered build, privacy audit and reviewed pins. Editing
the pins to match an unreviewed build defeats that boundary. The preparer verifies every
member, revision, Storybook index, route, map worker reference, size and robots policy.
It rejects links, path traversal, duplicates and unexpected members. Only after all checks
pass does it rename the staged directory into place.

- `public/` holds the site and the generated [header policy](https://developers.cloudflare.com/workers/static-assets/headers/). Only this directory can be an assets root.
- `wrangler.json` uses the asset-only configuration from `worker.json`. The receipt,
  logs and configuration remain outside `public/`.
- `receipt.json` records provenance and the generated file hashes, including separate hashes
  for the configuration and header policy. Preserve it for review.
- The wrapper disables metrics and Miniflare location lookup, directs the API base to
  loopback, runs `wrangler deploy --dry-run` and checks every asset through
  `wrangler dev --local`. It exits without any upload step.

## Routing and capacity

[Automatic HTML handling](https://developers.cloudflare.com/workers/static-assets/routing/advanced/html-handling/)
serves folder indexes at `/docs/`, `/gallery/`, `/storybook/` and `/docs/api/reference/`.
An individual page such as `/storybook/iframe.html` redirects to `/storybook/iframe`.
Tests follow the redirects, check query preservation and compare the final bytes.
The search chunk with an `@` uses the encoded URL. Paths are case-sensitive.
[404-page handling](https://developers.cloudflare.com/workers/static-assets/routing/static-site-generation/)
returns the nearest 404 page with status 404. There is no SPA fallback.
MapLibre and layout worker scripts remain regular JavaScript assets. Raster images,
CSV and JSON are local, while the live base map still needs the external tile provider.

The [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) are
20,000 static files per version on Free, 100,000 on Paid and 25 MiB per file.
This check uses the lower file count plus the existing local 200 MiB extraction budget.
The reviewed release has 2,936 assets totaling 97,093,528 bytes, including 1,724 HTML
files. Wrangler's directory scan also counts subdirectories and the control file.

## Manual release decision

1. Keep the first deployment manual. After a release decision, select a dedicated Worker
   and account, require an approved current main SHA and successful release checks, and
   recheck the upstream filtered artifact and both trusted pins. The current receipt is
   a test fixture for this PR. Refresh it for the release revision.
2. Review the staged bytes, selected origin, account, route and previous known-good
   version with the operator. A canonical origin does not create a route. Both
   [workers.dev](https://developers.cloudflare.com/workers/wrangler/configuration/)
   and [preview URLs](https://developers.cloudflare.com/workers/versions-and-deployments/version-urls/)
   are disabled. Verify existing account settings separately. No Git integration is required.
3. The first approved operator action would use Wrangler with the reviewed generated
   config from the isolated stage in a separate protected environment. Revalidate
   membership and hashes immediately before that action. Never pass an assets override.
   Keep network credentials out of the build and tests. No operator action is included here.
4. Before enabling discovery, review the global robots file, per-page noindex metadata,
   header policy and chosen canonical origin together. The current noindex and private,
   no-store policy prevents accidental indexing and stale browser responses. It provides
   no authentication. The default emits zero canonical URLs. With an origin, 1,720 pages
   receive canonical links, excluding the 404 pages and query-driven Storybook.
5. On the target verify the actual route and TLS, revision marker, response headers and
   caching, the 404 matrix, search, API and interactive Storybook links. Open both map demos
   from the Gallery, verify worker MIME, tile loading, rendering and topology switching.
   Restore the previous version and repeat those checks on failure.

## Later automation

In a separate review, connect a protected deployment job to successful release checks
for the exact current main commit. Make the reviewed filtering and validation pipeline
produce an authenticated immutable archive and manifest for each revision before
retiring the static pins. Serialize deployments and recheck freshness before activating.
Start with a required environment reviewer. Only remove that gate after explicit approval.
Keep pull requests and forks credential-free. If adopting Workers Builds, select only
`main`, disable [non-production builds](https://developers.cloudflare.com/workers/ci-cd/builds/build-branches/)
and verify no preview command runs. Use one deployment path to avoid duplicate releases.
