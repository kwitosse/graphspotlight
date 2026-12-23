# Common tasks

Short answers for the first things most graph views need, in React and plain
TypeScript. The snippets expect your own `graph`, or `services` and `edges` to
build it from. The TypeScript snippets use the `engine` and `renderer` from the
[quickstart](../getting-started/vanilla.md). In Vue, use the same props in kebab
case and the same methods on the template ref.

## Color nodes by data

Compute the style from your record when you build the graph. Install
`@graphspotlight/renderer@alpha` for the constant:

```ts
import { GRAPHORA_STYLE_ATTRIBUTE } from '@graphspotlight/renderer'

const colors = { ok: '#16a34a', slow: '#d97706', down: '#dc2626' }

const graph = {
  nodes: services.map((service) => ({
    id: service.id,
    label: service.name,
    data: service,
    attributes: {
      [GRAPHORA_STYLE_ATTRIBUTE]: { fill: colors[service.status], radius: 18 }
    }
  })),
  edges
}
```

This works in every framework. With an engine you can also
[pass style rules](./styling.md#apply-ordered-rules-without-changing-graph-data).
For legends and value ranges, see [scales and legends](../concepts/style-scales.md).

## Use your own data type

`Graph` in React takes the type of `node.data` from `graph`. With an engine,
name the type on the engine and on the renderer. Otherwise `node.data` is
`unknown`:

```ts
const renderer = new CanvasGraphRenderer<Service>()
const engine = createGraphEngine<Service>({ graph, renderer })
```

## Highlight the neighbors of a node

Give the graph the nodes and edges to highlight. Everything else is dimmed while
a highlight is set.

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
`setInteractionState` replaces the whole state, so spread the current one:

```ts
import { highlightNeighborhood } from '@graphspotlight/interactions'

function highlightNeighbors(nodeId: string | null) {
  const { highlightedNodeIds, highlightedEdgeIds } =
    nodeId === null
      ? { highlightedNodeIds: [], highlightedEdgeIds: [] }
      : highlightNeighborhood(engine.snapshot(), { nodeId })
  engine.setInteractionState({
    ...engine.getInteractionState(),
    highlightedNodeIds,
    highlightedEdgeIds
  })
}
```

In `onSelectionChange` of `attachGraphInput`, set the selection first and then
call `highlightNeighbors(selection.selectedNodeIds[0]?.toString() ?? null)`.

## Center a node

```ts
function centerNode(id: string) {
  const node = engine.snapshot().nodes.find((item) => item.id === id)
  if (node?.position) {
    engine.animateViewport({ center: node.position, zoom: 1.2 })
  }
}
```

In React, keep the view from `<Graph ref={view}>` with
`const view = useRef<GraphRef>(null)`. Then `view.current?.getEngine()` returns
the engine.

To show the whole graph again, call `fitToView` on the view in React or on the
engine:

```ts
engine.fitToView({ padding: 24, extent: 'rendered' })
```

## Filter nodes

In React and Vue, pass a graph that contains only the visible nodes and add
`graphUpdatePolicy="preserve"`. Nodes return to their old place when you show
them again. Edges need both of their nodes, so filter them as well:

```tsx
const nodes = graph.nodes.filter((node) => node.data.team === team)
const ids = new Set(nodes.map((node) => node.id))
const visible = {
  nodes,
  edges: graph.edges.filter(
    (edge) => ids.has(edge.source) && ids.has(edge.target)
  )
}
```

Memoize `visible` with `useMemo`. With an engine, set a view filter. It hides
the matching edges for you and keeps all positions:

```ts
engine.setViewFilters([
  {
    id: 'team',
    kind: 'node-filter',
    predicate: (node) => node.data?.team === team
  }
])
engine.fitToView({ padding: 24, extent: 'rendered' })
```

Pass an empty array to show everything. See
[filtered views](../concepts/composable-views.md).

## Load more data without moving the graph

Set `graphUpdatePolicy="preserve"` in React or
`graph-update-policy="preserve"` in Vue. The first data is arranged and
fitted. Later updates keep the camera, the selection and every known position,
and new nodes appear next to their neighbors. They can land outside the visible
area, so offer a button that shows the whole graph.

```tsx
<Graph graph={graph} graphUpdatePolicy="preserve" style={{ height: 400 }} />
```

Change the graph by creating a new object, for example
`{ nodes: [...graph.nodes, ...more.nodes], edges: [...graph.edges, ...more.edges] }`.
With an engine, `createGraphPositionMemory` does the same work. See
[update data](../concepts/data-reconciliation.md).

## Switch to dark mode

Pass another theme. A new theme rebuilds the view, so add
`graphUpdatePolicy="preserve"` to keep the camera, dragged nodes and selection:

```tsx
import { Graph } from '@graphspotlight/react'
import {
  GRAPHORA_DARK_THEME,
  GRAPHORA_LIGHT_THEME
} from '@graphspotlight/renderer'

;<Graph
  graph={graph}
  graphUpdatePolicy="preserve"
  theme={dark ? GRAPHORA_DARK_THEME : GRAPHORA_LIGHT_THEME}
  style={{ height: 400 }}
/>
```

With an engine, pass `theme` to `createGraphEngine` and create a new engine to
change it. The built-in label color for highlighted nodes suits a light
background. If you highlight nodes in dark mode, set a brighter one and keep the
object outside the component:

```tsx
const darkInteraction = {
  highlight: { label: { fill: '#99f6e4', fontWeight: '700' } }
}

<Graph
  graph={graph}
  theme={GRAPHORA_DARK_THEME}
  interactionStyles={darkInteraction}
/>
```

The background around the graph belongs to your page. The
[styling guide](./styling.md) lists what a theme can change.

## Download a PNG

The renderer draws the export. In React, keep the renderer that you give to
`Graph`:

```tsx
import { useRef, useState } from 'react'
import { Graph } from '@graphspotlight/react'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'

function ExportableGraph() {
  const renderer = useRef<CanvasGraphRenderer | null>(null)
  const [createRenderer] = useState(
    () => () => (renderer.current = new CanvasGraphRenderer())
  )
  const download = () => {
    const image = renderer.current!.exportImage({
      scope: 'graph',
      pixelRatio: 2,
      padding: 24
    })
    const link = document.createElement('a')
    link.href = image.dataUrl
    link.download = 'graph.png'
    link.click()
  }
  return (
    <>
      <button onClick={download}>Download PNG</button>
      <Graph
        graph={graph}
        rendererFactory={createRenderer}
        style={{ height: 400 }}
      />
    </>
  )
}
```

In TypeScript, call `renderer.exportImage()` in the same way. HTML around the
graph, such as a legend, is not part of the image. The current selection and highlight
are. See
[image export](../concepts/bitmap-export.md) for sizes and limits.

## Offer a list for keyboard and screen reader users

```tsx
const [view, setView] = useState<GraphRef | null>(null)

<Graph graph={graph} onReady={setView} style={{ height: 400 }} />
<GraphCompanion view={view} label="Services" selectionMode="single" />
```

Import `GraphCompanion` and `GraphRef` from `@graphspotlight/react`. The list
shares its selection with the graph. See the
[companion list](../concepts/graph-companion.md) for the TypeScript version.

## Show a label for every node

Labels that would cover each other are hidden. Give the layout more room, for
example `createHierarchicalLayout({ nodeSpacing: 100 })`, or draw all of them
with `new CanvasGraphRenderer({ labels: { mode: 'all' } })`.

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
