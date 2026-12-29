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
await engine.runLayout({ measureNodes: { padding: 8 } })
console.log(router.getDiagnostics())
```

In React, pass the router as the `layout` of a graph whose nodes have positions.
Without `measureNodes`, the engine measures the nodes itself and adds no padding.
A run with `output: { edgeRoutes: 'ignore' }` changes nothing and draws straight
edges.

The graph and renderer above are application-owned. An engine uses its configured
layout; direct callers can also await `router.run(snapshot, { geometry, signal })`
and apply the result with `engine.applyLayoutResult`. The engine validates current
source/view/geometry provenance before accepting artifacts. Automatic measurements
cover base node bodies; use padding for persistent strokes and decorations.

After a change in your own code, run the router again. It validates
cached paths against current obstacles and reuses valid unrelated routes. Moving
an endpoint or changing its size/padding, sibling membership, or a blocking
rectangle reroutes affected paths. The engine clears old artifacts immediately on
source changes; its fallback is visible until the new routes are accepted. Camera
changes use the existing world routes without rerouting.

Editing only a source label also clears the accepted routes and measurements.
A label can change a card's measured size, even on a third node between an
edge's endpoints. During remeasurement the renderer shows its ordinary fallback.
After the host has measured the updated cards, run the router again.
The same router can reuse a path after validating it against the current
obstacles. Results from runs started before the edit cannot restore a stale path.

## After a drag

With `rerouteOnDrag`, the engine does this by itself when someone has moved a node:

```ts
import type { GraphId } from '@graphspotlight/core'

const portSides = (id: GraphId) =>
  id === 'calls' ? ({ source: 'right' } as const) : undefined

const engine = createGraphEngine({
  graph: positionedGraph,
  renderer,
  layout: createObstacleRouter({ clearance: 12, portSides }),
  rerouteOnDrag: { clearance: 12, portSides }
})
```

`true` uses the default distances. Repeat the options of your router here, because
the engine does not read them from the layout. It routes only the edges of moved
nodes and those that a moved node now covers. All other routes stay, also during the
drag and after other changes to the data. If you change node sizes or labels, run the
router again.

It also works after the hierarchical layout and after your own layouts that return
edge routes. Where the clearance leaves no way between two nodes, it tries again with
2 units. An edge that still has no way becomes a straight line. `getDiagnostics()` of
your router does not include these runs.

## How lines are chosen

The router looks for short paths with few bends and few crossings. A path accepts
a detour of half a node size to avoid crossing one other edge. Each path follows the sides of the rectangles, so it stays close to its two nodes.

Edges without a common node get their own lines. After the search, the router
moves lines that lie on top of each other `laneSpacing` world units apart. In a
narrow passage it uses a smaller distance. The first and last line of a route
stay at the middle of a node side. Two such lines can still overlap for a short
stretch when a crowded diagram leaves no other way.

Edges that start or end at the same node may share a line near it, unless you give
[each edge its own line](#a-line-of-its-own-for-each-edge). Parallel and
opposite edges between the same two nodes, and several self-loops of one node,
use different sides or separate lines. `laneSpacing: 0` turns the separation off
and permits shared lines.

Try the [interactive routing example](../../vanilla/obstacle-routing/index.html): parallel edges,
a loop, a movable blocker and an unrelated connection. Dragging or the move button
shows how many paths were rerouted, reused or fell back. Picking reports the exact
edge ID of the displayed route.

## A line of its own for each edge

By default, edges of one node leave from the middle of its sides and can share a
line. With `ends: 'separate'`, each edge has its own line and its own place on the
side of the node. We recommend it for diagrams in which a reader must be able to
follow every edge from end to end:

```ts
const router = createObstacleRouter({ ends: 'separate' })
```

The places are `laneSpacing` apart, and closer where many edges meet at a small
node. They use the middle three quarters of a side. Two nodes that face each other
get a straight edge where the default needs a small step, so most of our benchmark
graphs need fewer bends. Routing can take up to 40 % longer.

A side from `portSides` keeps its middle. With `laneSpacing: 0`, the option has no
effect. For `rerouteOnDrag`, repeat the option there. The points of a route still
start and end at the middle of its nodes. If an edge uses another place, the second
point lies inside the node, where the node covers the line.

## One line for several edges

Ten services that write to one queue make ten lines next to each other. With
`sharedLines`, they join one line and enter the queue together:

```ts
const router = createObstacleRouter({ sharedLines: 'target' })
```

- `'target'` joins edges that end at the same node, `'source'` those that start
  there, and `'both'` does both.
- A list names the edges and gives a node several lines, for example one for each
  kind of edge: `[{ end: 'target', edges: ['read-1', 'read-2'] }, { end: 'target',
edges: ['write-1', 'write-2'] }]`. Add `ends: 'separate'` so that each line gets
  its own place at the node.

Every edge remains an edge. It has a part of its own, where a pointer finds exactly
this edge. On the shared part, a click selects one of the edges there. With
`laneSpacing: 0`, the line stays close to the nodes, so the own parts are short.

Edges from opposite sides of a node can form two lines. Of parallel edges between
the same two nodes, only the first one joins. An edge that you do not list keeps
away from the shared lines. Repeat the option for `rerouteOnDrag`.

The hierarchical layout has [the same option](../guides/layouts.md#one-line-for-several-edges).
<a href="/storybook/?path=/story/pipe-routing--join-lines" target="_self">Try both in Storybook</a>.

## Lines at 45 degrees

`lines: 'octilinear'` replaces corners by diagonal lines, as in a metro map:

```ts
const router = createObstacleRouter({ lines: 'octilinear' })
```

Each diagonal is as long as the straight parts beside it allow. Lines still leave
and enter their node straight. A diagonal keeps the `clearance` to nodes and adds no
crossing. Where there is no room for one, the right angle stays. `ends`,
`sharedLines`, `portSides` and `fixedBends` work as with right angles. For
`rerouteOnDrag`, repeat the option there. The hierarchical layout has the same
lines with [`edgeRouting: 'octilinear'`](../guides/layouts.md#right-angled-edges).
<a href="/storybook/?path=/story/pipe-routing--join-lines" target="_self">Compare the kinds of lines in Storybook</a>.

## Soft curves

`lines: 'curved'` draws a straight line where nothing is in the way, and a soft
curve around nodes everywhere else:

```ts
const router = createObstacleRouter({ lines: 'curved' })
```

Curves keep the same `clearance` as right-angled lines. They take the shortest way
and do not avoid crossings. Parallel edges bend away from each other. Edges that go
around the same corner are `laneSpacing` apart where there is room. With
`sharedLines`, edges flow together in front of their node. `ends` has no effect,
because edges leave a node in any direction. `portSides` and `fixedBends` work as
before, and fixed bends stay sharp. For `rerouteOnDrag`, repeat the option there.

The routes are polylines with many points, so clicks, arrows and image export work
as usual. In a crowded picture with hundreds of long edges, curves took about four
times as long as right angles.

## Keep bends that a person has set

`fixedBends` returns the bends of an edge from its source to its target. The router
keeps exactly these, whatever is in between, and leads new edges beside them:

```ts
import type { GraphId, Point } from '@graphspotlight/core'

const saved = new Map<GraphId, Point[]>([['calls', [{ x: 150, y: -90 }]]])
const router = createObstacleRouter({ fixedBends: (id) => saved.get(id) })
```

An empty list is a straight line. The callback runs once per edge at the start of
each run. Diagnostics report such an edge as `reused`. When its node moves, the
bends stay and only the end follows, also with `rerouteOnDrag` if you repeat the
option there. Without an entry, the edge looks for its own way again in the next run.
A route that was there before does not move aside for new fixed bends. Slanted lines
between fixed bends do not count when the router avoids crossings.

## Work limits and cancellation

Each search may use 160,000 grid points, which is enough to look through a whole
picture with about 200 nodes. A whole run may visit 100,000 search
entries and make 2,000,000 rectangle and segment checks. For more than 100 edges,
the limit is 1,000 entries for each edge instead, and for more than 400 edges it is
5,000 checks for each edge. A limit that you set yourself counts for the whole run.

Short edges are routed first, so long edges are the first to miss out when a limit
is reached. Each search starts in the area around its two nodes and looks further
only if it has to. Separating the lines uses the same check limit. If it runs out
there, the routes stay valid but some lines remain on top of each other. These are
work bounds, not latency or supported-node-count guarantees. For example, the
defaults are enough for 1,000 nodes with 1,900 edges in groups, and for a crowded
picture of 325 files with 1,356 imports. Such a run takes between a third of a
second and a second. 10,000 nodes with 19,000 edges in groups took about 5 seconds in
our measurement. The page can respond in between.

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
no ports. Layout constraints, arbitrary port offsets, a minimal number of
crossings and globally optimal diagram aesthetics are outside this bounded
stage. Self-loops use distinct anchors around their own rectangle. Overlapping
bodies, or bodies closer together than twice the clearance, can leave no valid
exit.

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
Parallel edges with the same fixed ports share the line at each port. A loop pinned to the same midpoint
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
