# GraphSpotlight search launch

## Baseline

The December 15, 2026 live audit found source revision
`edb950995abb1b591914913233a3a88308c7dbd2`. The checked export supplied for review
was built from `ddd6a9a3101093ea4426e09d392e145f0e78314b`, which includes PR #329.
Both use `X-Robots-Tag: noindex, nofollow` and `Cache-Control: private, no-store`.
Live `/robots.txt` disallows all crawlers and `/sitemap.xml` returns a 404.
Keep sensitive content outside the public artifact. Crawl directives apply to
cooperating crawlers.

Live Home, Getting Started, developer docs, comparisons, Gallery and the API
reference resolved at the apex over HTTPS. Storybook's manager, iframe and
query-based deep links also worked. The current `.html` and folder-index
aliases use Cloudflare's automatic 307s. Keep clean URLs for individual HTML files
and slash-ended URLs for folder indexes. The launch policy generates permanent
301s for the selected routes' aliases. Storybook aliases keep their existing
query-preserving 307s. The reviewed export uses the same apex for canonicals and
share images. Home and Gallery shared a title and description, and several docs
used the site-wide description. The launch profile supplies descriptive titles,
descriptions and matching share metadata for each selected page. Verify HTTP
and `www` behavior from the release network before launch. The audit reached
only the HTTPS apex reliably.

## Search intent and landing pages

Position GraphSpotlight as an **open-source TypeScript graph visualization SDK
for embedding interactive node-link views**. Lead with dependency and network
exploration, an SDK-owned Canvas renderer and layout tools, and React and
plain JavaScript integration. Use the runnable examples and documented APIs
as evidence. Compare workflow fit, integration and licenses. Avoid unqualified
claims about performance, feature parity, production support or npm availability.

| Developer intent                     | Query themes                                                                                                                              | First landing page and next step                                                    |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Choose an SDK                        | TypeScript graph visualization SDK, JavaScript network graph library, Canvas node-link graph                                              | `/` → first graph or gallery                                                        |
| Implement a graph                    | React network graph example, JavaScript nodes and edges Canvas                                                                            | `/docs/getting-started/react` or `/docs/getting-started/vanilla` → runnable starter |
| Explore software dependencies        | package dependency graph React, interactive dependency map                                                                                | `/docs/guides/dependency-explorer` → runnable explorer                              |
| Choose a layout                      | force-directed or hierarchical layout for network graphs                                                                                  | `/docs/guides/layouts` → working code examples                                      |
| Plot an infrastructure network       | MapLibre network topology visualization                                                                                                   | `/docs/guides/geographic-infrastructure` → geographic demo                          |
| Evaluate alternatives                | yFiles for HTML alternative, Ogma vs GraphSpotlight, React Flow vs network graph libraries, Sigma.js vs Canvas, Cytoscape.js alternatives | `/docs/compare/` → matching comparison and shared starter                           |
| Look for a working example           | interactive network graph examples, TypeScript graph visualization examples                                                               | `/gallery/` for demos and `/docs/examples/` for code                                |
| Find a supported API or install path | GraphSpotlight TypeScript API, GraphSpotlight npm or alpha status                                                                         | `/docs/api/reference/` or `/docs/project-status` → task-based docs or source setup  |

These are intent hypotheses grounded in the available workflows. The public
registry check on December 30 returned `0.1.0-alpha.10` under the `latest` tag
for all 27 packages. Install commands name no tag. Recheck registry availability before approving launch.

## Crawl policy

The release pin omits `indexing` by default, which selects `preview`.
Preview retains its disallow-all robots file, noindex HTML and global noindex
HTTP header. Only a new reviewed pin with `"indexing": "launch"`,
`"profile": "compact-v1"`, and `"origin": "https://graphspotlight.dev"`
selects the launch policy. Unknown modes fail. The pinned filtered tarball stays
the input. Its manifest admits the same content in both modes. The exporter
writes the three crawl control files and updates `robots.txt` inside the
checked output. Build-site sitemap output stays in the development artifact.

In launch mode the `PAGES` set in [site_seo.py](site_seo.py) defines both
the exact sitemap entries and the only HTML paths exempt from the default
noindex policy. It lists Home, Gallery, the blog, the playground, the npm
explorer, the roadmap, and the public guides, concepts, starters, comparisons,
migration guides and API hubs of the docs. Each page brings its own title and
description from its source: docs pages from the frontmatter, posts from the
blog build. `OVERRIDES` holds the reviewed copy for the few pages whose source
has none, such as the playground and the npm explorer. The export stops if a
title or description is missing, a description is repeated or it is the
site-wide default. It also stops at a blog post or migration guide that the set
does not name. Any other new page, such as a templates page, stays out of search until it is added. Posts keep their own share card. Home also carries `WebSite`
structured data and docs pages a breadcrumb. All listed URLs resolve
directly without queries or fragments. Storybook, embeds, standalone demos,
individual generated API symbols, other docs and errors keep noindex. The
robots file leaves the public artifact crawlable so crawlers can read those
directives. Source downloads, research, evidence and unpublished files stay
outside the export.

Held pages carry a noindex tag of their own. The launch headers repeat it for
whole folders of previews and embeds, including `/blog/demos/`. A rule for each
approved page would exceed the 100 header rules that Cloudflare reads. Only an
approved page inside such a folder, such as the npm explorer and the other apps
under `/react/`, gets exact rules that lift the header again. A missing page elsewhere returns 404 without the
header, and the error page keeps its noindex tag.

Preview keeps private, no-store caching. In launch mode browsers may store
pages but ask before they reuse them, and get a short 304 answer when nothing
changed. Files in the three asset folders have a content hash in their name and
can be reused for a day. They are not marked immutable because the export
corrects a few of them without renaming them.

- Align redirects, absolute self-canonicals, Open Graph URLs and sitemap
  entries. Titles and descriptions describe each page's actual purpose.
  Share cards use the existing reviewed PNGs with alt text and dimensions.
  [Google canonicalization](https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls),
  [Google redirects](https://developers.google.com/search/docs/crawling-indexing/301-redirects),
  [Google title links](https://developers.google.com/search/docs/appearance/title-link),
  [Google snippets](https://developers.google.com/search/docs/appearance/snippet),
  [Open Graph protocol](https://ogp.me/).
- Make important pages discoverable through real links. Use a sitemap as a
  discovery hint and page or response directives for selective indexing.
  [Google crawlable links](https://developers.google.com/search/docs/crawling-indexing/links-crawlable),
  [Google sitemap guidance](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap),
  [Google noindex guidance](https://developers.google.com/search/docs/crawling-indexing/block-indexing).
- Cloudflare serves its automatic aliases as 307s and applies explicit
  redirects before custom headers. It joins repeated headers from several
  matching rules, so the asset rules drop the general `Cache-Control` first.
  [Cloudflare HTML handling](https://developers.cloudflare.com/workers/static-assets/routing/advanced/html-handling/),
  [Cloudflare redirects](https://developers.cloudflare.com/workers/static-assets/redirects/),
  [Cloudflare headers](https://developers.cloudflare.com/workers/static-assets/headers/).

## Release after the separate go decision

1. Freeze the intended source revision. Review the exact URLs and page copy
   in the allowlist, package status, rights and allowed outbound references.
   Follow [the existing activation checklist](ACTIVATION.md) and refresh the
   revision-specific compact corrections and pins together for this new input.
   Preserve the checked closed artifact and previous Worker version ID.
2. Review a fresh launch candidate and pin the archive and manifest digests
   in the dedicated release-pin PR. Then run
   `python3 -m unittest discover -s deploy/cloudflare -v` and run
   `bash deploy/cloudflare/preflight.sh "$archive" "$manifest" "$fresh_output"`
   against the reviewed inputs. The HTTP gate checks every served byte,
   every launch alias with query preservation, both robots policies, deep
   links and held-route 404s. Confirm the production publish approval remains
   separate from the local checks.
3. After authorized production activation, run
   `python3 deploy/cloudflare/check_live.py "$release_dir"`. Check the apex HTTPS
   response, HTTP and `www` behavior, sample headers, canonical tags, share
   images, robots and sitemap from outside the account. Confirm that the
   selected pages are reachable to search crawlers and hold back Search Console
   submission or other external actions until authorized.
4. Roll back to the previous checked closed Worker version if the live checks
   fail. For a later export, remove the launch field or set it to `preview` and
   pin the newly reviewed closed bytes. Verify noindex headers and the missing
   sitemap again. If pages already entered a search index, de-indexing has its
   own approval and recrawl timeline.

## First readiness verification

These numbers belong to the first launch export. The release PR records the
current ones.

The checked-export unit suite ran 28 tests with
`python -B -m unittest discover -s deploy/cloudflare -q`. For the HTTP check,
the source ZIP at `ddd6a9a3` was matched against its SHA-256 manifest. The
preview tree was copied byte for byte. The launch tree was a local test copy
with the proposed SEO transformation applied. The launch copy is not a new
approved release artifact.

The existing `loopback.sh` gate with Wrangler 4.173.1 checked 2,960 served assets,
25 deep links and 23 HTTP 404s in preview, and 2,961 assets, 25 deep links,
52 permanent aliases with query strings and 22 HTTP 404s in launch. Launch
added two files, the sitemap and the redirect control. The redirect control
stays out of the served inventory. The crawler directives and appearance
metadata were checked offline. Repeat the full gate on the newly frozen and
reviewed release artifact before launch.
