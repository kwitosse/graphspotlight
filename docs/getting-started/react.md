# Your first React graph

The `@graphora/react` package mounts and cleans up Graphora's engine for a React
view. Your application still owns graph data, state, callbacks, and surrounding
DOM.

[Open the live React example](../../react/basic/index.html) or
[view its deployed source](../../source/examples/react/basic/src/main.tsx).

## 1. Prepare the workspace

Graphora's packages are unpublished. From an authorized checkout, build and run
the checked-in React example against the local workspace packages:

```bash
cd graph-library
pnpm install --frozen-lockfile
pnpm build
pnpm exec vite examples/react/basic \
  --config examples/react/vite.config.ts
```

## 2. Render a graph

Keep the graph and layout objects stable. `Graph` treats a new graph reference
as a data update and a new layout reference as a runtime configuration change.
Defining static values outside the component is the simplest safe pattern.

Keep the checked-in `examples/react/vite.config.ts` and use this
`examples/react/basic/index.html`:

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Graphora React graph</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
```

Replace `examples/react/basic/src/main.tsx` with:

```tsx
import * as React from 'react'
import { createRoot } from 'react-dom/client'

import { createCircularLayout } from '@graphora/layouts'
import { Graph } from '@graphora/react'

import './style.css'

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

const layout = createCircularLayout({ radius: 120 })
const theme = {
  backgroundColor: '#f8fafc',
  node: { fill: '#2563eb', radius: 22 },
  edge: { stroke: '#64748b', strokeWidth: 2 },
  label: { fill: '#0f172a', fontSize: 13 }
}

function App(): React.ReactElement {
  return (
    <Graph
      graph={graph}
      layout={layout}
      fitToViewOnLayout={{ padding: 48 }}
      ariaLabel="Service dependency graph"
      className="graph-surface"
      theme={theme}
    />
  )
}

createRoot(document.querySelector('#root') as HTMLElement).render(<App />)
```

The component enables hover, click selection, node drag, background pan, and
wheel zoom by default. It destroys its engine and renderer when React unmounts
it.

Replace `examples/react/basic/src/style.css` with:

```css
html,
body,
#root {
  width: 100%;
  height: 100%;
  margin: 0;
}

.graph-surface {
  width: 100%;
  height: 100%;
  min-height: 360px;
}
```

## Data that changes during rendering

Use `useMemo` when graph or layout values depend on state. Stable identity
prevents an unrelated render from reloading data or rebuilding the runtime.

```tsx
import * as React from 'react'
import { createRoot } from 'react-dom/client'

import { createCircularLayout } from '@graphora/layouts'
import { Graph } from '@graphora/react'

import './style.css'

const sourceGraph = {
  nodes: [
    { id: 'gateway', label: 'Gateway' },
    { id: 'orders', label: 'Orders' },
    { id: 'database', label: 'Database' }
  ],
  edges: [
    { id: 'go', source: 'gateway', target: 'orders' },
    { id: 'od', source: 'orders', target: 'database' }
  ]
}

function FilterableGraph(): React.ReactElement {
  const [showDatabase, setShowDatabase] = React.useState(true)
  const layout = React.useMemo(() => createCircularLayout({ radius: 120 }), [])
  const graph = React.useMemo(() => {
    const nodes = showDatabase
      ? sourceGraph.nodes
      : sourceGraph.nodes.filter((node) => node.id !== 'database')
    const visibleIds = new Set(nodes.map((node) => node.id))

    return {
      nodes,
      edges: sourceGraph.edges.filter(
        (edge) => visibleIds.has(edge.source) && visibleIds.has(edge.target)
      )
    }
  }, [showDatabase])

  return (
    <>
      <button onClick={() => setShowDatabase((visible) => !visible)}>
        Toggle database
      </button>
      <Graph
        graph={graph}
        layout={layout}
        graphUpdatePolicy="preserve"
        className="graph-surface"
        ariaLabel="Filterable service dependencies"
      />
    </>
  )
}

createRoot(document.querySelector('#root') as HTMLElement).render(
  <FilterableGraph />
)
```

The default `graphUpdatePolicy="relayout"` runs the current layout when the
graph reference changes. Use `graphUpdatePolicy="preserve"` for filtering or
incremental updates where existing node positions and the camera should survive.
Call the ref's `clearPositionMemory()` before an explicit reset.

## Add callbacks and a ref

Use controlled `selection` when another panel also needs to select graph items.
The [React callbacks example](../../react/callbacks/index.html) shows
`onNodeClick`, `onCanvasClick`, `onSelectionChange`, `onReady`, and `GraphRef`.
The [dependency explorer guide](../guides/dependency-explorer.html) shows a more
complete application.

See `GraphProps` and `GraphRef` in the
[React API reference](../api/reference/modules/_graphora_react.html).
