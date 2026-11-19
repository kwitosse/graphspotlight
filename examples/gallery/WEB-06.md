# WEB-06 gallery evidence

[Issue #158](https://github.com/kwitosse/graph-tool-research/issues/158) · [WEB program #150](https://github.com/kwitosse/graph-tool-research/issues/150) · [Backlog #134](https://github.com/kwitosse/graph-tool-research/issues/134)

The gallery derives its cards, result count, platform options, feature options and links from the existing manifest. Search and the selected platform and feature combine with AND. The URL uses `q`, `section` and `feature`. Successive edits during a single search input session share one history entry. Reset clears the three keys and preserves unrelated parameters and the anchor. New manifest entries appear automatically and have a text fallback until a matching preview exists.

## Preview provenance

The demos were built in candidate `9b713b5c4393ca804725866b3040870a9ec308ce` from the unchanged example sources at main `64e241f7ca0c42a02835d00ee8dfd22ae802fe46`. That revision includes the four new examples from PR #223. Playwright 1.61.1 ran Chromium Headless Shell 149.0.7827.55 at DPR 1, with reduced motion, against `dist/examples` served locally over HTTP.

- Open each manifest preview route in a fresh page. Require the exact expected route, a successful HTTP response, a page title, loaded fonts and a visible Graphora canvas. Reject page errors and failed HTTP responses.
- Use the available completion states for the two performance fixtures, data roundtrip, structural layouts and composable filters. Wait for Geo's “Map ready” status and visible MapLibre canvas using SwiftShader. Select Weighted layout Worker in Force Layout and wait for the completed Worker job. In Composable Filters, open Semantic zoom and choose Detail zoom. Open Services and Nested team in both group demos and wait for the new member's card. Commit the successful batch in Batch Mutations.
- Read Canvas 2D pixels at roughly 300 ms intervals. Require more than 20 sampled pixels to differ from the first pixel and the sampled hash to stay stable across four consecutive comparisons. Screenshot the graph canvas region, including the rendered overlays in that region. Use the full scene region for Geo so the local reference grid is visible.
- Inspect all 40 screenshots as contact sheets and retake clipped or sparse scenes. For sparse frames, trim outer whitespace with padding around the graph, then proportionally resize and center each capture on a 640 × 360 frame. Encode WebP at quality 85 with no up-front image data in the gallery script. The 40 image files total 230,616 bytes. The browser lazy-loads each image.

The preview filename is the manifest ID plus `.webp`. Viewports and capture sizes below are in CSS pixels. Capture size refers to the untrimmed PNG region.

| Example ID                          | Route                                      | Viewport    | Capture    |
| ----------------------------------- | ------------------------------------------ | ----------- | ---------- |
| `react-geographic-infrastructure`   | `/geo-maplibre/react/index.html`           | 1440 × 1000 | 1042 × 540 |
| `vanilla-geographic-infrastructure` | `/geo-maplibre/vanilla/index.html`         | 1440 × 1000 | 1042 × 540 |
| `react-local-groups`                | `/react/local-groups/index.html`           | 1440 × 1000 | 1318 × 620 |
| `vanilla-local-groups`              | `/vanilla/local-groups/index.html`         | 1440 × 1000 | 1318 × 620 |
| `vanilla-layout-updates`            | `/vanilla/layout-updates/index.html`       | 1440 × 1000 | 788 × 521  |
| `react-layout-updates`              | `/react/layout-updates/index.html`         | 1440 × 1000 | 788 × 521  |
| `performance-combined-quality`      | `/performance/combined-quality/index.html` | 1440 × 1000 | 1278 × 520 |
| `vanilla-version-comparison`        | `/vanilla/version-comparison/index.html`   | 1440 × 1000 | 590 × 321  |
| `vanilla-structural-layouts`        | `/vanilla/structural-layouts/index.html`   | 1440 × 1000 | 1440 × 620 |
| `vanilla-dependency-flow`           | `/vanilla/dependency-flow/index.html`      | 1440 × 1000 | 921 × 538  |
| `react-dependency-flow`             | `/react/dependency-flow/index.html`        | 1440 × 1000 | 921 × 538  |
| `vanilla-investigations`            | `/vanilla/investigations/index.html`       | 1440 × 1000 | 921 × 540  |
| `vanilla-edge-bundling`             | `/vanilla/edge-bundling/index.html`        | 1440 × 1000 | 1130 × 620 |
| `vanilla-exploration`               | `/vanilla/exploration/index.html`          | 1440 × 1000 | 1090 × 560 |
| `react-html-nodes`                  | `/react/html-nodes/index.html`             | 1440 × 1000 | 1440 × 560 |
| `vanilla-basic`                     | `/vanilla/basic/index.html`                | 1440 × 1000 | 1440 × 520 |
| `vanilla-data-roundtrip`            | `/vanilla/data-roundtrip/index.html`       | 1440 × 1000 | 863 × 480  |
| `vanilla-force-layout`              | `/vanilla/force-layout/index.html`         | 1440 × 1000 | 1440 × 671 |
| `vanilla-grid-layout`               | `/vanilla/grid-layout/index.html`          | 550 × 800   | 550 × 711  |
| `vanilla-layout-geometry`           | `/vanilla/layout-geometry/index.html`      | 1440 × 1000 | 1440 × 919 |
| `vanilla-interaction`               | `/vanilla/interaction/index.html`          | 960 × 680   | 960 × 618  |
| `vanilla-custom-styles`             | `/vanilla/custom-styles/index.html`        | 1440 × 1000 | 720 × 520  |
| `vanilla-composable-filters`        | `/vanilla/composable-filters/index.html`   | 1440 × 1000 | 1440 × 560 |
| `vanilla-clustering`                | `/vanilla/clustering/index.html`           | 960 × 680   | 960 × 619  |
| `vanilla-expand-collapse`           | `/vanilla/expand-collapse/index.html`      | 960 × 680   | 960 × 613  |
| `vanilla-image-export`              | `/vanilla/image-export/index.html`         | 1440 × 1000 | 1440 × 721 |
| `vanilla-node-shapes`               | `/vanilla/node-shapes/index.html`          | 1440 × 1000 | 1440 × 520 |
| `vanilla-batch-mutations`           | `/vanilla/batch-mutations/index.html`      | 1440 × 1000 | 1440 × 907 |
| `react-basic`                       | `/react/basic/index.html`                  | 1440 × 1000 | 958 × 559  |
| `react-callbacks`                   | `/react/callbacks/index.html`              | 1440 × 1000 | 802 × 559  |
| `performance-medium-graph`          | `/performance/medium-graph/index.html`     | 1440 × 1000 | 1440 × 922 |
| `react-explorer`                    | `/react/explorer/index.html`               | 1440 × 1000 | 848 × 650  |
| `vanilla-first-graph`               | `/vanilla/first-graph/index.html`          | 1440 × 1000 | 1440 × 360 |
| `react-first-graph`                 | `/react/first-graph/index.html`            | 1440 × 1000 | 1440 × 360 |
| `vanilla-obstacle-routing`          | `/vanilla/obstacle-routing/index.html`     | 1440 × 1000 | 1440 × 560 |
| `vanilla-bounded-traversal`         | `/vanilla/bounded-traversal/index.html`    | 1440 × 1000 | 1060 × 561 |
| `vanilla-layers`                    | `/vanilla/layers/index.html`               | 1440 × 1000 | 1050 × 479 |
| `vanilla-csv-import`                | `/vanilla/csv-import/index.html`           | 1440 × 1000 | 1152 × 401 |
| `vanilla-graphml`                   | `/vanilla/graphml/index.html`              | 1440 × 1000 | 1058 × 399 |
| `vanilla-gexf`                      | `/vanilla/gexf/index.html`                 | 1440 × 1000 | 1058 × 399 |

## Gallery review

Both captures use the same combined search and filter state (`/gallery/?q=dependency&section=react&feature=measured-layout#example-search`) in the locally assembled artifact. The React platform control has keyboard focus.

- [Wide gallery, 1440 × 900](evidence/gallery-wide.webp)
- [Narrow gallery, 390 × 1250](evidence/gallery-narrow.webp)

The browser cases cover the combined filter state, keyboard focus and result status, reset and zero results, deep links and history, widths from 320 to 1440 px, image loading and failure, and the actual demo, source and guide targets. The manifest assertions cover all 40 entries, including the four added by #223. The image check compares each served asset to its checked-in bytes. The gallery also passed an additional strict TypeScript check with Vite client types.

Platform sections already identify the framework or performance category. The historical request for structured per-example prerequisites remains open. Physical touch and assistive-technology behavior still have no device or screen reader evidence from this run.

## Documentation-reference preview refresh — 2026-11-19

The existing `vanilla-documentation-references.webp` now shows the app-owned
short names and line/occurrence captions from source `c7c44280`. It is a native
640 × 360 Canvas WebP captured in Chromium at DPR 1 after public Fit, with the
default topic, all 25 source items and no selection. An explicit 642 × 362 graph
border box yields that native client surface; there is no offline crop, resize
or image editing. At this thumbnail height labels are tighter than the reviewed
320/390/1440 app views; no collision-free thumbnail claim is made. Original
capture script, stable RGBA hashes, source/build hashes and receipt are retained
in the private `review-artifacts/web11-reference-readability-2026-11-19/` archive.
No gallery filters, manifest registrations or navigation changed.
