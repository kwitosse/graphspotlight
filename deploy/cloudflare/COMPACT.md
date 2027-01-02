# Review the compact site

This is a candidate profile for the [checked export](README.md). The existing
release still uses its original pins. Nothing here enables deployment. A future
release PR must pin a new filtered archive and manifest from the final approved
main revision, with `"profile": "compact-v1"` in its reviewed metadata.

## Filter inputs

Work on a disposable copy. Preserve the standard rights, attribution,
source-removal and noindex policies. Never use the full site as a webroot.
The operator-owned upstream filter must supply these additional inputs.

1. The vanilla pages share one build (`pnpm examples:build:shared-pages`), so
   `vanilla/THIRD_PARTY_NOTICES.txt` and `vanilla/third-party-modules.json` name
   every package of those pages. `compact.check_shared_notices` pins both files.
   After a dependency change, compare them with the bundles before changing the
   pins. The profile also requires 277 module entries in all and a reviewed
   174-file notice inventory.
2. Before rebuilding filtered VitePress pages and search data, replace
   `docs/project-status.md` in the disposable copy with the bytes returned by
   `compact.public_status(original_bytes)`. This checks the reviewed introduction.
   Keep that route, How it works, the benchmark page and the comparison pages in
   `compact.COMPARE`. Keep all other held pages out. Preserve the reviewed
   citation links in the output, including the Sigma changelog.
3. Keep the external links listed in `compact.EXTERNAL`. Home links to
   the repository, the feature ideas and the two online starters, never to source files.
   The docs home links to the repository and the feature ideas in its footer. `compact.APPS` lists the eleven
   app cards of the Gallery page in order. Home shows the first five and three
   published blog posts.
   The Gallery page and the blog link to the repository and the feature ideas.
   Getting started and the installation guide link to the starters. Home also shows
   one npm command, `compact.HOME_INSTALL`. `compact.checked_html` validates the
   links and `compact.mask_reviewed` then exempts only those literal addresses from
   the private-identifier checks. Use both results for scanning
   only. Preserve the actual links in the site. Do not allow an entire GitHub
   host, account, repository, branch or path prefix.
   The guide for coding assistants shows one command with the repository name,
   `compact.SKILL_COMMAND`.
   `docs/getting-started/preview-tarballs.html` stays online for its readers, but
   not in search engines.
4. Use the source-free Storybook build and its regular
   `scripts/storybook-artifact.mjs` step. The compact profile expects upstream
   fonts already removed. Keep the restricted API index, no raw recipes,
   source panels, source archives, source maps, evidence or coverage files.
   Keep the existing preview stylesheet without rules hiding comparisons or
   project status. The exporter corrects its Markdown rule, so that reviewed links to
   GitHub stay visible. Review the synthetic map picture, 13 pinned sample fixtures,
   icon replacements and notices as for the original release.

## npm alpha content

Keep the same asset, archive and source filters for an alpha export. The
checked package family is version `0.1.0-alpha.11`. Change `ALPHA_VERSION`
and the status digest in `compact.py` only after a newer version is on npm and
the docs name it. Before pinning a new
export, use the release verification for all 27 exact versions, their
`latest` tags and the downloaded tarball checksums.

Project the reviewed alpha status with `compact.public_status`. The
getting-started page selects the matching checks. The public installer page
and its single VitePress hydration file may contain the two reviewed
Vanilla and React commands without a tag or with `@0.1.0-alpha.11`. The commands
stay in the checked assets. Elsewhere the scan
accepts a complete `npm install` command only when it names nothing but the
packages in `PUBLISHED`, without a version or with a published one.

Guides link to the source files of the examples they explain. The private filter
turns links to the hosted copies, which the export leaves out, into GitHub links.
`SOURCES` in `compact.py` lists each address, and the unit tests check that the
file exists. Add new ones there before the build.

In the compact browser check, follow **Build your first graph** on Home, then
**installation guide**, and open each starter guide. Source-checkout and privately supplied preview
instructions remain available. Keep raw sources and source archives outside
the compact export. Storybook keeps the code that its examples show for copying.
The checks match the current pin only. An archived pin needs the checks from its
own release commit.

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

## Optional 16-second Home preview

Keep the silent README clip separate. Do not commit the synchronized video,
put it in the input tar, or upload it as a CI artifact. The operator supplies
only the finished video in a private workspace. Review the
[track attribution](https://onsound.eu/track/push-stomp/) and
[credited web use](https://onsound.eu/licensing/) before release. This use
does not cover a soundtrack download, an SDK asset or a paid advertisement.

For a reviewed compact export to `https://graphspotlight.dev`, include
`preview_sha256` matching `launch_preview.DIGEST` in the release review and
pass `--preview /private/path/push-web.mp4` to both `prepare.py` and
`reproduce.py`. The manifest, ZIP and totals must cover the new Home and
`media/launch-preview.mp4`. Supply neither pin nor file for a release without
the player. The public workflow has no access to this private input.

Run `node deploy/cloudflare/check_preview.mjs` beside the compact browser test
on the verified stage. [Cloudflare serves whole assets for Range requests](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/#range-requests).
The player fetches the complete file on demand and seeks within a browser
blob. Check the direct MP4 link and all three credits even if the browser
cannot decode the clip. Confirm the real MIME, headers and playback on
Safari independently before claiming device support.

## Blog, playground and repository links

`compact.BLOG` lists every published post with its reviewed outbound links. A
new post needs an entry there, or the search launch stops. Posts bring their own
title, description and social card. The demos under `/blog/demos/` stay out of
search. The feed addresses are corrected together with the social metadata.

The header of every page ends with a link to the public repository, so exactly this
address is allowed everywhere. The scripts of the docs also carry the footer link to
the feature ideas. `compact.REPOSITORY_LINKS` names all other links to
the repository, Discussions and StackBlitz for each page. The same link on another
page, a changed address or the bare account name still stops the export.
