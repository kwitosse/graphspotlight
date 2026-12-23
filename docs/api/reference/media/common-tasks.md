# Common tasks

Short answers for the first things most graph views need. Each task shows React
first and then plain TypeScript. The TypeScript snippets use the `engine` and
`renderer` from the [quickstart](../getting-started/vanilla.md).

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

With an engine, `highlightNeighborhood` finds the neighbors.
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

## Center a node

In React, get the engine from the view that `onReady` or a `ref` supplies. In
TypeScript you already have it.

```ts
const engine = view.current?.getEngine()
const node = engine?.snapshot().nodes.find(({ id }) => id === 'orders')
if (node?.position) {
  engine?.animateViewport({ center: node.position, zoom: 1.2 })
}
```

To show the whole graph again, call `fitToView` on the view in React or on the
engine:

```ts
engine.fitToView({ padding: 24, extent: 'rendered' })
```

## Load more data without moving the graph

Set `graphUpdatePolicy="preserve"` in React or
`graph-update-policy="preserve"` in Vue. The first data is arranged and
fitted. Later updates keep the camera, the selection and every known position,
and new nodes appear next to their neighbors.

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
graph, such as a legend, is not part of the image. See
[image export](../concepts/bitmap-export.md) for sizes and limits.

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
