# Project status

GraphSpotlight is a development preview. The source repository is public.
The complete SDK is not yet available on npm. On December 15, 2026, the public registry listed `@graphspotlight/core@0.1.0-alpha.0` and `@graphspotlight/adapter-csv@0.1.0-alpha.0`. These individual prereleases do not provide the full SDK.
[Build from source](./getting-started/#build-from-a-source-checkout) to try the SDK.
Six core packages carry the main API. The others are optional or experimental.
The local site demonstrates repository builds. Installed tarball checks verify
package adoption independently of distribution. Use
[release provenance](./releases.html#identify-the-preview-you-are-using) to compare a built preview, its example sources and a newer checkout.

[Browse the examples](./examples/) or open the
[API reference](./api/reference/index.html). The library-owned implementation
uses the selected MIT policy; third-party code, fonts and notices keep their
own terms. Registry authentication and control of the `@graphspotlight` scope are
not established by a successful build or deployment.

## Verified preview capabilities

| Area                         | Current scope                                                                                                                                                                                                                     |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Source data                  | Validated raw graphs and immutable snapshots; atomic mutations/collections, JSON and business-record mapping, ID reconciliation and explicitly requested neighbor loading                                                         |
| Views                        | Source-preserving filters, nested groups/collapse, explicit virtual relationships and independent business-key edge summaries with provenance; each mode has documented combination limits                                        |
| Rendering                    | Canvas drawing/picking, shared edge/marker geometry, multiline and additional labels, bounded automatic label placement, custom visuals/assets, measured rectangle bodies and optional HTML/layer extensions                      |
| Layout and analysis          | Manual sync/async and Worker layouts, incremental/fixed-position workflows, constrained DAG stages, measured geometry/artifacts, opt-in force simulation and optional pure graph analytics                                        |
| Input and navigation         | Shared Vanilla/React pointer policy, pan/zoom, selected-node group drag, opt-in rectangle/polygon selection with explicit endpoint-based edge semantics, keyboard/touch helpers, context payloads and bounded viewport navigation |
| Exploration                  | Accessible companion/search/filter helpers, independent focus/selection, saved views and navigation history; applications own their product UI and transport                                                                      |
| Data exchange                | Optional CSV/TSV import, bounded GraphML and static GEXF subsets, and explicit Graphology snapshot capture/pull plus detached consumer export                                                                                     |
| Framework bindings           | Thin React binding with controlled/uncontrolled selection, callbacks, source selector subscriptions and scoped extensions; experimental Vue 3, Svelte 5 and Angular 20 bindings                                                   |
| Analysis workflows           | Transitive reduction with path evidence, paths and flows, reversible what-if topology checks, time filter and timeline, shareable investigation stories                                                                           |
| Editing (experimental)       | Opt-in ports, edge reconnect/create/delete, undo/redo with conflict refusal, subgraph clipboard, snapping, resize, bend points and a node palette                                                                                 |
| GPU and scale (experimental) | Opt-in WebGL2 renderer, GPU force layout and density overview, each with a Canvas or CPU fallback; device-specific qualification remains open                                                                                     |
| Spatial (experimental)       | Opt-in 3D view for XYZ coordinates or named layers, with its own camera, node picking, keyboard input and PNG export                                                                                                              |
| Diagnostics                  | Scalar engine/runtime inspection and bounded default-off lifecycle observations; renderer details are optional capabilities                                                                                                       |
| Export                       | Browser bitmap/SVG export plus explicit packaged Chromium jobs for PNG, SVG and single-page PDF; see the environment and scope limits below                                                                                       |

These workflows have named unit/type/browser evidence, not blanket compatibility
with every renderer feature or every combination. The
[interaction guide](./guides/interactions.html),
[GraphML guide](./guides/graphml-exchange.html),
[GEXF guide](./guides/gexf-exchange.html),
[Graphology/reconciliation guide](./concepts/data-reconciliation.html),
[saved views](./concepts/saved-views.html) and
[diagnostics guide](./concepts/runtime-diagnostics.html) describe their contracts.

## Choosing the optional GraphML and ELK packages

Use `@graphspotlight/adapter-graphml` to exchange a flat multigraph with explicit
IDs and typed scalar keys. The packed adapter preserves parallel edges, loops and
mixed directions. Coordinates, dimensions and group references can travel as
declared scalar fields. Mapping them to visual geometry or membership belongs to
the application. Nested groups, ports, undeclared keys and structured extension
elements produce diagnostics and reject the document atomically. The adapter
depends on Core and the Apache-2.0 parser `@federicocarboni/saxe` 0.8.0. Both are
leaves in the locked runtime dependency graph. The tarball includes the parser
license and notice. [GraphML exchange contract](./guides/graphml-exchange.html)

Use `@graphspotlight/layout-elk` for measured, flat Layered placement with
orthogonal or polyline routes. The host supplies elkjs and owns its Worker.
Parallel edges and self-loops are supported. Preflight reports compound
placement, constrained ports and exact pins as unsupported. The built-in
obstacle router is available when node positions are already supplied.
[ELK setup and layout choices](./guides/layouts.html) ·
[Obstacle routing](./concepts/obstacle-routing.html)

The MIT adapter installs Core and Layouts. In the repository lockfile, Layouts
brings Dagre 3.1.1 with Graphlib 4.0.5, and d3-force 3.0.0 with d3-dispatch,
d3-quadtree and d3-timer 3.0.1. The optional peer in the examples is elkjs
0.12.1 (EPL-2.0 OR GPL-3.0-or-later). A browser worker that bundles elkjs ships
its own upstream code and needs the corresponding source and attribution notices.
The adapter tarball excludes elkjs. WebGL rendering and GPU force layout remain
separate experimental choices with Canvas and CPU paths. Hardware performance
acceptance is still open.

## Node, server rendering and geographic work

[Local package adoption](./headless-artifacts.html) verifies actual tarballs in
an isolated offline consumer, fresh Node imports, CPU layouts/analytics, strict
installed declarations and React's server-rendered host container. That host
container is not a server-rendered Canvas graph or a hydration guarantee.

[Browser-backed export](./guides/headless-export.html) runs only on an explicit
Node API/CLI job, with matching Playwright/Chromium installed. It produces real
PNG/SVG and an aspect-fit single-page PDF from the same SVG scene. Supported
built-in styles, file/pixel/time bounds, system-font variability and excluded
HTML/custom-asset paths are explicit. Physical printing and multipage layout
have not been verified. Export evidence
records actual pixel, geometry, PDF-parser and cleanup checks.

Geographic anchor validation is available as a pure optional data entrypoint.
The separate [MapLibre presentation](./guides/maplibre-overlay.html) entrypoint
attaches an app-owned 6.19.0 map, with a flat Mercator contract, coherent CSS/DPR
projection, explicit geographic picking/camera methods and scoped lifecycle.
It preserves source and topology coordinates. The adapter's opt-in
[composite map export](./guides/maplibre-overlay.md#export-a-map-with-its-graph)
captures a current basemap, graph overlay and attribution in one PNG. The
current source also includes explicit input composition, saved map/topology
mode, bounded dateline policies and an
[application-owned provider recipe](./guides/maplibre-providers.html). The
[Vanilla/React infrastructure examples](./guides/geographic-infrastructure.html)
use synthetic data and local assets; they do not establish production-provider,
physical-device or general geographic quality acceptance.
The combined evidence records the actual package,
custom-layout and geographic checks with their limits and original failures.

## Evidence boundaries

A passing Chromium workflow is not a physical touch-device, screen-reader or
cross-browser certification. The Canvas has no per-item semantic DOM; use the
existing companion/list paths and verify them with the actual target users and
devices. Application-owned forms and accessible controls remain important.

Performance evidence retains its exact fixtures,
hosts, phases, raw failures and measured revisions. The native SVG
READY-disposal correction passed its unchanged strict DOM gate on the
recorded revision, was integrated
via PR #142 and closed PERF-02 #123. Decoder-memory plateau, sustained mixed
workloads, scenario variance and the device/GPU matrix remain separate open
gates. Functional checks, owned-handle cleanup and isolated optimizations do not
establish general graph-size, frame-rate or physical-paint guarantees.

The native Canvas renderer is the default backend; the WebGL renderer is an
opt-in alternative. Database/auth services, collaboration backends, hyperedges
and alternative matrix/Sankey views, and advanced geographic capabilities
require their own accepted contracts.
See [release status](./releases.html) before treating this preview as a supported
registry release.
