# Common tasks

Short answers for the first things most graph views need, in React and plain
TypeScript. The snippets expect your own `graph`, or `services` and `edges` to
build it from. The TypeScript snippets use the `engine` and `renderer` from the
[quickstart](../getting-started/vanilla.md). In Vue, use the same props in kebab
case and the same methods on the template ref.

## Color nodes by data

Pass rules that read your record. Colors change in place when you pass new
rules. Keep the object outside the component or memoize it:

```tsx
import type { GraphStyleRules } from '@graphspotlight/engine'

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

<Graph graph={graph} styleRules={styleRules} style={{ height: 400 }} />
```

Install `@graphspotlight/engine` for the type. With an engine, call
`engine.setStyleRules(styleRules)`. See
[style rules](./styling.md#apply-ordered-rules-without-changing-graph-data) for
their order, and [scales and legends](../concepts/style-scales.md) for value
ranges.

## Use your own data type

`Graph` in React takes the type of `node.data` from `graph`. With an engine,
name the type on the engine and on the renderer. Otherwise `node.data` is
`unknown`:

```ts
const renderer = new CanvasGraphRenderer<Service>()
const engine = createGraphEngine<Service>({ graph, renderer })
```

## Highlight the neighbors of a node

To highlight neighbors while the pointer is over a node, set `highlightNeighbors`
on `<Graph>` or in `attachGraphInput`. See
[hover and mouse wheel](../concepts/react.md#hover-and-mouse-wheel).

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

With an engine, move the camera to the position of the node:

```ts
function centerNode(id: string) {
  const node = engine.snapshot().nodes.find((item) => item.id === id)
  if (node?.position) {
    engine.animateViewport({ center: node.position, zoom: 1.2 })
  }
}
```

To show the whole graph again, call `fitToView` on the view in React or on the
engine:

```ts
engine.fitToView({ padding: 24, extent: 'rendered' })
```

## Filter nodes

Pass a filter that keeps the nodes you want to see. Their edges are hidden for
you, and nodes return to their old place when you show them again:

```tsx
import type { GraphViewFilter } from '@graphspotlight/engine'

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

<Graph graph={graph} viewFilters={viewFilters} style={{ height: 400 }} />
```

With an engine, call `engine.setViewFilters(viewFilters)`. The camera stays
where it is, so call `fitToView` to frame the visible nodes. See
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

The built-in label color for highlighted nodes suits a light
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

In React, use the view from `<Graph ref={view}>`:

```ts
function download() {
  const image = view.current?.exportImage({
    scope: 'graph',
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

In TypeScript, call `renderer.exportImage()` with the same options. HTML around
the graph, such as a legend, is not part of the image. The current selection and
highlight are. See [image export](../concepts/bitmap-export.md) for sizes and
limits.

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
