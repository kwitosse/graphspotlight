---
title: Alpha Status, License and Browsers
description: 'What to expect from the GraphSpotlight alpha: stability, MIT license, main and experimental packages, tested browsers and support.'
---

# Project status

GraphSpotlight is in public alpha. All 27 SDK packages are available on npm at
`0.1.0-alpha.11`.
[Install the alpha](./getting-started/isolated-consumers.md#run-the-starter-in-a-new-project)
or [build from source](./getting-started/#build-from-a-source-checkout).

- **Changes:** The API can change between alpha releases. Pin an exact version
  and test an update in your app before you ship it.
- **License:** GraphSpotlight's own code is under the MIT license, also for
  commercial and closed-source apps. Third-party code, fonts and notices keep
  their own terms.
- **Main packages:** Core, engine, renderer, layouts, interactions and React
  carry the main API. The others are optional.
- **Experimental:** Vue, Svelte and Angular bindings, graph editing, GPU
  rendering and layout, and the 3D view.
- **Browsers:** Chrome and Edge 99, Firefox 125, Safari 16.4, or newer.
  [How we know](./guides/company-questions.md#browsers). Test the browsers and
  phones your users have.
- **Accessibility:** Usable with a keyboard, with
  [known gaps against WCAG 2.2 AA](./concepts/wcag.md).
- **Graph size:** There is no guaranteed size. [Large graphs](./guides/large-graphs.md)
  lists the limits and settings that matter.
- **Support:** There is no support contract. The packages are published with npm
  provenance, so you can trace each one to its source.

Do you need answers for a security, legal or architecture review? Read
[Questions companies ask](./guides/company-questions.md).

[Browse the examples](./examples/), open the
[API reference](./api/reference/index.html) or
[compare other libraries](./compare/).

## Verified preview capabilities

| Area                         | Current scope                                                                                                                                                                                                                                                                 |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Source data                  | Validated raw graphs and immutable snapshots; atomic mutations/collections, JSON and business-record mapping, ID reconciliation and explicitly requested neighbor loading                                                                                                     |
| Views                        | Source-preserving filters, nested groups/collapse, explicit virtual relationships and independent business-key edge summaries with provenance; each mode has documented combination limits                                                                                    |
| Rendering                    | Canvas drawing/picking, shared edge/marker geometry, multiline and additional labels, bounded automatic label placement, custom visuals/assets, own components as nodes and edges, measured rectangle bodies and optional HTML/layer extensions                               |
| Layout and analysis          | Automatic first layout, layouts for hierarchies, networks and well-known diagrams, manual sync/async and Worker layouts, incremental/fixed-position workflows, constrained DAG stages, measured geometry/artifacts, opt-in force simulation and optional pure graph analytics |
| Input and navigation         | Shared Vanilla/React pointer policy, pan/zoom, selected-node group drag, opt-in rectangle/polygon selection with explicit endpoint-based edge semantics, keyboard/touch helpers, context payloads and bounded viewport navigation                                             |
| Exploration                  | Ready-made search, filter, details panel, path finder, table, notes, neighborhood focus, lens, context menu and toolbar; loading of neighbors, grouping by a field and pattern search; accessible companion, independent focus/selection, saved views and navigation history  |
| Data exchange                | Optional CSV/TSV, Mermaid flowchart, Graphviz DOT and Neo4j result import, bounded GraphML and static GEXF subsets, and explicit Graphology snapshot capture/pull plus detached consumer export                                                                               |
| Framework bindings           | Thin React binding with controlled/uncontrolled selection, callbacks, source selector subscriptions and scoped extensions; experimental Vue 3, Svelte 5 and Angular 20 bindings                                                                                               |
| Analysis workflows           | Transitive reduction with path evidence, paths and flows, reversible what-if topology checks, questions with a visible answer, changes between two versions, time filter, timeline and event timeline, shareable investigation stories                                        |
| Editing (experimental)       | Opt-in ports, edge reconnect/create/delete, undo/redo with conflict refusal, subgraph clipboard, snapping, resize, bend points, right-angled edges, movable lanes, drawing tools and a node palette                                                                           |
| GPU and scale (experimental) | Opt-in WebGL2 renderer, GPU force layout and density overview, each with a Canvas or CPU fallback; device-specific qualification remains open                                                                                                                                 |
| Spatial (experimental)       | Opt-in 3D view for XYZ coordinates or named layers, with its own camera, node picking, keyboard input and PNG export                                                                                                                                                          |
| Diagnostics                  | Scalar engine/runtime inspection and bounded default-off lifecycle observations; renderer details are optional capabilities                                                                                                                                                   |
| Export                       | Browser bitmap, SVG, PDF and video export, SVG and PNG on a server without a browser, plus explicit packaged Chromium jobs for PNG, SVG and single-page PDF; see the environment and scope limits below                                                                       |

These workflows have named unit/type/browser evidence, not blanket compatibility
with every renderer feature or every combination. The
[interaction guide](./guides/interactions.html),
[GraphML guide](./guides/graphml-exchange.html),
[GEXF guide](./guides/gexf-exchange.html),
[Mermaid and Graphviz guide](./guides/diagram-import.html),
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

Use `@graphspotlight/layout-elk` for measured Layered placement with
orthogonal or polyline routes, open groups and fixed edge ends. The host supplies elkjs and owns its Worker.
Parallel edges and self-loops are supported. Preflight reports exact pins as
unsupported. The built-in
obstacle router is available when node positions are already supplied.
[ELK setup and layout choices](./guides/layouts.html) ·
[Obstacle routing](./concepts/obstacle-routing.html)

The MIT adapter installs Core and Layouts. In the repository lockfile, Layouts
brings Dagre 3.1.5 with Graphlib 4.1.0, and d3-force 3.0.1 with d3-dispatch,
d3-quadtree and d3-timer 3.0.2. The optional peer in the examples is elkjs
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
opt-in alternative. Database/auth services, collaboration backends, hyperedges,
matrix views and advanced geographic capabilities
require their own accepted contracts.
See [release status](./releases.html) before treating this preview as a supported
registry release.
