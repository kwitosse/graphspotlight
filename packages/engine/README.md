# @graphspotlight/engine

Connects graph data, layout and renderer without a UI framework. Use it when
you build a graph in plain TypeScript.

**Stability:** stable candidate, one of the six core packages. The API can still
change during the public alpha.

[Website](https://graphspotlight.dev/) · [Docs](https://graphspotlight.dev/docs/) · [Examples](https://graphspotlight.dev/gallery/) · [GitHub](https://github.com/kwitosse/graphspotlight)

Writing code with an AI assistant? Point it to `GUIDE.md` in this package. It
holds the rules, complete starters and copyable recipes for the installed
version: node colors, edge widths, detail panels, filters, cards, collapsible
branches, live data, dark mode and PNG export.

## Install

```sh
npm install @graphspotlight/engine @graphspotlight/renderer \
  @graphspotlight/interactions @graphspotlight/layouts
```

Using React? Start with
[`@graphspotlight/react`](https://www.npmjs.com/package/@graphspotlight/react),
which installs this package. This is a public alpha. APIs can change between releases, so pin the exact version.

## Draw a graph

```ts
import { CanvasGraphRenderer } from '@graphspotlight/renderer'
import { createGraphEngine, startInitialLayout } from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'

const container = document.querySelector<HTMLElement>('#graph')!
const renderer = new CanvasGraphRenderer()
const engine = createGraphEngine({
  renderer,
  graph: {
    nodes: [
      { id: 'gateway', label: 'Gateway' },
      { id: 'orders', label: 'Orders' }
    ],
    edges: [
      { id: 'calls', source: 'gateway', target: 'orders', directed: true }
    ]
  }
})
engine.mount(container)
startInitialLayout(engine)
const detach = attachGraphInput(container, engine, renderer)

// When the view closes:
// detach()
// engine.destroy()
```

Give the container a width and height. `startInitialLayout` arranges nodes that
have no positions. If they do, `frameInitialGraph(engine)` brings them into view
when none would be visible. After `engine.loadGraph(next)`, call
`startInitialLayout(engine)` again. Nodes then stay close to where they were.

## Make a picture on a server

`@graphspotlight/engine/server` draws the same graph in Node.js, without a browser:

```ts
import { renderGraphToSvg } from '@graphspotlight/engine/server'

const { svg } = await renderGraphToSvg({ graph })
```

`renderGraphToImage()` makes PNG, JPEG and WebP files with the optional package
`@napi-rs/canvas`. See
[pictures on a server](https://graphspotlight.dev/docs/guides/server-images.html) for
fonts, images and limits.

## API notes

`startLayout(layout, options)` executes a per-call layout through the same guarded
run/apply path as configured `runLayout()`, without replacing its default layout.
The returned `{ runId, finished, cancel }` owns only that job. Cancel prevents a
pending result from committing and supplies an AbortSignal only to layouts that
declare `abortSignal:true`; it never calls a foreign layout's cancel/dispose.
Uncooperative computation can continue, with its result rejected.

Capture `getPositionRevision()` when queueing optional work and pass
`expectedPositionRevision` to reject an obsolete request before it supersedes
newer work. Manual layouts/applies, external position writes, animation/simulation
and drag intent defeat stale ownership. `measureNodes:{padding:8}` explicitly
builds current node-body geometry after admission; geometry-aware layouts return
that context's provenance. Set `fitToView:false` to preserve the current camera.
Cancellation after atomic position publication cannot roll it back; callback
supersession prevents old remaining geometry/artifact work. No automatic update
policy is installed by these APIs. `createLayoutUpdateController(engine)` is a
separate explicit owner, defaulting to manual mode. Its new-nodes/local policies
coalesce bounded additions through scoped jobs; `place` joins the existing
neighbor-loader placement phase. Pins, offered positions and current camera win.
`disable`/`dispose` cancel owned work; applications disable before visual unmount.
See [layout update policies](../../docs/concepts/layout-updates.md) and the
Vanilla (`examples/vanilla/layout-updates/`) and
thin React (`examples/react/layout-updates/`)
examples. Their simulated paginated API uses actual asynchronous fixture fetches;
it does not imply an external backend or a new default layout policy.

`getDiagnostics()` reads frozen scalar state without renderer work.
`createGraphDiagnostics(engine)` is a default-disabled, bounded lifecycle recorder;
counter observation and optional wall intervals need explicit opt-in. See
[runtime diagnostics](../../docs/concepts/runtime-diagnostics.md) and the
exploration example (`examples/vanilla/exploration/`).
These APIs do not export business records or provide telemetry/performance gates.

`startSimulation(source, options)` is an explicit preview transaction with
pause/resume/manual step/reheat, bounded progress and a single final commit.
Picking, export and shared input dragging follow preview positions while Core
stays canonical. Cancel also restores preview dragging. See
[continuous simulation](../../docs/concepts/continuous-simulation.md) for pins,
headless mode, Worker ownership and honest commit/error results.

Runtime body measurements are engine-owned: `updateNodeMeasurements`,
`getNodeMeasurements` and owner-scoped `clearNodeMeasurements` coordinate measured
rectangle drawing/picking/layout without source graph writes. See
[measured HTML nodes](../../docs/concepts/measured-html-nodes.md) and the
React/vanilla example (`examples/react/html-nodes/`).

`additionalLabels` provides independently identified presentation labels on
existing node/edge owners. `setAdditionalLabels` validates atomic replacements;
`getAdditionalLabels` and `getAdditionalLabelReport` expose frozen configuration
and current ownership availability. Core source labels and Graph JSON v1 remain
unchanged. See [styling](../../docs/concepts/styling.md) for offsets, measured
placement, opt-in owner picking and accessible companion navigation.

The engine creates or accepts a `GraphStore`, exposes core graph selectors and
event subscriptions, coordinates renderer and layout lifecycle hooks, and
owns teardown cleanup. It does not implement rendering, layout algorithms,
interactions, viewport math, or React behavior.

## First Canvas graph

Pass a container with a nonzero width and height, for example a
`<div style="width: 100%; height: 320px"></div>`. The engine supports headless
work, so supply a renderer when you want to draw. This example lays out the
initial nodes, enables pointer input and returns the cleanup function.

```ts
import { createGraphEngine } from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'
import { createCircularLayout } from '@graphspotlight/layouts'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'

export async function mountGraph(container: HTMLElement): Promise<() => void> {
  const renderer = new CanvasGraphRenderer()
  const engine = createGraphEngine({
    graph: {
      nodes: [
        { id: 'a', label: 'Alpha' },
        { id: 'b', label: 'Beta' }
      ],
      edges: [{ id: 'a-b', source: 'a', target: 'b', directed: true }]
    },
    renderer,
    layout: createCircularLayout()
  })

  engine.mount(container)
  await engine.runLayout({ fitToView: { padding: 24, extent: 'rendered' } })
  const detachInput = attachGraphInput(container, engine, renderer)

  return () => {
    detachInput()
    engine.destroy()
  }
}
```

Use the matching Vanilla starter source archive for a complete example with an
HTML detail panel and incremental updates.

Renderer integrations use the public `GraphRenderer` contract from
`@graphspotlight/renderer`. `GraphEngineRenderer` remains as a compatibility type
alias, not a separate renderer API. The engine adapts core graph snapshots into
renderer-ready `RenderSnapshot` values before calling `renderer.render`.

Theme and interaction style inputs are also passed through `createGraphEngine`
and resolved while the engine creates render snapshots:

```ts
const engine = createGraphEngine({
  graph,
  renderer,
  theme: {
    backgroundColor: '#f8fafc',
    node: { fill: '#94a3b8', radius: 18 },
    edge: { stroke: '#475569' },
    label: { visible: true }
  },
  interactionStyles: {
    hover: { node: { fill: '#38bdf8' } },
    selection: { node: { stroke: '#7c3aed', strokeWidth: 3 } }
  }
})
```

The engine keeps style resolution in `@graphspotlight/renderer`; it only supplies the
graph snapshot items, theme input, explicit item attributes, and current
interaction state. `setInteractionState(input)` updates hover, selection,
focus, or drag render state and schedules a redraw when the engine is mounted.

Layout integrations use the public `GraphLayout` contract from
`@graphspotlight/layouts`. `GraphEngineLayout` remains as a compatibility type alias,
not a separate engine-owned layout API. Layout execution is explicit:

```ts
import { createGraphEngine } from '@graphspotlight/engine'
import { createCircularLayout } from '@graphspotlight/layouts'

const engine = createGraphEngine({
  graph: {
    nodes: [{ id: 'a' }, { id: 'b' }],
    edges: [{ source: 'a', target: 'b' }]
  },
  layout: createCircularLayout()
})

await engine.runLayout({ fitToView: true })
```

Size-aware layouts use explicit renderer-neutral geometry. The default producer
derives each built-in Canvas node's fill-body box from the engine theme and node
attributes; interaction emphasis is excluded and label measurement remains a
separate follow-up. It does not infer persistent stroke or decoration extents,
so callers that need that clearance must include it in `padding`. Install the
frozen snapshot before running the layout:

```ts
const geometry = engine.createLayoutGeometry({
  padding: 8,
  styleRevision: 0,
  metricsRevision: 0
})

engine.setLayoutGeometry(geometry)
await engine.runLayout({ fitToView: true })
```

`getLayoutGeometry()` returns the active isolated snapshot. Graph changes clear
it, while a successful layout position commit conditionally rebases it to the
applied graph version. Reentrant observers that mutate the graph or install new
measurements prevent the old snapshot from being restored.

`runLayout()` calls the configured layout with the current graph snapshot,
applies the returned positions through one atomic position update, and returns
the applied result metadata. `applyLayoutResult(result)` is available
when callers run a layout themselves. It validates that every result node still
exists by public id and internal key before mutating the store, so stale or
unknown layout results fail clearly instead of partially applying.

The returned `appliedVersion` identifies the graph version assigned to that
atomic position publication. `layout:completed` follows the core position and
graph events for that version.

Async layouts use the same contract. The engine rejects a pending layout result
before applying it when a newer `runLayout()` call has superseded it or when the
graph version changed while it was running. Future worker-backed layouts should
present themselves as normal async layouts and rely on this engine-level guard
in addition to any transport-level cancellation.

Layout results can explicitly replace or clear edge routes and measured label
placements. Install matching geometry first. Manual `applyLayoutResult` validates
all fields atomically; `runLayout({ output })` additionally enforces requested
outputs and declared capabilities. Defaults are `ignore`; required unsupported
outputs fail before calculation. Inspect frozen stage state with
`getLayoutArtifacts()`: null means absent, an empty array means current empty output.

Position patches invalidate previous routes/labels; route updates invalidate old
labels; label-only stages preserve routes. Same-result replacements are rebased
after the exact successful position commit. Reentrant source/view/geometry changes
cannot revive stale artifacts. New geometry, drag, filtering and data mutations
clear stage state; camera/selection changes preserve it. Canvas uses accepted
world-space polylines and label centers for drawing, picking and bitmap export.
This is the application boundary; obstacle-routing and label-placement algorithms
remain separate features. See `docs/concepts/layout-artifacts.md`.

## Lifecycle Subscriptions

Engine work has its own typed event stream, separate from core graph mutation
events. Subscribe to one event type or to the complete lifecycle union:

```ts
const stopWatchingLayouts = engine.onLifecycle(
  'layout:completed',
  ({ runId, appliedVersion, appliedNodeCount }) => {
    console.log({ runId, appliedVersion, appliedNodeCount })
  }
)

const stopWatchingEverything = engine.onAnyLifecycle((event) => {
  console.log(event.type)
})
```

Render work emits `render:scheduled`, `render:before`, `render:after`, and
`render:error`. Scheduled frames carry their first reason; execution events
carry every coalesced reason and the graph snapshot version used for the draw.
Layout runs emit `layout:started` and exactly one of `layout:completed`,
`layout:stale`, `layout:cancelled`, or `layout:error`. `engine:destroyed` is the
last lifecycle event and clears the subscriptions.

Starting a newer layout cancels the engine-facing promise for older work, graph
changes mark pending work stale, and destroy cancels it. A layout adapter owns
its underlying computation: an opaque promise can continue after cancellation,
but its late result or rejection is consumed and cannot update the engine. The
built-in browser Worker layout can also terminate its private worker transport.

## Composable Visible Views

The engine can own an ordered list of synchronous node and edge filters. The
canonical source remains available from `snapshot()`, while `viewSnapshot()` is
the current graph passed to rendering, layout, and guarded `engine.pick()`:

```ts
const engine = createGraphEngine({
  graph,
  renderer,
  viewFilters: [
    {
      id: 'active',
      kind: 'node-filter',
      predicate: (node) => node.data?.active === true
    }
  ]
})

engine.setViewFilterEnabled('active', false)
engine.setViewFilters(nextFilters)
```

Filtered snapshots expose `sourceVersion`, stable `{ id, version }` view
identity, coherent clone-safe `viewAdjacency`, and frozen source provenance. Source
mutations reevaluate installed filters automatically. If that refresh fails,
`getViewState()` retains the last committed snapshot for diagnostics while
current layout and picking stay blocked until `refreshView()` or a successful
configuration replacement recovers the view.

Filter predicates must be pure, synchronous, and return booleans. Grouping,
collapse/expand, synthetic topology, and many-source provenance are outside the
filter runtime and remain follow-up work.

Observer exceptions do not interrupt engine bookkeeping. Provide
`lifecycleObserverErrorHandler` to report them through application telemetry;
otherwise the engine uses the platform error reporter or an asynchronous throw.
The optional handler's own errors use the same default reporting path.

Viewport state can be read or updated without reaching into the renderer:

```ts
const viewport = engine.getViewport()

engine.setViewport({
  center: { x: viewport.center.x, y: viewport.center.y },
  zoom: 2
})
```

## Render And Resize Lifecycle

Mounted engines schedule renderer updates through render invalidation. Graph
changes, viewport updates, layout application, and resize changes request a
render and coalesce while a frame is already pending. `render()` remains
available as an immediate escape hatch for tests or controlled integrations.

```ts
engine.invalidateRender()
engine.resize({ width: 640, height: 360 })
engine.render()
```

`resize(size)` updates the engine viewport dimensions, calls
`renderer.resize(size)`, and invalidates the mounted renderer. During `mount`,
the engine reads the container dimensions when possible, resizes the renderer
before the first scheduled render, and attaches a `ResizeObserver` when the
environment provides one. `unmount()` and `destroy()` cancel pending renders and
disconnect resize observation so renderer work does not run after teardown.

Tests and non-browser adapters can inject a narrow `renderScheduler` or
`resizeObserverFactory` through `createGraphEngine` options. These hooks are
for lifecycle integration only; application features should still use the
public engine, renderer, layout, and interaction APIs.

Dedicated renderer, layout, interaction, viewport, and React work should extend
their own packages rather than expanding this package into an application SDK.

## Stable Visible Graph Updates

`createGraphPositionMemory()` preserves finite coordinates across filtering and
expand/collapse visibility changes without mutating source graph input. Capture
the current runtime snapshot before loading a newly derived graph, then prepare
that graph before passing it to the engine:

```ts
import { createGraphPositionMemory } from '@graphspotlight/engine'

const positions = createGraphPositionMemory()

positions.capture(engine.snapshot())
engine.loadGraph(positions.prepare(nextVisibleGraph))
```

Incoming finite `node.position` values are authoritative.
Otherwise the helper restores the last position for the normalized node ID.
Never-seen nodes are placed deterministically near visible neighbors, near the
last collapsed group that represented them, or in a stable fallback spiral. They
take the nearest free spot, keep room for labels and do not cover another node.

Among nearby places, one whose edges cross no other node wins.

`prepare(graph, { makeRoom: true })` may also move nearby nodes aside when there is
no such place, and `loadGraph` animates that. `fixedNodeIds` lists nodes that stay,
for example `engine.getPinnedNodeIds()`.

If most directed edges point the same way, new nodes continue in that direction:
a new source lands before its target, a new target after its source. The usual
length of these edges then replaces `newNodeDistance`.

Sizes come from the `graphora:nodeSize` attribute. For nodes measured in the page or
fitted to their label, pass the sizes along: `positions.capture(engine.snapshot(),
engine.getNodeSizes())`.

Hidden positions remain in this helper instance until `clear()`; they are not
persisted globally.

## Pinned nodes

A pinned node keeps its place in every layout and simulation:

```ts
engine.pinNodes(['gateway'])
engine.setPinOnDrag(true)
await engine.runLayout()

engine.onLifecycle('pins:changed', ({ pinnedNodeIds }) =>
  console.log(pinnedNodeIds)
)
engine.unpinNodes()
```

`unpinNodes()` without IDs releases all. Pass `pinnedNodeIds` and `pinOnDrag` as
options to start with them. Saved views keep the pins.

## Edges after a drag

`rerouteOnDrag: true`, or `engine.setRerouteOnDrag(true)`, routes edges again when
someone has moved a node. See
[route edges again after a drag](../../docs/guides/common-tasks.md#route-edges-again-after-a-drag).

## Clustering Helper

`createClusteredGraph(snapshot, options)` derives a clustered visible graph from
an existing source snapshot without mutating the source `GraphStore`.

```ts
import { createGraphStore } from '@graphspotlight/core'
import { createClusteredGraph } from '@graphspotlight/engine'

const store = createGraphStore({
  nodes: [
    { id: 'api', data: { domain: 'ingest' } },
    { id: 'queue', data: { domain: 'ingest' } }
  ],
  edges: [{ id: 'api-queue', source: 'api', target: 'queue' }]
})

const clusteredGraph = createClusteredGraph(store.snapshot(), {
  getClusterId: (node) => node.data?.domain
})
```

The returned value is normal `RawGraph` input: synthetic cluster nodes replace
eligible source nodes, edges between the same visible endpoints are grouped, and
internal cluster edges are hidden. Synthetic nodes and grouped edges carry
`GRAPHORA_CLUSTER_ATTRIBUTE` metadata with the source node or edge IDs they
represent. Expand/collapse state, community-detection algorithms, nested
folding, and a full transform pipeline remain separate future work.

## Expand And Collapse Helper

`createCollapseState()` and `createCollapsedGraph(snapshot, options)` provide
the first framework-agnostic group visibility helper.

```ts
import {
  createCollapsedGraph,
  createCollapseState,
  toggleCollapsedGroup
} from '@graphspotlight/engine'

let collapseState = createCollapseState({
  collapsedGroupIds: ['backend']
})

const visibleGraph = createCollapsedGraph(store.snapshot(), {
  state: collapseState,
  getGroupId: (node) => node.data?.area
})

collapseState = toggleCollapsedGroup(collapseState, 'backend')
```

Collapsed groups become synthetic visible nodes, internal source edges are
hidden, and crossing edges are grouped when they resolve to the same visible
endpoints. Synthetic collapsed nodes and grouped edges carry
`GRAPHORA_COLLAPSE_ATTRIBUTE` metadata with represented source IDs. The helper
does not mutate the source store and does not implement nested folding,
drilldown graph views, parent-relative editor geometry, or selection expansion
policies.

For groups inside groups, use `setViewGroups` with `createGroupBackgroundLayer`
and `createGroupControlLayer`, which adds a button to each group. For trees,
`createTreeCollapseFilter` hides everything below the given nodes, and
`createTreeControlLayer` adds the buttons. `getTreeBranches` lists the nodes with
children for your own controls. `createGraphStructure` combines all of this and
keeps track of what is closed, and `attachGraphControls` adds zoom buttons. See
[nested groups](../../docs/concepts/nested-groups.md#buttons-that-open-and-close).

## Timeline

`attachGraphTimeline(element, engine, { nodeTime, edgeTime })` turns an element
into a slider with a play button. The graph shows what existed at the chosen
moment, and nothing else moves. With `selectSpan`, two handles choose a time range.
See [the timeline guide](../../docs/guides/timeline.md).

## Search, filter, details and menu

`attachGraphSearch`, `attachGraphFilter` and `attachGraphDetails` turn an element
into a search field, a filter and a panel for the selected item.
`attachGraphContextMenu` opens your entries on a right click or a long press.
`attachGraphStylePicker` adds menus for what colors and sizes show.
`attachGraphGroupPicker` groups nodes by a field of the data, and `getGroupMenuItems` groups a selection.
`engine.hideItems`, `showOnlyItems`, `showAllItems` and `undoHide` hide items by ID, and
`attachGraphHiddenNote` tells people about it. `engine.setViewProjection(bridgeHiddenNodes())`
connects what was linked through hidden nodes. See
[shared values](../../docs/guides/shared-values.md).

`attachGraphPathFinder` finds the paths between two nodes, `attachGraphHistory` goes back
and forward through what a person did, and `attachGraphDescription` describes the graph in
a few sentences. `attachGraphTable` lists nodes and edges in a table that people can sort,
select from and save as CSV. `attachGraphChanges` shows what is new, gone and changed
since an earlier version. `attachGraphAnalysis` offers questions about the graph and
shows the answer in it. `attachGraphPatternFinder` finds all places with the same structure
as some nodes. `attachGraphNotes` lists the notes on a graph, which people write,
filter and mark as done. `attachGraphLayoutPicker` lets them choose another layout and go
back. `attachGraphSavedViews` lets them save how the graph looks under
a name and open it again.

`attachGraphExpand(engine, { load })` loads the neighbors of a node when someone opens it,
and closes them again. `attachGraphNeighborhood(engine, { nodeId, steps, direction })` shows only what is
within some steps of a node. `attachGraphPopover` keeps an element at a node or
edge, `attachGraphEdgeLine` lets you draw edges as SVG, `attachGraphEdgeContent` puts
elements on them, and `attachGraphLoading` shows a sign while the first layout runs. For an
element of your own, `engine.getItemPlace({ type: 'node', id })` returns where a
node and its name are on screen. See
[search, filter and inspect](../../docs/guides/explore.md#without-a-framework).

## Resource-owning extensions

`installGraphExtension` installs explicit behavior/plugin objects with scoped
activation, disable and disposal. See [scoped extensions](../../docs/concepts/extensions.md)
for ownership, cleanup, failure handling and the runnable counter example.

## Data-driven style rules

`styleRules` in engine options and `setStyleRules` accept ordered typed node/edge
rules with stable IDs, optional pure predicates and constant or synchronous
`appearance` callbacks. `getStyleRules` returns frozen configuration;
`refreshStyles` handles captured application state. Rules do not mutate core
attributes; item attributes and interaction overlays retain priority.

Evaluation is cached per visible snapshot/configuration and reused for camera,
picking and interaction changes. Replacement preflights atomically; later data
errors surface as `GraphStyleEvaluationError` through the render lifecycle and
prevent stale picking/measurements. Layout base sizes use the same rules;
paint-only updates retain geometry, while geometry-sensitive updates invalidate
measurements/artifacts. See the [styling guide](../../docs/guides/styling.md).

## Virtual service relationships

`viewProjection` and `setViewProjection()` add explicitly synthetic indirect
relationships through authorized hidden intermediates. `terminalNodeIds`,
`viaNodeIds` and `edgeIds` are explicit allowlists; immutable projection
provenance contains the complete original witness and a bounded work report.
The source graph is unchanged. This first slice supports directed one-witness
queries and does not compose with grouping. See
[the exploration guide](../../docs/concepts/reusable-exploration.md) and
runnable example (`examples/vanilla/exploration/`).

## Semantic edge summaries

`viewEdgeAggregation` and `setViewEdgeAggregation()` summarize parallel original
edges by endpoints, direction and an app-owned scalar tuple. Optional pure
`weight` callbacks supply finite signed contributions; immutable aggregate
provenance records Count, compensated Sum and every original edge key/weight.
Ungrouped singletons stay original. Disabling aggregation restores individual
edges in an ungrouped view. With collapsed groups, disabling aggregation removes
the metrics while keeping grouped edges. Disable grouping as well to expose the
original edges allowed by the filters. Weight-only edits retain direct summary
selection; membership changes retire it.

Pass an aggregation as the fourth argument to
`setViewConfiguration(filters, grouping, undefined, aggregation)` to summarize
collapsed group boundary edges. The existing grouped endpoints, direction and
optional relationship classification determine the buckets. The weight callback
receives the original edges. The business key callback is used for ungrouped
semantic aggregation.

Set `label` to a formatter or `false` to control the aggregate's primary
label. An unconfigured grouped label keeps the existing grouping behavior.
An edge style rule can hide the primary label while additional edge labels
use their own visibility.
Formatter failures report `GraphViewAggregationError.field === 'label'` and
preserve the active view and configuration. Add `case 'label'` to exhaustive
TypeScript handlers.

Aggregation excludes simultaneous projection and activity flow on summaries.
Saved-view persistence requires an app-owned aggregation codec. See the
[exploration guide](../../docs/concepts/reusable-exploration.md) for
configuration, budgets and inspection.
