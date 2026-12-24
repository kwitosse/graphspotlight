---
title: Graph How-Tos for React and TypeScript
description: 'Short snippets: color nodes by data, open a panel on click, highlight neighbors, filter, collapse a branch, dark mode and PNG download.'
---

# Common tasks

Short answers for the first things most graph views need, in React and plain
TypeScript. The snippets expect your own `graph`, or `services` and `edges` to
build it from. `Service` and `Call` are the types of your node and edge records
in `data`. The TypeScript snippets use the `engine` and `renderer` from the
[quickstart](../getting-started/vanilla.md). In Vue, use the same props in kebab
case and the same methods on the template ref.

## Color nodes by data

Pass rules that read your record. Colors change in place when you pass new
rules. Keep the object outside the component or memoize it:

```tsx
import { Graph, type GraphStyleRules } from '@graphspotlight/react'

const styleRules: GraphStyleRules<Service> = {
  nodes: [
    {
      id: 'slow',
      when: (node) => node.data?.status === 'slow',
      appearance: { node: { fill: '#d97706' } }
    },
    {
      id: 'down',
      when: (node) => node.data?.status === 'down',
      appearance: { node: { fill: '#dc2626' } }
    }
  ]
}

function ServiceMap() {
  return <Graph graph={graph} styleRules={styleRules} style={{ height: 400 }} />
}
```

With an engine, import the type from `@graphspotlight/engine` and call
`engine.setStyleRules(styleRules)`. See
[style rules](./styling.md#apply-ordered-rules-without-changing-graph-data) for
their order, and [scales and legends](../concepts/style-scales.md) for value
ranges.

## Draw busier edges thicker

An edge with `directed: true` already has an arrowhead. A style rule can return
a style computed from the record, here a width between 1 and 7:

```tsx
const styleRules: GraphStyleRules<Service, Call> = {
  edges: [
    {
      id: 'traffic',
      appearance: (edge) => ({
        edge: { strokeWidth: 1 + 6 * ((edge.data?.requests ?? 0) / 1000) }
      })
    }
  ]
}
```

Nodes and edges can share one `styleRules` object.

## Open a detail panel on click

```tsx
const [selected, setSelected] = useState<string>()
const service = services.find(({ id }) => id === selected)

<Graph
  graph={graph}
  onSelectionChange={({ selectedNodeIds }) =>
    setSelected(selectedNodeIds[0]?.toString())
  }
  style={{ height: 400 }}
/>
```

A click on the empty background clears the selection, so the panel closes.
`onSelectionChange` also reports keyboard selection. `onNodeClick` and
`onCanvasClick` report pointer clicks only. Give the panel a fixed place beside
or above the graph. If it changes the width of the graph, the visible part
shifts.

## Use your own data type

`Graph` in React takes the type of `node.data` from `graph`. With an engine,
name the type on the engine and on the renderer. Otherwise `node.data` is
`unknown`:

```ts
const renderer = new CanvasGraphRenderer<Service>()
const engine = createGraphEngine<Service>({ graph, renderer })
```

## Highlight the neighbors of a node

Set `highlightNeighbors` to highlight them while the pointer is over a node. The
rest is dimmed. `tooltip` shows the label of the hovered node or edge:

```tsx
<Graph graph={graph} highlightNeighbors tooltip style={{ height: 400 }} />
```

With an engine, pass the same options to `attachGraphInput`:

```ts
attachGraphInput(container, engine, renderer, {
  highlightNeighbors: true,
  tooltip: true
})
```

[Hover and mouse wheel](../concepts/react.md#hover-and-mouse-wheel) explains how
to follow one direction or show your own tooltip.

To highlight them after a click, give the graph the nodes and edges. Everything
else is dimmed while a highlight is set.

```tsx
import { useState } from 'react'
import { Graph } from '@graphspotlight/react'

function ServiceMap() {
  const [active, setActive] = useState<string>()
  const near = graph.edges.filter(
    (edge) => edge.source === active || edge.target === active
  )
  return (
    <Graph
      graph={graph}
      style={{ height: 400 }}
      highlight={
        active === undefined
          ? {}
          : {
              highlightedNodeIds: [
                active,
                ...near.flatMap((edge) => [edge.source, edge.target])
              ],
              highlightedEdgeIds: near.map((edge) => edge.id)
            }
      }
      onSelectionChange={({ selectedNodeIds }) =>
        setActive(selectedNodeIds[0]?.toString())
      }
    />
  )
}
```

With an engine, `highlightNeighborhood` finds the neighbors in both directions.
An `onSelectionChange` callback replaces the built-in selection, so set the
selection there too. `setInteractionState` replaces the whole state, so spread the
current one:

```ts
import {
  attachGraphInput,
  highlightNeighborhood
} from '@graphspotlight/interactions'

attachGraphInput(container, engine, renderer, {
  onSelectionChange(selection) {
    const nodeId = selection.selectedNodeIds[0]
    const { highlightedNodeIds, highlightedEdgeIds } =
      nodeId === undefined
        ? { highlightedNodeIds: [], highlightedEdgeIds: [] }
        : highlightNeighborhood(engine.snapshot(), { nodeId })
    engine.setInteractionState({
      ...engine.getInteractionState(),
      ...selection,
      highlightedNodeIds,
      highlightedEdgeIds
    })
  }
})
```

## Open details on double click

```tsx
<Graph
  graph={graph}
  onNodeDoubleClick={({ nodeId, data }) => openDetails(nodeId, data)}
  style={{ height: 400 }}
/>
```

In TypeScript, pass `onNodeDoubleClick` to `attachGraphInput`.

## Center a node

In React, keep the view from `<Graph ref={view}>` with
`const view = useRef<GraphRef<Service>>(null)`:

```ts
view.current?.centerOnNode('orders', { zoom: 1.2, durationMs: 200 })
```

With an engine, move the camera to the position of the node. This version also
selects it, for example after a search:

```ts
function selectAndCenter(id: string) {
  const node = engine.snapshot().nodes.find((item) => item.id === id)
  if (!node?.position) return false
  engine.setInteractionState({
    ...engine.getInteractionState(),
    selectedNodeIds: [id],
    selectedEdgeIds: []
  })
  engine.animateViewport({ center: node.position, zoom: 1.2 })
  return true
}
```

To show the whole graph again, call `fitToView` on the view in React or on the
engine:

```ts
engine.fitToView({ padding: 24, extent: 'rendered' })
```

To show only some nodes, pass their ids. Whole nodes and labels fit into the
view, at zoom 1.25 at most. Set `maxZoom` for another limit. Hidden and unknown
ids are ignored, and a closed group stands for its members:

```ts
engine.fitToView({ nodeIds: ['orders', 'stock'], padding: 40 })
```

To move there smoothly, animate to the same view:

```ts
const target = engine.getFitViewport({ nodeIds: ['orders', 'stock'] })
engine.animateViewport(target, { durationMs: 300 })
```

## Filter nodes

Pass a filter that keeps the nodes you want to see. Their edges are hidden for
you, and nodes return to their old place when you show them again:

```tsx
import { useMemo } from 'react'
import { Graph, type GraphViewFilter } from '@graphspotlight/react'

function TeamMap({ team }: { team?: string }) {
  const viewFilters = useMemo<GraphViewFilter<Service>[]>(
    () =>
      team === undefined
        ? []
        : [
            {
              id: 'team',
              kind: 'node-filter',
              predicate: (node) => node.data?.team === team
            }
          ],
    [team]
  )
  return (
    <Graph graph={graph} viewFilters={viewFilters} style={{ height: 400 }} />
  )
}
```

With an engine, call `engine.setViewFilters(viewFilters)`. The camera stays
where it is, so call `fitToView` to frame the visible nodes. See
[filtered views](../concepts/composable-views.md).

## Collapse a branch

In React, set `collapsible`. Every node with children gets a button that hides
or shows everything below it. Edges point from parent to child:

```tsx
import { createTreeLayout } from '@graphspotlight/layouts'
import { Graph } from '@graphspotlight/react'

const layout = createTreeLayout()

function OrgChart() {
  return (
    <Graph
      graph={graph}
      layout={layout}
      collapsible
      defaultCollapsedNodeIds={['sales']}
      style={{ height: 400 }}
    />
  )
}
```

Use `collapsible="incoming"` and `createTreeLayout({ traversal: 'incoming' })`
when edges point from child to parent. To keep the closed nodes in your state,
pass `collapsedNodeIds` and `onCollapsedNodesChange`.

`Graph` has the same props in
[Vue](../concepts/vue.md#zoom-buttons-minimap-groups-and-trees) and in
[Svelte and Angular](../concepts/svelte-angular.md#zoom-buttons-minimap-groups-and-trees).

Without a component, hide the branches with a filter:

```ts
import { createTreeCollapseFilter } from '@graphspotlight/engine'

engine.setViewFilters([createTreeCollapseFilter(['sales'])])
```

## Group nodes

In React, pass `groups`. Each group is drawn as a named box with a button that
closes it into one node:

```tsx
const groups = [
  { id: 'shop', label: 'Shop', nodeIds: ['orders', 'payments'] },
  { id: 'data', label: 'Data', parentId: 'shop', nodeIds: ['orders-db'] }
]

function GroupedMap() {
  return <Graph graph={graph} groups={groups} style={{ height: 400 }} />
}
```

`defaultCollapsedGroupIds` closes groups at first. To keep them in your state,
pass `collapsedGroupIds` and `onCollapsedGroupsChange`. With an engine, call
`engine.setViewGroups`. See [nested groups](../concepts/nested-groups.md).

## Add zoom buttons and a minimap

In React, put the parts inside `Graph`:

```tsx
import { Graph, GraphControls, GraphMinimap } from '@graphspotlight/react'

function MapWithControls() {
  return (
    <Graph graph={graph} style={{ height: 400 }}>
      <GraphControls />
      <GraphMinimap />
    </Graph>
  )
}
```

`GraphPanel` places your own content in a corner. The same three parts exist for
[Vue](../concepts/vue.md#zoom-buttons-minimap-groups-and-trees) and for
[Svelte and Angular](../concepts/svelte-angular.md#zoom-buttons-minimap-groups-and-trees).

Without a component, `attachGraphControls(element, engine)` from
`@graphspotlight/engine` adds the zoom buttons to an element, and
[the minimap plugin](../concepts/minimap.md) adds the overview.

## Show how a graph changed over time

In React, put `GraphTimeline` inside `Graph` and say when each node exists:

```tsx
import { Graph, GraphTimeline } from '@graphspotlight/react'

function TeamHistory() {
  return (
    <Graph graph={graph} style={{ height: 400 }}>
      <GraphTimeline<{ joined: number }>
        nodeTime={(node) => node.data?.joined}
      />
    </Graph>
  )
}
```

People can drag the slider or press play. Nodes keep their places. Without a
component, call `attachGraphTimeline(element, engine, options)` from
`@graphspotlight/engine`. See [the timeline guide](./timeline.md).

## Load more data without moving the graph

Set `graphUpdatePolicy="preserve"` in React or
`graph-update-policy="preserve"` in Vue. The first data is arranged and
fitted. Later updates keep the camera, the selection and every known position,
and new nodes appear next to their neighbors, on the nearest free spot. New
nodes can land outside the visible area, so offer a button that shows the whole
graph.

```tsx
<Graph graph={graph} graphUpdatePolicy="preserve" style={{ height: 400 }} />
```

Change the graph by creating a new object, for example
`{ nodes: [...graph.nodes, ...more.nodes], edges: [...graph.edges, ...more.edges] }`.
With an engine, `createGraphPositionMemory` does the same work. See
[update data](../concepts/data-reconciliation.md).

New nodes follow these rules:

- **Direction.** If at least three edges have a direction and most of them point
  the same way, as in a tree or a layered graph, new nodes continue that way.
  From left to right, a new caller lands to the left of its target and a new
  dependency to the right of its source. A node between two others lands between
  them, and a chain grows on. In other pictures, new nodes use the space around
  their neighbors.
- **Undirected edges.** Edges with `directed: false` have no say in this.
- **Labels.** Each new node keeps room for its label below. The width is an
  estimate for the default font at zoom 1 and ends at 200 pixels, so a very long
  label can still reach over another node.
- **Size.** Cards and other nodes with a `graphora:nodeSize` attribute, and nodes
  measured with `updateNodeMeasurements`, get the room they need. Set the
  attribute too when `styleRules` draw nodes much larger than the default radius
  of 16.
- **Groups.** The boxes of open groups are not avoided. A new node can land in
  the box of a group that it does not belong to.

## Follow live data with the camera

When new nodes can land outside the view, turn on `followNewNodes`. It works the
same in React, Vue, Svelte and Angular:

```tsx
<Graph graph={graph} graphUpdatePolicy="preserve" followNewNodes />
```

- The camera moves only when a new node is out of view, and only as far as
  needed. It zooms out when the new nodes do not fit, and never zooms in.
- It waits until the update is arranged. More nodes can arrive during a move.
- When people prefer reduced motion, the camera jumps.
- It pauses as soon as a person drags the background, zooms or uses the minimap
  or keyboard list. It continues when the whole graph is shown, with the button
  in `GraphControls` or `fitToView()` without `nodeIds`. Turning the option off
  and on, or loading a graph with other nodes, also ends the pause.
- With a `viewport` from your app, nothing is followed. `defaultViewport` is fine.
- A layout that fits the graph, for example with `fitToViewOnLayout`, decides the
  camera for that update.

Change the defaults with an object:

```tsx
<Graph
  graph={graph}
  graphUpdatePolicy="preserve"
  followNewNodes={{ padding: 40, durationMs: 400, maxZoom: 1.5 }}
/>
```

`maxZoom` lets a move also zoom out when the camera is closer than that.

For a "Follow" button of your own, turn the option off when a person moves the
camera. The second argument of `onViewportChange` is `'user'`, `'app'` or
`'layout'`:

```tsx
import { useState } from 'react'
import { Graph, type GraphProps } from '@graphspotlight/react'

export function LiveGraph({ graph }: Pick<GraphProps, 'graph'>) {
  const [following, setFollowing] = useState(true)
  return (
    <>
      <button disabled={following} onClick={() => setFollowing(true)}>
        Follow
      </button>
      <Graph
        graph={graph}
        graphUpdatePolicy="preserve"
        followNewNodes={following}
        onViewportChange={(viewport, source) => {
          if (source === 'user') setFollowing(false)
        }}
        style={{ height: 400 }}
      />
    </>
  )
}
```

With an engine, create the follower yourself and tell it when a person moves the
camera:

```ts
import { createNewNodeFollower } from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'

const follower = createNewNodeFollower(engine)
follower.update(true)
attachGraphInput(container, engine, renderer, {
  onViewportChange: () => follower.pause()
})
```

## Switch to dark mode

Pass another theme. The camera, dragged nodes and selection stay as they are:

```tsx
import { Graph } from '@graphspotlight/react'
import {
  GRAPHORA_DARK_THEME,
  GRAPHORA_LIGHT_THEME
} from '@graphspotlight/renderer'

;<Graph
  graph={graph}
  theme={dark ? GRAPHORA_DARK_THEME : GRAPHORA_LIGHT_THEME}
  style={{ height: 400 }}
/>
```

With an engine, call `engine.setTheme(theme)`.

The built-in colors for hover, focus, selection and highlighting follow the
theme's background, so they stay readable in dark mode.

The background around the graph belongs to your page. The
[styling guide](./styling.md) lists what a theme can change.

## Download a PNG

In React, use the view from `<Graph ref={view}>`:

```ts
function download() {
  const image = view.current?.exportImage({
    scope: 'graph',
    scale: 'fit',
    pixelRatio: 2,
    padding: 24
  })
  if (!image) return
  const link = document.createElement('a')
  link.href = image.dataUrl
  link.download = 'graph.png'
  link.click()
}
```

`scope: 'graph'` exports the whole graph, not only the visible part.
`scale: 'fit'` makes a large graph smaller instead of failing at the size limit.
In TypeScript, call `renderer.exportImage()` with the same options. HTML around
the graph, such as a legend, is not part of the image. The current selection and
highlight are. See [image export](../concepts/bitmap-export.md) for sizes and
limits.

## Offer a list for keyboard and screen reader users

```tsx
import { useState } from 'react'
import { Graph, GraphCompanion, type GraphRef } from '@graphspotlight/react'

function ServiceMapWithList() {
  const [view, setView] = useState<GraphRef<Service, Call> | null>(null)
  return (
    <>
      <Graph graph={graph} onReady={setView} style={{ height: 400 }} />
      <GraphCompanion view={view} label="Services" selectionMode="single" />
    </>
  )
}
```

`Service` and `Call` are the types of your node and edge data. Use plain
`GraphRef` without them. The list shares its selection with the graph. See the
[companion list](../concepts/graph-companion.md) for the TypeScript version.

## Draw nodes as cards

Give each node a size and the `rounded-rect` shape, leave out `label`, and draw
the text with a visual. Layouts, edges and clicks use the size of the card:

```tsx
import { Graph, type GraphListItem } from '@graphspotlight/react'
import { createTreeLayout } from '@graphspotlight/layouts'
import {
  GRAPHORA_NODE_SIZE_ATTRIBUTE,
  GRAPHORA_STYLE_ATTRIBUTE,
  type CanvasNodeVisual
} from '@graphspotlight/renderer'

const width = 150
const height = 56

const graph = {
  nodes: people.map((person) => ({
    id: person.id,
    data: person,
    attributes: {
      [GRAPHORA_NODE_SIZE_ATTRIBUTE]: { width, height },
      [GRAPHORA_STYLE_ATTRIBUTE]: {
        shape: 'rounded-rect',
        fill: '#ffffff',
        stroke: '#94a3b8'
      }
    }
  })),
  edges: people
    .filter((person) => person.managerId !== null)
    .map((person) => ({
      id: person.id,
      source: person.managerId!,
      target: person.id
    }))
}

const cardText: CanvasNodeVisual<Person> = {
  bounds: () => ({
    minX: -width / 2,
    minY: -height / 2,
    maxX: width / 2,
    maxY: height / 2
  }),
  // The origin is the center of the node.
  draw(context, { node }) {
    if (!node.data) return
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    context.fillStyle = '#0f172a'
    context.font = 'bold 14px system-ui, sans-serif'
    context.fillText(node.data.name, 0, -9, width - 16)
    context.fillStyle = '#475569'
    context.font = '12px system-ui, sans-serif'
    context.fillText(node.data.role, 0, 11, width - 16)
  },
  hitTest: () => true
}

const visuals = { node: () => cardText }
const layout = createTreeLayout<Person>({ nodeGap: 24, levelGap: 48 })
const layoutOptions = { measureNodes: { padding: 0 } }
// Names the nodes for keyboard and screen reader users.
const itemList = {
  itemLabel: (item: GraphListItem<Person>) =>
    item.type === 'node' ? (item.node.data?.name ?? '') : 'reports to'
}

<Graph
  graph={graph}
  layout={layout}
  layoutOptions={layoutOptions}
  visuals={visuals}
  itemList={itemList}
  style={{ height: 600 }}
/>
```

With an engine, pass `visuals` to `new CanvasGraphRenderer({ visuals })`. `Graph` in
Vue has no `visuals` prop. Create that renderer in its `rendererFactory`. For
cards made of HTML, with links or inputs inside, see
[measured HTML nodes](../concepts/measured-html-nodes.md).

## Show a label for every node

Labels that would cover each other are hidden until you zoom in. Give the layout more room, for
example `createHierarchicalLayout({ nodeSpacing: 100 })`, or draw all of them. With an engine, use
`new CanvasGraphRenderer({ labels: { mode: 'all' } })`. In React, create that
renderer in a stable function:

```tsx
const rendererFactory = () =>
  new CanvasGraphRenderer<Service, Call>({ labels: { mode: 'all' } })

<Graph graph={graph} rendererFactory={rendererFactory} style={{ height: 400 }} />
```

## Draw a tree or an org chart

A tree layout follows the edge direction. If your edges point from a person to
their manager, pass `traversal: 'incoming'` so that the manager ends up on top.
Leave room for the labels with `nodeGap` and `levelGap`:

```ts
import { createTreeLayout } from '@graphspotlight/layouts'

const layout = createTreeLayout({
  direction: 'TB',
  traversal: 'incoming',
  nodeGap: 95,
  levelGap: 110
})
```

Fit the view after the layout, or the lowest row can end up outside of it. In
React:

```tsx
import { createTreeLayout } from '@graphspotlight/layouts'

const layout = createTreeLayout({ direction: 'TB', traversal: 'incoming' })

<Graph
  graph={graph}
  layout={layout}
  fitToViewOnLayout={{ padding: 24, extent: 'rendered' }}
  style={{ height: 400 }}
/>
```

With an engine, pass the layout to `createGraphEngine` and run it:

```ts
await engine.runLayout({ fitToView: { padding: 24, extent: 'rendered' } })
```
