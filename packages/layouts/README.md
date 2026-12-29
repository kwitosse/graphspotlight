# @graphspotlight/layouts

Arranges GraphSpotlight graphs: force, hierarchical, tree, radial, circle pack, circular,
grid and constrained DAG layouts, and 24 diagram layouts such as swimlanes, timeline,
mind map, treemap, Sankey and chord. They run in the browser and in Node.js.

**Stability:** stable candidate, one of the six core packages. The API can still
change during the public alpha.

[Website](https://graphspotlight.dev/) · [Docs](https://graphspotlight.dev/docs/) · [Examples](https://graphspotlight.dev/gallery/) · [GitHub](https://github.com/kwitosse/graphspotlight)

## Install

```sh
npm install @graphspotlight/layouts
```

Using React? Start with
[`@graphspotlight/react`](https://www.npmjs.com/package/@graphspotlight/react),
which installs this package. This is a public alpha. APIs can change between releases, so pin the exact version.

## API notes

`createLayoutPipeline` optionally composes positioning, measured repair/packing,
routing and application label layouts on one temporary candidate. It returns one
final `GraphLayout` result to the existing Engine; late failure/cancellation
cannot publish intermediate positions. Explicit constraint declarations are
verified, and unsupported repair/packing region/rank combinations fail before
execution. See [atomic layout composition](../../docs/concepts/layout-pipeline.md).

`createLocalInsertionLayout` is an optional measured insertion layout. It first
places new components around unchanged padded obstacles, then may create space
only through explicit old `movableNodeKeys` with a positive
`maxLocalDisplacement`. Fixed, controlled and offered new coordinates win. Full
current body measurements are required; a fresh affected-pair verification gates
success. Execute through Engine `startLayout` with current geometry and
`fitToView:false`, preserving the camera.

`getReport()` separates verified new/moved-body conflicts from unchanged old-old
overlaps (possibly unknown after the separate diagnostic budget). A
`LocalInsertionFailure` returns no successful result, so conflict/limit cannot
partially apply. Search is deterministic and bounded, not optimal packing or a
global no-overlap guarantee. Defaults cap input at 2,000 nodes/6,000 edges,
new/released keys at 256, candidate attempts at 1,024 and relevant pair work at
100,000, including final verification. Legacy Incremental/NoOverlap defaults are
unchanged. The layout update controller exposes this path through optional `insertion`
settings and forwards optional `measureNodes.padding` through Engine's existing
producer.

Force layouts and continuous sessions accept optional `accessors` for per-node
charge, collision radius, centering and relative mass, plus per-edge distance and strength. Captured degree and
original endpoint records support application-owned community/hub policies.
Callbacks are compiled once before numerical allocation, including on the caller
thread for Worker jobs. Scalar defaults and their existing golden positions stay
unchanged. See [structural force accessors](../../docs/concepts/structural-force-accessors.md).

`createForceSimulation` and `createBrowserWorkerForceSimulation` expose persistent,
manually stepped numerical sessions for `engine.startSimulation`. They preserve
the existing one-shot force path and its defaults. The engine owns scheduling,
preview, pin/drag ownership and final commit; the layouts package owns the solver
and optional persistent Worker. See
[continuous simulation](../../docs/concepts/continuous-simulation.md).

`createRadialLayout` supplies measured BFS rings and `createConcentricLayout`
groups equal finite metric values. Both return positions only, preserve
compatible component pins and expose root/radius/unreachable diagnostics. See
[structural layouts](../../docs/concepts/structural-layouts.md), including
`createConstrainedDagLayout` for explicit business stages, roots/sinks and
within-stage order (positions only, no crossing optimization), and the
runnable example (`examples/vanilla/structural-layouts/`).

`createTreeLayout` adds measured TB/BT/LR/RL trees and forests, with strict
topology validation or an explicit spanning-forest policy. It preserves all
source edges and reports exact non-tree edge keys. Directed roots, undirected
rerooting, loops, parallel links, pin translations and limits are described in
the same structural-layout guide. In a tree more than ten times as wide as high,
childless siblings stand below each other, as in an organization chart, and tree
edges get right-angled routes. `leafPlacement: 'row'` or `'stacked'` always does
the same. `createRadialLayout`
draws trees without edge crossings, and `placement` changes how it fills the rings.
Circular, radial, concentric and dendrogram layouts report the direction away from the
middle as `outward`, which labels with `placement: 'outside'` follow.

`createCirclePackLayout` places circles inside circles, with parents from edges or
from a `parentId` function. `getDiagnostics().circles` has the radius to draw each
node with. `packCircles` returns centers and radii for plain data without a graph.
See [circles inside circles](../../docs/concepts/structural-layouts.md#circles-inside-circles).

24 more factories draw well-known diagrams: `createColumnsLayout`,
`createSwimlaneLayout`, `createLineageLayout`, `createSnakeLayout`,
`createTimelineLayout`, `createScatterLayout`, `createStressLayout`, `createOrthogonalLayout`,
`createForceAtlasLayout`, `createOrganicLayout`, `createClusterLayout`, `createTreemapLayout`,
`createHiveLayout`, `createArcLayout`, `createSpiralLayout`,
`createHoneycombLayout`, `createMindMapLayout`, `createBalloonLayout`,
`createIndentedLayout`, `createOrgChartLayout`, `createFamilyTreeLayout`, `createDendrogramLayout`,
`createFishboneLayout`, `createSankeyLayout` and `createChordLayout`. See
[diagram layouts](../../docs/concepts/diagram-layouts.md). `createFlowVisuals` from
`@graphspotlight/engine` draws the bands of the last two.

`createLaneTableLayout` places nodes in the rows and columns of a `createLaneTable`,
which people can change with `attachLaneEditing` from `@graphspotlight/editing`. See
[lane tables](../../docs/guides/lane-tables.md).

## Public Contract

Layouts consume immutable graph snapshots from `@graphspotlight/core` and return plain
layout result objects. They do not mutate `GraphStore`, mount DOM nodes, or
depend on renderer, interaction, or React packages.

```ts
import { createGraphStore } from '@graphspotlight/core'
import {
  applyMeasuredNoOverlap,
  applyNoOverlap,
  createCircularLayout,
  createForceLayout,
  createGridLayout,
  createHierarchicalLayout,
  createWorkerLayout
} from '@graphspotlight/layouts'

const store = createGraphStore({
  nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
  edges: [{ source: 'a', target: 'b' }]
})
const layout = createCircularLayout({ radius: 160 })
const result = layout.run(store.snapshot())

console.log(result.positions)
console.log(result.bounds)

const forceLayout = createForceLayout({
  iterations: 120,
  linkDistance: 80,
  chargeStrength: -120,
  center: { x: 0, y: 0 }
})
const forceResult = forceLayout.run(store.snapshot())

const gridLayout = createGridLayout({ columns: 2, cellWidth: 140 })
const gridResult = gridLayout.run(store.snapshot())
const readableGridResult = applyNoOverlap(gridResult, { minimumDistance: 56 })

const dependencyLayout = createHierarchicalLayout({
  direction: 'LR',
  rankSpacing: 100,
  nodeSpacing: 60
})
const dependencyResult = dependencyLayout.run(store.snapshot())

const geometry = {
  units: 'world',
  provenance: {
    graphVersion: store.snapshot().version,
    styleRevision: 0,
    metricsRevision: 0
  },
  nodes: store.snapshot().nodes.map((node) => ({
    id: node.id,
    key: node.key,
    size: { width: 48, height: 48 },
    padding: { top: 8, right: 8, bottom: 8, left: 8 }
  })),
  labels: []
} as const
const measuredDependencyResult = dependencyLayout.run(store.snapshot(), {
  geometry
})

const separated = applyMeasuredNoOverlap(store.snapshot(), gridResult, geometry)
if (separated.diagnostics.status !== 'separated') {
  console.warn(separated.diagnostics)
}

const workerLayout = createWorkerLayout({
  name: 'remote-layout',
  transport: {
    async run(request) {
      console.log(request.runId, request.layoutName)
      return forceLayout.run(request.snapshot)
    },
    cancel(runId) {
      console.log('cancel layout run', runId)
    },
    dispose() {
      console.log('release worker resources')
    }
  }
})
```

The default circular layout uses center `{ x: 0, y: 0 }`, radius `100`, start
angle `0`, and counterclockwise ordering. Multi-node graphs are positioned in
snapshot order. Empty graphs return no positions and `bounds: null`; a
single-node graph is placed at the configured center.

`createCircularLayout({ circles: 'parts' })` gives each ring of a network a circle of
its own and puts branches on the outside.

Layout instances expose normalized `options` for inspection. The corresponding
resolved option types are exported as `ResolvedCircularLayoutOptions`,
`ResolvedForceLayoutOptions`, and `ResolvedGridLayoutOptions`.

The force layout runs a bounded `d3-force` simulation behind the same public
`LayoutResult` contract. It uses existing node positions as initial positions
when available, deterministic fallback positions otherwise, and graph edges as
link forces. The V0.1 option surface is intentionally small:

- `iterations`: fixed simulation ticks, default `120`
- `center`: target center, default `{ x: 0, y: 0 }`
- `spacing`: `'compact'` (default) or `'labels'`, which gives a small graph room
  for labels unless you set the three distances below yourself
- `linkDistance`: desired linked-node distance, default `80`
- `chargeStrength`: many-body strength, default `-120`
- `centerStrength`: x/y centering strength, default `0.08`
- `collisionRadius`: optional collision radius, default `0`
- `seed`: deterministic random source seed, default `1`

The force, circular and grid layouts also use node sizes when the run context has
geometry. The engine passes it, for force only when a node has its own size or with
`measureNodes`. Their distances, radius
and cell sizes are then minimums. Without geometry, nodes are points.

Layout results are intended to be applied by engine/store integration in later
work. This package only computes positions.

The grid layout places nodes in deterministic snapshot order. By default it
chooses enough columns to make a compact grid from the node count. The option
surface is intentionally small:

- `columns`: optional fixed column count
- `cellWidth`: horizontal spacing, default `120`
- `cellHeight`: vertical spacing, default `96`
- `center`: target center, default `{ x: 0, y: 0 }`

`applyNoOverlap` is a renderer-agnostic post-layout pass over `LayoutResult`.
It can run after circular, force, grid, or future layouts. It separates node
positions by a minimum distance and returns a new frozen result without mutating
the input result or graph data.

`applyMeasuredNoOverlap(snapshot, candidate, geometry, options)` is the
rectangle-aware follow-up. It requires one candidate position per active node,
preserves candidate order, treats missing optional measurements as zero-area
points, and separates positive-area padded body rectangles. Touching boundaries
are accepted. Candidate and computed bounds must remain finite and consistent;
geometry view provenance must match an optional structural snapshot view. The
returned `result` has complete padded bounds and geometry provenance;
`diagnostics` reports `separated`, `residual-overlap`, or
`work-limit` plus iterations, pair checks, moves, and the exact residual count
when verification completed. The default sweep is bounded by 128 iterations and
the larger of 4,096 or 128 pair checks per node. Dense candidates can still be
quadratic inside that explicit total budget. Candidate route or label updates
are rejected because the pass would make them stale.

Run `pnpm measured-no-overlap:diagnostic -- --nodes 2000` to record elapsed
time and deterministic work counts. The timing is diagnostic only and is not a
CI threshold. Optional `fixedNodeKeys` keep candidate positions fixed; a collision
between two fixed bodies remains a reported residual. Unknown/duplicate keys reject.
Route updates and label placement remain separate follow-ups.

`applyComponentPacking(snapshot, candidate, geometry, options)` translates weakly
connected components as whole units into deterministic shelves. It preserves
internal positions relative to each other, uses padded body bounds and retains
provenance. Set `gap` (default 40), optional `rowWidth` wrapping target and `origin`.
A component containing any `fixedNodeKeys` member stays entirely fixed; other
components pack to its right. The frozen result includes per-component bounds,
translations, membership and diagnostics (`packed`, `fixed-conflict`, `work-limit`).
`maxPairChecks` bounds verification of fixed-component conflicts; exhausted
verification reports an unknown count. It does not repair overlaps within a
component; run measured separation first. Missing measurements are zero-size
points. Complete positions and matching provenance are required; candidates with
route/label updates are rejected. No minimum-area packing guarantee is made.

The measured-layout example includes **Overlap separate groups** and **Pack separate groups**.
Run `pnpm component-packing:diagnostic -- --nodes 2000` for a deterministic fixture.

`createAutoLayout()` chooses between the hierarchical layout and
`createInitialLayout()`. It arranges a graph of up to 100 nodes both ways and takes
the layers when the edges have a clear direction and no names get lost. `report` says
what it chose and why. See
[the guide](../../docs/guides/layouts.md#let-the-graph-choose-between-layers-and-the-usual-picture).

The hierarchical layout places directed dependency graphs and DAGs in layers,
with the method of Dagre. Nodes move closer together where that makes the edges
much shorter. Every open group gets a box of its own. A group ends before
anything begins that its edges lead to, so edges rarely pass through a foreign
group. Groups that lead to each other in a circle, and graphs with rules for
layers, share layers instead. Labels, ports, and incremental layout remain
separate concerns. When the engine runs it, the result includes a polyline route
for each edge whose straight line would pass behind another node. Other edges
get no route. With `edgeRouting: 'orthogonal'`, every edge gets a right-angled
route. Direct callers ask for routes with
`output: { edgeRoutes: 'if-supported' }`. For a report for each edge, use
`createObstacleRouter()` as the `routing` stage of `createLayoutPipeline`. The
adapter also produces deterministic, finite positions for cyclic graphs,
disconnected components, self-loops, and parallel edges, but cyclic edges
cannot all follow the chosen rank direction.

Its optional geometry capability consumes padded world-space node boxes and
returns complete padded bounds. Missing entries in a partial geometry snapshot
remain zero-size points. With no geometry context, it places nodes as points,
returns point bounds and routes edges around nodes of the default size. Asymmetric padding shifts the returned
body center correctly relative to the padded rectangle.

- `direction`: rank flow (`TB`, `BT`, `LR`, or `RL`), default `TB`
- `keepOrder`: arranges changed data in the order of the picture before, default `false`
- `firstLayer`, `lastLayer`: ids of nodes that go into the first or last layer
- `sameLayer`: lists of ids that share a layer
- `nodeOrder`: lists of ids that keep this order wherever they share a layer
- `mainPath`: ids of nodes that go on one straight line
- `maxLeavesPerLayer`: more leaves of one node form a block of several rows
- `maxLayersPerRow`: more layers continue in the next row. Has no effect in a
  graph with open groups
- `rankSpacing`: distance between ranks, default `80`
- `nodeSpacing`: distance between nodes within a rank, default `50`
- `edgeSpacing`: distance between edges that pass a layer, default `20`
- `edgeRouting`: `'direct'` (default), `'orthogonal'`, or `'octilinear'` for lines
  at 45 degrees instead of corners
- `sharedLines`: leads edges with the same `'source'`, the same `'target'`,
  `'both'`, or lists of edges along one line. Turns on right angles
- `packComponents`: arranges unconnected parts in rows, default `true`. Has no
  effect in a graph with open groups
- `center`: world-space center of the returned node positions, default
  `{ x: 0, y: 0 }`

The dependency is `@dagrejs/dagre` 3.1.x. It supports the workspace's ESM build
and ships its own TypeScript declarations.

`createWorkerLayout` adapts async or worker-backed layout execution behind the
same `GraphLayout` contract. The adapter accepts a small transport object with
`run`, optional `cancel`, and optional `dispose` methods. GraphSpotlight does not
expose browser `Worker` handles from the layout or engine APIs; applications or
future optional packages can own bundler-specific Worker construction behind
the transport boundary.

The browser Worker adapters (`createBrowserWorkerForceLayout`,
`createBrowserWorkerForceSimulation`, `createBrowserWorkerLayout`,
`createBrowserWorkerHierarchicalLayout`, `createBrowserWorkerIncrementalLayout`
and their transports) are exported from
`@graphspotlight/layouts/browser`. Bundlers emit a Worker file for every module that
contains `new Worker(new URL(...))`, so keeping them off the root entry means a
CPU-only app ships no Worker files.

`@graphspotlight/layouts/runtime` holds the few exports that the engine and the
framework bindings need at startup. They import them there, so that bundlers can
load the force layout and the obstacle router later. Applications use the root
entry, which exports almost the same names. `@graphspotlight/layouts/internal`
holds helpers for the engine that can change in any release.

`createBrowserWorkerForceLayout` supplies GraphSpotlight's runnable browser module
Worker and force-layout entrypoint. It resolves the Worker from
`new URL('./force-worker.js', import.meta.url)`, which the performance example
verifies through the repository's Vite build. The adapter terminates its active
Worker after success, error, cancellation, or timeout; starting a newer run
terminates obsolete CPU work. Call `layout.dispose()` when the application no
longer owns it. `GraphEngine.destroy()` does not dispose layouts because one
layout instance may be shared across multiple engine lifecycles.

Worker requests preserve the optional `LayoutRunContext`, and browser responses
validate and freeze geometry provenance plus the reserved route/label result
schema. All boundary values must remain structured-clone-safe plain data.

## Obstacle-aware routing

`createObstacleRouter(options)` / `ObstacleRouter` implements a cancellable,
measured, route-only layout stage. Set complete geometry and explicitly request
edge route output when running it through the engine. `getDiagnostics()` reports
per-edge success/reuse/fallback and bounded work. `cancel()` aborts active work;
`dispose()` also releases cached paths. Direct `run` contexts accept an optional
AbortSignal. See [the concept and example](../../docs/concepts/obstacle-routing.md)
for defaults, selective rerouting after drag, parallel lanes, loops and limits.
With `sharedLines`, edges to or from the same node run along one line.
`lines: 'curved'` leads them in soft curves around the nodes, and
`lines: 'octilinear'` replaces corners by lines at 45 degrees.

## Author application-owned layouts

Implement the existing `GraphLayout.run(snapshot, context?)` with plain sync or
async results. No registry, extra store, Engine/React dependency or private
validator import belongs in the author module. LayoutInput accepts public Core
snapshots and optional typed visible-view identity. Copy owner IDs/keys exactly;
positions are partial patches while measured bounds cover the complete final
arrangement, including retained pins.

The [custom layout author guide](../../docs/guides/custom-layouts.md) and compiled
application-owned domain-lane examples explain measured bodies, hard pins,
geometry provenance, output requests and cooperative cancellation. The same
modules are compiled and exercised through the isolated installed-tarball
consumer. These example factories are not new package exports or a generic
Engine pin policy.

`createStableIncrementalLayout` composes the existing incremental solver with
canonical public-ID ordering and an independently verified optional drift/axis
end condition. Fixed/controlled source positions stay exact; bounded profile
work and displacement diagnostics remain opt-in. See the
[stable profile guide](../../docs/concepts/stable-incremental-layout.md) for
per-job versus retained baselines, conservative conflict handling and ownership.
