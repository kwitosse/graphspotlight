# React binding

Use the `<Graph />` component to mount a graph in React. GraphSpotlight owns the
mounted graph view; your application keeps the data, callbacks and surrounding UI
state.

The React package is a thin adapter over `GraphEngine`.

## Responsibilities

React owns:

- the root `div`
- engine and renderer creation
- prop updates
- callback delivery
- ref access

The engine, renderer, layouts, and interactions still own graph normalization,
layout execution, drawing, picking, viewport math, and interaction state
helpers.

## Minimal API

```tsx
import { createCircularLayout } from '@graphspotlight/layouts'
import { Graph } from '@graphspotlight/react'

const graph = {
  nodes: [
    { id: 'gateway', label: 'Gateway' },
    { id: 'orders', label: 'Orders' },
    { id: 'database', label: 'Database' }
  ],
  edges: [
    { id: 'gateway-orders', source: 'gateway', target: 'orders' },
    { id: 'orders-database', source: 'orders', target: 'database' }
  ]
}
const layout = createCircularLayout()

export function ServiceMap() {
  return (
    <Graph
      graph={graph}
      layout={layout}
      fitToViewOnLayout={{ padding: 24, extent: 'rendered' }}
      onSelectionChange={({ selectedNodeIds }) => {
        console.log(selectedNodeIds)
      }}
      style={{ height: 400 }}
    />
  )
}
```

- Without a height, the graph stays blank.
- Keep `graph` and `layout` outside the component or memoize them. A new layout
  object rebuilds the view on every render.
- `extent: 'rendered'` also makes room for the labels and the full size of the
  nodes. `fitToViewOnLayout` without options fits only the node centers, so
  outer nodes can be cut off.

`selection` can be controlled by the application. `defaultSelection` seeds
uncontrolled selection. `ref` exposes engine-backed helpers such as
`fitToView`, `centerOnNode`, `exportImage`, `runLayout`, `setViewport`, `render`, and selection updates.

If your nodes have their own positions, the component brings them into view when
it is first shown, unless a node is already visible. Set `fitToViewOnLayout` to always fit
the first view, or to `false` to leave the camera alone. A `viewport` or
`defaultViewport` wins.

## Style, filter and open nodes

Install `@graphspotlight/engine` and `@graphspotlight/core` for the types:

```tsx
import { useMemo } from 'react'
import type { GraphId, RawGraph } from '@graphspotlight/core'
import type { GraphStyleRules, GraphViewFilter } from '@graphspotlight/engine'
import { Graph } from '@graphspotlight/react'

interface Service {
  team: string
  failing: boolean
}

const styleRules: GraphStyleRules<Service> = {
  nodes: [
    {
      id: 'failing',
      when: (node) => node.data?.failing === true,
      appearance: { node: { fill: '#dc2626' } }
    }
  ]
}

export function TeamMap(props: {
  graph: RawGraph<Service>
  team: string
  openDetails: (id: GraphId) => void
}) {
  const { graph, team, openDetails } = props
  const viewFilters = useMemo<GraphViewFilter<Service>[]>(
    () => [
      {
        id: 'team',
        kind: 'node-filter',
        predicate: (node) => node.data?.team === team
      }
    ],
    [team]
  )
  return (
    <Graph
      graph={graph}
      styleRules={styleRules}
      viewFilters={viewFilters}
      onNodeDoubleClick={({ nodeId }) => openDetails(nodeId)}
      style={{ height: 400 }}
    />
  )
}
```

- `styleRules` sets colors, sizes and labels from your data. See
  [ordered rules](../guides/styling.md#apply-ordered-rules-without-changing-graph-data).
- `viewFilters` hides nodes and edges and leaves `graph` as it is. When a filter
  reveals nodes that have no position yet, the layout runs again.
- `edgeAnchors` returns the points where an edge starts and ends, for example
  ports.
- `onNodeDoubleClick` runs after the two `onNodeClick` calls of the same double
  click.

Changes to these props keep the current engine. Keep their references stable
with `useMemo` or define them outside the component. A new reference on every
render applies them again each time.

## Center a node and save an image

```tsx
const view = useRef<GraphRef>(null)

// Moves to the node in 300 ms. Returns false when the node is not visible.
view.current?.centerOnNode('orders', { zoom: 1.2, durationMs: 300 })

// `dataUrl` holds a PNG of the whole graph.
const image = view.current?.exportImage({ scope: 'graph', padding: 32 })
```

Pass `reducedMotion: true` to skip the animation for people who prefer less
motion. HTML layers are not part of the image. See
[bitmap export](bitmap-export.md) for all options.

## Current limits

- `createReactHtmlNodeLayer` and `createReactEdgeOverlayLayer` render React
  content over the Canvas. Canvas image and SVG exports leave this content out.
- Context menus and lasso selection come from `@graphspotlight/interactions`.
  Your app connects them and renders its own menu.
