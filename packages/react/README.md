# @graphspotlight/react

Interactive node-link graphs for React, drawn on Canvas. Pass nodes and edges
to `<Graph>` and get layout, pan, zoom, drag and selection. Your app keeps the
data, the detail panel and the business logic.

**Stability:** stable candidate, one of the six core packages. The API can still
change during the public alpha.

[Website](https://graphspotlight.dev/) · [Docs](https://graphspotlight.dev/docs/) · [Examples](https://graphspotlight.dev/gallery/) · [GitHub](https://github.com/kwitosse/graphspotlight)

Writing code with an AI assistant? Point it to `GUIDE.md` in this package. It
holds the rules, complete starters and copyable recipes for the installed
version: node colors, edge widths, detail panels, filters, cards, collapsible
branches, live data, dark mode and PNG export.

## Install

```sh
npm install @graphspotlight/react
```

Works with React 18.3 and 19. This is a public alpha. APIs can change between releases, so pin the exact version.

## Draw a graph

```tsx
import { useState } from 'react'
import { Graph } from '@graphspotlight/react'

const graph = {
  nodes: [
    { id: 'gateway', label: 'Gateway' },
    { id: 'orders', label: 'Orders' },
    { id: 'database', label: 'Database' }
  ],
  edges: [
    {
      id: 'gateway-orders',
      source: 'gateway',
      target: 'orders',
      directed: true
    },
    {
      id: 'orders-database',
      source: 'orders',
      target: 'database',
      directed: true
    }
  ]
}

export function ServiceMap() {
  const [selected, setSelected] = useState('')
  return (
    <>
      <Graph
        graph={graph}
        style={{ width: '100%', height: 400 }}
        ariaLabel="Service dependencies"
        onSelectionChange={(selection) =>
          setSelected(selection.selectedNodeIds.join(', '))
        }
      />
      <p>Selected: {selected || 'nothing yet'}</p>
    </>
  )
}
```

Nodes without positions are arranged automatically. Three things to know:

- The graph fills its parent. Give the parent or the graph itself a height, or
  it stays blank.
- Keep `graph` outside the component or memoize it. A new object reloads the
  data and arranges the nodes again.
- Use stable node and edge IDs, so that a selection can lead back to your
  records.

## Keyboard and screen reader access

`<Graph>` contains a visually hidden list of its nodes and edges. It is one tab
stop: arrow keys move the focus on the Canvas, Space and Enter select, and Shift
with an arrow key moves a node. Translate its texts with `itemList`, or pass
`itemList={false}` if your app has its own keyboard access, and `tabIndex={0}` if
its keys work while the graph has the focus. See
[the built-in item list](../../docs/concepts/accessibility-and-input.md#built-in-item-list).

## Add a visible, searchable list

For large graphs, `GraphCompanion` adds a list with search beside the graph. Both
share one selection:

```tsx
import { useState } from 'react'
import { Graph, GraphCompanion, type GraphRef } from '@graphspotlight/react'

export function ServiceMapWithList() {
  const [view, setView] = useState<GraphRef | null>(null)
  return (
    <>
      <Graph graph={graph} onReady={setView} style={{ height: 400 }} />
      <GraphCompanion view={view} label="Services" />
    </>
  )
}
```

If your nodes have `data`, name its type: `GraphRef<Service>`. The list is visible and has no styles of its own, so you decide where it goes.

Each checkbox adds an item to the selection. Pass `selectionMode="single"` when
your app shows the details of one item. The list then shows radio buttons, and a
choice replaces the selection like a click on the graph. Pass `edges={false}` to
list only nodes. Search also covers the texts and numbers in `data`, or the text
that `searchText` returns.

## Zoom buttons, minimap, groups and trees

```tsx
import { Graph, GraphControls, GraphMinimap } from '@graphspotlight/react'

const groups = [{ id: 'shop', label: 'Shop', nodeIds: ['orders', 'payments'] }]

export function GroupedServices() {
  return (
    <Graph graph={graph} groups={groups} style={{ height: 400 }}>
      <GraphControls />
      <GraphMinimap />
    </Graph>
  )
}
```

A button on each box closes the group into one node. Set `collapsible` to open
and close the branches of a tree in the same way. `GraphPanel` places your own
content in a corner, and `useGraphView` gives your components the view. Minimap,
boxes and buttons need the default Canvas renderer. See
[the React guide](../../docs/concepts/react.md#zoom-buttons-minimap-and-your-own-content).

## Draw nodes with your own components

```tsx
<Graph
  graph={graph}
  renderNode={({ label, selected }) => (
    <div className={selected ? 'card selected' : 'card'}>{label}</div>
  )}
  style={{ height: 600 }}
/>
```

The graph measures the content and keeps the cards apart. Cards can be dragged, and
their buttons and links keep working. Wrap a row in `GraphRow`, and an edge can
connect to it, for example from column to column in a database schema.

## Search, filter and inspect

```tsx
import {
  Graph,
  GraphDetails,
  GraphFilter,
  GraphSearch
} from '@graphspotlight/react'

const facets = [
  {
    label: 'Team',
    nodeValue: (node: { data?: { team: string } }) => node.data?.team
  }
]

export function TeamGraph() {
  return (
    <Graph graph={graph} style={{ height: 480 }}>
      <GraphSearch />
      <GraphFilter facets={facets} />
      <GraphDetails />
    </Graph>
  )
}
```

People jump to a node by name, switch teams off and read the data of the selected
node. `GraphContextMenu` adds a right-click menu. `GraphExpand` loads the neighbors of a node when someone opens it. `GraphNeighborhood` shows only what is within a few steps of a node. `GraphHiddenNote` with `getHideMenuItems` lets people hide nodes or keep only some, and `GraphStylePicker` lets them choose what colors and sizes show. `GraphGroupPicker` groups nodes by a field of the data, and `getGroupMenuItems` groups a selection. `GraphPathFinder` shows how two nodes are connected, `GraphHistory` goes back and forward through what people did, and `GraphDescription` shows the graph in words. `GraphTable` shows nodes and edges in a table next to the graph. `GraphChanges` shows what changed between two versions. `GraphAnalysis` offers questions such as which nodes connect the others, and shows the answer in the graph. `GraphNotes` lets people write notes and mark them as done. `GraphPopover` shows your own content at a node or edge, and `GraphLoading` a sign while the first layout runs. See
node. `GraphContextMenu` adds a right-click menu. `GraphNeighborhood` shows only what is within a few steps of a node. `GraphHiddenNote` with `getHideMenuItems` lets people hide nodes or keep only some, and `GraphStylePicker` lets them choose what colors and sizes show. `GraphPathFinder` shows how two nodes are connected, `GraphHistory` goes back and forward through what people did, and `GraphDescription` shows the graph in words. `GraphTable` shows nodes and edges in a table next to the graph. `GraphPopover` shows your own content at a node or edge, `GraphEdgeLine` and `GraphEdgeContent` let your components draw edges and stand on them, and `GraphLoading` a sign while the first layout runs. See
[search, filter and inspect](../../docs/guides/explore.md).

## Show changes over time

```tsx
import { Graph, GraphTimeline } from '@graphspotlight/react'

export function TeamHistory() {
  return (
    <Graph graph={graph} style={{ height: 400 }}>
      <GraphTimeline<{ joined: number }>
        nodeTime={(node) => node.data?.joined}
      />
    </Graph>
  )
}
```

This adds a slider with a play button. Nodes appear and disappear without moving
the others. Add `selectSpan` for two handles that choose a time range. See
[the timeline guide](../../docs/guides/timeline.md).

## Style nodes and edges by data

Pass rules that read your record. Keep the object outside the component:

```tsx
import { Graph, type GraphStyleRules } from '@graphspotlight/react'

const colors = { ok: '#16a34a', slow: '#d97706', down: '#dc2626' }

const styleRules: GraphStyleRules<Service, Call> = {
  nodes: [
    {
      id: 'status',
      appearance: (node) => ({
        node: { fill: colors[node.data?.status ?? 'ok'] }
      })
    }
  ],
  edges: [
    {
      id: 'traffic',
      appearance: (edge) => ({
        edge: { strokeWidth: 1 + (edge.data?.requests ?? 0) / 150 }
      })
    }
  ]
}

<Graph graph={graph} styleRules={styleRules} style={{ height: 400 }} />
```

`GUIDE.md` in this package also shows how to highlight neighbors, center a node,
draw cards, collapse a branch, switch to dark mode and download a PNG. The same
recipes are on the website under
[Common tasks](https://graphspotlight.dev/docs/guides/common-tasks.html).

## Choose a layout

Install `@graphspotlight/layouts` and pass a layout:

```tsx
import { createHierarchicalLayout } from '@graphspotlight/layouts'

const layout = createHierarchicalLayout()

export function LayeredServiceMap() {
  return (
    <Graph
      graph={graph}
      layout={layout}
      fitToViewOnLayout={{ padding: 24, extent: 'rendered' }}
      style={{ width: '100%', height: 400 }}
    />
  )
}
```

To keep a graph with few nodes from filling the view, add `maxZoom: 1.25` to
`fitToViewOnLayout`.

The built-in layouts reserve room for the size of each node. For more space
between them, add `layoutOptions={{ measureNodes: { padding: 12 } }}`.

Without a `layout`, the component arranges the graph once with a force layout
if no node has a position. Pass `layout={null}` to place the nodes yourself.
If your nodes have their own positions, the component brings them into view when
it is first shown. After a `layout` that you pass, it does so when a node would be
cut off. Later data updates with `graphUpdatePolicy="preserve"` do not move the
camera. Set `fitToViewOnLayout` to choose the padding, or to `false` to leave the
camera alone. A `viewport` or
`defaultViewport` wins.
Add `followNewNodes` to keep new nodes of live data in view until a person moves
the camera. `fitToView({ nodeIds })` on the `ref` shows only some nodes.
The [React guide](../../docs/getting-started/react.md) covers styling, events
and data updates, and the [React examples](../../examples/react/README.md)
show complete apps.

## Keep positions when data changes

To add, remove or filter nodes without moving the others, set the update policy:

```tsx
<Graph
  graph={visibleGraph}
  layout={layout}
  graphUpdatePolicy="preserve"
  style={{ height: 400 }}
/>
```

The first data is still arranged and fitted. With `preserve`, later graph prop changes retain positions by normalized node ID and
leave the viewport unchanged. Incoming finite `node.position` values remain
authoritative. New nodes appear next to their neighbors, without
covering other nodes or labels. `makeRoom` lets nearby nodes move aside for them.
If most edges point the same way, new nodes
continue in that direction. The cache lives only for the mounted component instance and survives
renderer recreation; call `ref.current?.clearPositionMemory()` to clear it.
Changing the `layout` prop or calling `runLayout()` remains an explicit relayout,
and controlled `viewport` props remain authoritative. Omitting the policy keeps
the existing `relayout` behavior for graph prop changes. Without a `layout`, it
arranges the nodes again but keeps them close to where they were.

`pinOnDrag` keeps a node where a person drops it, also in a new layout.
`pinnedNodeIds` and `onPinnedNodesChange` hold the pins in your state. See
[pin nodes](../../docs/guides/common-tasks.md#pin-nodes-so-that-they-stay-in-place).

## HTML nodes and result lists

`createReactHtmlNodeLayer` adapts injected `createRoot`/`renderCard` callbacks to
the shared measured HTML-card lifecycle. Geometry, virtualization, input isolation
and measurement ownership stay framework-independent. See
[measured HTML nodes](../../docs/concepts/measured-html-nodes.md) and the
runnable React/vanilla example (`examples/react/html-nodes/`).

`GraphResultList` shows ordered results as a keyboard-accessible list. Your app
computes the results and handles activation. See
[graph investigations](../../docs/concepts/graph-investigations.md).

## Source selectors and scoped extensions

`useGraphSelector(engine, selector, { isEqual? })` reads a pure selection from
the source snapshot (or null before connection). It uses React's external-store
subscription path and caches by engine, source version and selector identity.
The default comparison is `Object.is`; pass an equality function for equivalent
object selections. Unrelated source updates do not rerender the component when
its selected value stays equal. This first hook selects source state only.

```tsx
import { useGraphSelector, useGraphExtension } from '@graphspotlight/react'

const count = useGraphSelector(
  engine,
  (snapshot) => snapshot?.nodes.length ?? 0
)

const factory = useCallback(
  () => ({
    id: 'source-observer',
    category: 'behavior' as const,
    activate({ engine, onCleanup }) {
      onCleanup(
        engine.on('graph:changed', (event) => console.log(event.version))
      )
    }
  }),
  []
)
useGraphExtension(engine, factory, { enabled: true })
```

Obtain the existing engine through `onReady`/`GraphRef.getEngine()`; neither hook
creates another engine or store. Stabilize a pure selector when useful and
stabilize the factory with `useCallback` to retain its installation. Each effect
setup must create a fresh extension instance. Enabled changes delegate to the
existing handle; replacement, engine destruction and unmount release it through
the engine's resource scope. Server rendering invokes pure selectors but never
subscribes or invokes extension factories. Supply matching initial state for
hydration. The callback example (`examples/react/callbacks/`)
demonstrates both hooks under StrictMode.

## Hover and mouse wheel

```tsx
<Graph
  graph={graph}
  tooltip
  highlightNeighbors
  interactive={{ wheelAction: 'page' }}
  style={{ height: 400 }}
/>
```

`tooltip` shows the label of the hovered node or edge, or your own content from a
function. A node whose whole name is visible gets no tooltip with the same name. `highlightNeighbors` highlights connected nodes. `wheelAction` lets the
mouse wheel zoom, move the graph (`'pan'`) or scroll the page (`'page'`).

A new `theme` or `layout` keeps zoom, selection and the mounted graph. Built-in
layouts run again only when their options change. Memoize layouts that take
functions.

## Supported versions and render cost

Checked with installed packages on 2026-11-27:
React and React DOM 18.3.1, 19.0.0 and 19.3.1; Node.js 20, 22 and 24 for
server rendering and headless engine use; TypeScript 5.0 through 7.0 with
`moduleResolution` `Bundler` or `NodeNext`. TypeScript 4.9 works only with
`NodeNext`. The peer range is `^18.3.1 || ^19.0.0`; React 20 is not claimed
until a consumer check covers it.

Camera and hover changes do not rerender React: pan, zoom and pointer moves stay
inside the engine. `onHoverChange` fires once per hover target change, not per
pointer move. `onViewportChange` fires once per camera input event (wheel tick,
drag move). Mirroring either in parent state rerenders that parent and `<Graph>`
itself on each call (a cheap prop refresh; the engine is not rebuilt). Keep such
readouts in a small child component, or wrap app-owned panels in `React.memo`,
so details that do not depend on the camera stay untouched.

## Boundary Guardrails

Pointer gestures delegate to the same `@graphspotlight/interactions` controller as
vanilla DOM: single-touch node drag/pan, anchored two-touch pinch, cancellation
and optional long press. Use `interactive={{ touchOwnership: 'page' }}` to leave
browser scrolling/pinch untouched, where a tap still clicks and selects; graph
ownership is the default. `onLongPress`
exposes an application menu/detail intent and renders no UI. Controlled selection
proposes changes through `onSelectionChange` until the parent supplies a new
selection. Nested forms/HTML layers retain pointer and wheel ownership. Physical
touch-device verification remains separate from Chromium emulation.

An accepted pointer press focuses the graph without scrolling. Escape and the
context menu keys then reach the graph. The arrow keys, Space and Enter belong
to the built-in item list, so press Tab once after a click to use them. HTML overlay controls keep
their native focus behavior. Use `focusOnPointerDown={false}` when the host owns
focus.

With `graphUpdatePolicy="preserve"`, equivalent graph snapshots keep the active
gesture and current node positions. Updates to a held target cancel its click
or drag. A region selection or group drag can defer a refresh until release
while it uses a captured snapshot. If another update arrives first, only the
latest graph is applied.

Set `interactive={{ edgeAutoPan: { edgeZonePx: 40, speedPxPerSecond: 720 } }}`
to pan during node drags and region selection near the surface edge. Defaults
apply when either option is omitted. Drag and region anchors remain tied to the
world while the camera moves.

React must stay an adapter over the engine. Do not implement graph
normalization, layout algorithms, renderer drawing, style resolution, viewport
math, or interaction algorithms in this package.

If wrapper implementation needs a missing runtime hook, prefer adding that hook
to the owning package instead of hiding it in React.

### Context menus and drag ownership

`onContextMenu` is a request to the host, not a menu implementation. Keyboard
requests (Menu key or Shift+F10) prefer the visible, in-view focused item, then
the last valid pointer-click target, then the canvas. Pointer requests still
hit-test at the pointer. To enable drag rollback or defer source refreshes, see
the [interaction policy guide](../interactions/README.md#drag-cancellation-live-data-and-region-input).
