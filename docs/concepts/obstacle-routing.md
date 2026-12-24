---
title: Route Edges Around Nodes
description: Route graph edges around measured node rectangles as polylines that drawing, clicks and image export share.
---

# Obstacle-aware routing

`createObstacleRouter` is a layout stage that preserves positions and routes edges
around measured node rectangles. Use it after placing nodes, with complete world
geometry. It emits the same center-anchored polylines used by Canvas drawing,
picking, arrowheads and image export.

```ts
import { createGraphEngine } from '@graphspotlight/engine'
import { createObstacleRouter } from '@graphspotlight/layouts'

const router = createObstacleRouter({ clearance: 8, laneSpacing: 12 })
const engine = createGraphEngine({
  graph: positionedGraph,
  renderer,
  layout: router
})
engine.setLayoutGeometry(engine.createLayoutGeometry({ padding: 8 }))
await engine.runLayout({ output: { edgeRoutes: 'required' } })
console.log(router.getDiagnostics())
```

The graph and renderer above are application-owned. An engine uses its configured
layout; direct callers can also await `router.run(snapshot, { geometry, signal })`
and apply the result with `engine.applyLayoutResult`. The engine validates current
source/view/geometry provenance before accepting artifacts. Automatic measurements
cover base node bodies; use padding for persistent strokes and decorations.

After dragging, install fresh geometry, then run the router again. It validates
cached paths against current obstacles and reuses valid unrelated routes. Moving
an endpoint or changing its size/padding, sibling membership, or a blocking
rectangle reroutes affected paths. The engine clears old artifacts immediately on
source changes; its fallback is visible until the new routes are accepted. Camera
changes use the existing world routes without rerouting.

Editing only a source label also clears the accepted routes and measurements.
A label can change a card's measured size, even on a third node between an
edge's endpoints. During remeasurement the renderer shows its ordinary fallback.
After the host has measured the updated cards, install the current geometry
with `engine.setLayoutGeometry(...)` and await
`engine.runLayout({ output: { edgeRoutes: 'required' } })` as above.
The same router can reuse a path after validating it against the current
obstacles. Results from runs started before the edit cannot restore a stale path.

Try the [interactive routing example](../../vanilla/obstacle-routing/index.html): parallel edges,
a loop, a movable blocker and an unrelated connection. Dragging or the move button
shows how many paths were rerouted, reused or fell back. Picking reports the exact
edge ID of the displayed route.

## Work limits and cancellation

Defaults are 40,000 grid points per search, 100,000 visited search entries and
2,000,000 rectangle/segment checks across a run. These are work bounds, not latency
or supported-node-count guarantees. The coordinate grid is suited to small and
medium measured diagrams; dense/large graphs can reach its explicit limits.

Diagnostics contain `routed`, `reused`, `no-path` or `work-limit` for each edge,
plus actual intersection checks and visited entries. `getDiagnostics()` describes
the latest completed run; cancellation leaves that record unchanged. An edge
without a successful route is omitted from the replacement artifact: Canvas uses
its normal straight/curved/loop fallback, which is **not obstacle-safe**. Inspect
and surface the diagnostics when route quality matters.

`router.cancel()` cancels the active run. A new run supersedes an earlier one.
Direct calls additionally accept an `AbortSignal` in their context. Search yields
regularly; cancellation rejects with an `AbortError` and publishes no partial
routing state. Call `router.dispose()` when finished to cancel work and release
cached paths. Also destroy the engine through its usual lifecycle.

Routes avoid the open interiors of rectangles expanded by measured padding and
`clearance`. Endpoint legs can cross their own rectangle. Cardinal anchors need
no ports. Parallel/reciprocal edges prefer stable outer lanes; constrained cases
use cardinal detours. `laneSpacing: 0` permits shared lanes. Layout constraints,
arbitrary port offsets, optimized crossing counts, edge-edge collision avoidance and globally
optimal diagram aesthetics are outside this bounded stage. Self-loops use distinct
anchors around their own rectangle. Overlapping bodies can leave no valid exit.

The router requires finite positioned nodes and complete, current measurements.
It rejects invalid options, stale geometry and unrepresentable bounds. Source data
and positions remain unchanged; successful results and diagnostics are immutable.

## Fixed ports on measured rectangles

The callback receives the visible edge ID in the layout snapshot. A collapsed
group can supply a synthetic edge ID. For typed group connections, the
application can derive the side from the visible edge's relationship provenance.
A lookup containing only original IDs leaves an unmatched group edge automatic.

Each supplied side fixes the midpoint of that side. The router searches
available sides for an unspecified end.

```ts
const router = createObstacleRouter({
  portSides: (id) =>
    id === 'calls' ? { source: 'right', target: 'top' } : undefined
})
```

Use the router as the sole owner of the end segments. Explicit renderer
anchors override these segments and are outside the obstacle check.

After a port assignment changes, run the layout again. After movement or resize,
refresh measured geometry before running it. A blocked connector yields
`no-path` and the replacement contains no route for that edge. Canvas, picking
and SVG then use the ordinary fallback edge, which can cross an obstacle.
Inspect diagnostics when an application must distinguish successful routes.
Constrained parallel edges can share a path. A loop pinned to the same midpoint
at both ends has no supported route.

### Qualify a bounded port assignment on a pipeline

The <a href="../../storybook/?path=/story/pipeline-port-fixture--route-review-pipeline" target="_self">review pipeline recipe</a>
uses `createLayoutPipeline` with measured hierarchical placement and
`createObstacleRouter`. The host defines its required sides for each
orientation before starting layout. The routing stage applies those sides
after placement. Two parallel links keep separate IDs and use distinct
source sides in this fixture.

The fixture can move a cabinet into the preferred exit's clearance. With
fixed sides the router reports `no-path`. With an explicit alternative
allowed, the host tries that one alternate on the same candidate positions.
The pipeline publishes a result only after all edges have a route. The
example reuses current measurements between attempts. Replacing installed
geometry invalidates the previous routes and starts a separate measurement
cycle.

This qualifies fixed midpoint routing and a small host-owned list of allowed
assignments. Port-driven rank placement, arbitrary port offsets and general
candidate search remain outside the supported workflow. The flat ELK adapter
reports port constraints as unsupported in preflight.
