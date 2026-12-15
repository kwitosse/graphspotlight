# Review the compact site

This is a candidate profile for the [checked export](README.md). The existing
release still uses its original pins. Nothing here enables deployment. A future
release PR must pin a new filtered archive and manifest from the final approved
main revision, with `"profile": "compact-v1"` in its reviewed metadata.

## Filter inputs

Work on a disposable copy. Preserve the standard rights, attribution,
source-removal and noindex policies. Never use the full site as a webroot.
The operator-owned upstream filter must supply these additional inputs.

1. Build the shared vanilla analysis bundle last among the builds writing to
   `dist/examples/vanilla`. In the full site build, structural lanes can replace
   its React notices with an empty list. Run
   `pnpm examples:build:analysis-views` before the last `node scripts/assemble-site.mjs`.
   Check the shared directory's notices against the other bundles before
   packaging. Stop if any other attribution would be lost. The checked profile
   requires the exact React, React DOM and Scheduler records, 168 module entries
   in all, and a reviewed 205-file notice inventory.
2. Before rebuilding filtered VitePress pages and search data, replace
   `docs/project-status.md` in the disposable copy with the bytes returned by
   `compact.public_status(original_bytes)`. This checks the reviewed introduction.
   Keep that route, How it works and the six explicit comparison pages in
   `compact.COMPARE`. Keep all other held pages out. Preserve the reviewed
   citation links in the output, including the Sigma changelog.
3. Keep the three exact `compact.SOURCES` hrefs only on Home and Gallery.
   Exempt only those literal attributes from private-identifier checks after
   `compact.checked_html` validates the links. Use its return value for scanning
   only. Preserve the actual links in the site. Do not allow an entire GitHub
   host, account, repository, branch or path prefix.
4. Use the source-free Storybook build and its regular
   `scripts/storybook-artifact.mjs` step. The compact profile expects upstream
   fonts already removed. Keep the restricted API index, no raw recipes,
   source panels, source archives, source maps, evidence or coverage files.
   Keep the existing preview stylesheet without rules hiding comparisons or
   project status. The exporter corrects the Markdown rule for the one approved
   changelog. Review the synthetic map thumbnail, 13 pinned sample fixtures,
   icon replacements and font notices as for the original release.

## npm alpha content

Keep the same asset, archive and source filters for an alpha export. The
checked package family is version `0.1.0-alpha.0`. Before pinning a new
export, use the release verification for all 23 exact versions, their
`alpha` tags and the downloaded tarball checksums.

Project the reviewed alpha status with `compact.public_status`. The
getting-started page selects the matching checks. The public installer page
and its single VitePress hydration file may contain the two reviewed
Vanilla and React commands with `@alpha` or `@0.1.0-alpha.0`. The commands
stay in the checked assets. The scan exempts only those exact blocks.

In the compact browser check, follow **Install the npm alpha** on Home and
open each starter guide. Source-checkout and privately supplied preview
instructions remain available. Keep raw sources and source archives outside
the compact export. The earlier preview status and archived release pins
remain valid.

## Review before upload

Use the two-pass golden test and preflight in the [runbook](README.md) against
the new reviewed pins. Run the interaction test on the verified stage in a
separate terminal while the local server is running. Use the project's existing
Playwright installation with Chromium and WebKit.

```sh
(cd dist/worker-check && wrangler dev --local --ip 127.0.0.1 --port 8787 --config wrangler.json)
node deploy/cloudflare/check_compact.mjs
```

The browser test blocks remote network requests and supplies a local style for
MapLibre. It exercises the real local Worker file, selection and topology in
Chromium. Small WebKit viewports emulate touch. Test physical devices, real
tile connectivity and Cloudflare routing separately. The local and HTTPS
probes include the extra positive routes and keep unknown comparisons at 404.

If the UI, package status, bundle hashes or rights change, review the changes
before updating the allowlist and pins. Continue with [production approval](ACTIVATION.md)
only after the signed main and checked export match.
