---
title: Edge Bundling for Dense Graphs
description: Route long connections through shared corridors to reduce clutter while every edge stays selectable. Covers options and limits.
---

# Edge bundling

Edge bundling routes long connections through shared corridors to reduce clutter while each edge stays inspectable. It is optional and does not merge edges or change source data or the filtered/grouped view.

```ts
import { createGraphEngine } from '@graphspotlight/engine'
import {
  CanvasGraphRenderer,
  createEdgeBundlingRenderer
} from '@graphspotlight/renderer'

const canvas = new CanvasGraphRenderer()
const renderer = createEdgeBundlingRenderer(canvas, { enabled: true })
const engine = createGraphEngine({ graph, renderer })
```

Install the adapter before mounting. It preserves renderer methods and their
receivers, including custom visuals, layers, bitmap/SVG export and measurement
helpers. Layout measurement and source ownership stay with the engine. Prepared
snapshot identity caches derived geometry; every render and any presentation
context still reaches the underlying renderer. Mutable snapshots recompute.
Unmount/destroy release retained snapshots and reports.

The algorithm groups long visible connections by endpoint cells anchored in
world space at the current zoom. Each group shares its central 44% corridor;
individual branches retain the actual endpoints and arrowheads. Reverse directed
flows remain separate; undirected flows use canonical orientation. Loops, short
connections, existing layout routes and small groups keep their original routes.
This is a deterministic local corridor policy, with no obstacle-avoidance or
force-directed bundling claim. Normal straight/curved rendering is the default.

The underlying renderer must honor `RenderEdge.route` consistently. Canvas
built-ins do; arbitrary custom edge callbacks must draw/pick/export their
provided `visual.geometry`, or their visible/source IDs must be placed in
`excludedEdgeIds`. The adapter cannot infer unrelated custom painted paths.

Focusing, selecting, highlighting or hovering an edge/node restores the affected
original connections instead of drawing them on the common stem. A focused edge
can therefore move away from the hovered corridor; selection or keyboard focus
is the stable way to keep inspecting it. Normal edge picking retains the
renderer’s deterministic overlap tie-break and cannot identify every original
edge from a shared segment. Use `renderer.pickBundle(point)` for a reliable
represented-edge list, and `getBundlingReport()` for all corridors. Bundle picking
uses the nearest corridor; equally near corridors use stable report order, so
overlapping distinct corridors can also be inspected through the full report.
Reports contain visible edge/endpoint IDs and keys, original `sourceEdges`, corridor
points, source version and view identity. Aggregated grouped edges carry engine
provenance; they remain distinct from routing bundles.
Ordinary source edges derive their provenance directly from their own IDs/keys;
the engine adds explicit source records only for aggregate view edges.

`createEdgeBundles(snapshot, options)` also exposes pure derivation. The adapter
feeds its same routed snapshot to rendering and explicit snapshot picking.
PNG/SVG export consumes those routes. New prepared snapshot identities invalidate
camera/zoom, focus, filtering, grouping, positions and display detail together;
there is no weaker cache key that can retain stale presentation.

Defaults are `cellSize: 160`, `minLength: 96`, `minEdges: 3`, `maxEdges: 5000`,
`maxNodes: 20000`, `maxBuckets: 10000`, `maxSourceReferences: 200000`. Distances
are CSS pixels at current zoom. Budget overflow falls back atomically to original
geometry with `fallbackReason`, never a timing-dependent partial route set.
Limits can tighten; hard ceilings are 50,000 edges, 20,000 nodes, 10,000 buckets,
200,000 provenance references. Inputs beyond 50,000 edges report counts while
omitting the potentially huge individual-key list (`individualKeysTruncated`).
Bucket formation is linear plus bounded member sorting, without edge all-pairs.

## Measured cost and quality tradeoff

The raw Node samples use deterministic
four-cloud fixtures and seven sequential samples on Node 22/Linux. At 1,000
nodes/3,000 edges, default cold derivation took 23–46 ms. At 5,000/15,000, the
default 5,000-edge budget returned individual routes in 0.25–0.44 ms. An explicit
`maxEdges: 15000` opt-in took 69–144 ms for cold derivation; prepared warm cache
hits stayed under 0.03 ms. These are host/load-specific routing timings, excluding
Canvas painting and image encoding. Large opt-ins can visibly stall interactive
zoom/focus updates; they do not establish a 60-FPS path or worker execution.

The explicit larger budget formed 170/192 corridors and routed 2,979/15,000
edges. Estimated unique corridor ink was 59%/57% of summed straight-edge length,
with about 1.0034×/1.0036× route detour. This estimate counts shared stems once
but counts every endpoint branch. The baseline sums per-edge straight lengths,
including coincident edges; it does not deduplicate overlaps. It measures neither
actual painted pixels nor readability. Every edge is still drawn, so reduced
draw calls, faster rendering and universally better visual quality are not claimed.

Reproduce after `pnpm build`:

```sh
node --experimental-strip-types scripts/edge-bundling-diagnostic.mjs /tmp/bundling.json
```

[Try the inspected comparison](../../vanilla/edge-bundling/index.html).
The demo compares individual edges, inspects complete corridor membership through
a paginated semantic list, restores focused connections, changes filters/zoom,
exports routed SVG and requires a separate explicit opt-in for 15,000 edges.
