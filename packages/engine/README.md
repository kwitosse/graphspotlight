# Engine Package

Package name: `@graphora/engine`

Responsibility: framework-agnostic runtime orchestration for Graphora.

The engine creates or accepts a `GraphStore`, exposes core graph selectors and
event subscriptions, coordinates renderer and layout lifecycle hooks, and
owns teardown cleanup. It does not implement rendering, layout algorithms,
interactions, viewport math, or React behavior.

## Minimal Usage

```ts
import { createGraphEngine } from '@graphora/engine'

const engine = createGraphEngine({
  graph: {
    nodes: [{ id: 'a' }, { id: 'b' }],
    edges: [{ source: 'a', target: 'b' }]
  }
})

engine.on('graph:changed', (event) => {
  console.log(event.version)
})

engine.mount(container)
engine.loadGraph({ nodes: [{ id: 'next' }] })
engine.destroy()
```

Renderer integrations use the public `GraphRenderer` contract from
`@graphora/renderer`. `GraphEngineRenderer` remains as a compatibility type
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

The engine keeps style resolution in `@graphora/renderer`; it only supplies the
graph snapshot items, theme input, explicit item attributes, and current
interaction state. `setInteractionState(input)` updates hover, selection,
focus, or drag render state and schedules a redraw when the engine is mounted.

Layout integrations use the public `GraphLayout` contract from
`@graphora/layouts`. `GraphEngineLayout` remains as a compatibility type alias,
not a separate engine-owned layout API. Layout execution is explicit:

```ts
import { createGraphEngine } from '@graphora/engine'
import { createCircularLayout } from '@graphora/layouts'

const engine = createGraphEngine({
  graph: {
    nodes: [{ id: 'a' }, { id: 'b' }],
    edges: [{ source: 'a', target: 'b' }]
  },
  layout: createCircularLayout()
})

await engine.runLayout({ fitToView: true })
```

`runLayout()` calls the configured layout with the current graph snapshot,
applies the returned positions through `GraphStore.updateNodePosition`, and
returns the applied result metadata. `applyLayoutResult(result)` is available
when callers run a layout themselves. It validates that every result node still
exists by public id and internal key before mutating the store, so stale or
unknown layout results fail clearly instead of partially applying.

Async layouts use the same contract. The engine rejects a pending layout result
before applying it when a newer `runLayout()` call has superseded it or when the
graph version changed while it was running. Future worker-backed layouts should
present themselves as normal async layouts and rely on this engine-level guard
in addition to any transport-level cancellation.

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
const positions = createGraphPositionMemory()

positions.capture(engine.snapshot())
engine.loadGraph(positions.prepare(nextVisibleGraph))
```

Incoming finite `node.position` values are authoritative.
Otherwise the helper restores the last position for the normalized node ID.
Never-seen nodes are placed deterministically near visible neighbors, near the
last collapsed group that represented them, or in a stable fallback spiral.
Hidden positions remain in this helper instance until `clear()`; they are not
persisted globally.

## Clustering Helper

`createClusteredGraph(snapshot, options)` derives a clustered visible graph from
an existing source snapshot without mutating the source `GraphStore`.

```ts
import { createGraphStore } from '@graphora/core'
import { createClusteredGraph } from '@graphora/engine'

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
} from '@graphora/engine'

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
