# Your first React graph

Render three service dependencies with the `Graph` component. React handles
mounting and cleanup; your application owns the data.

If you received preview tarballs, start with the
[standalone installation](./isolated-consumers.md#install-a-supplied-preview-in-your-app)
and then use the source snippets on this page.

<div class="tutorial-preview">
  <iframe src="/react/first-graph/index.html" title="React tutorial: Gateway, Orders and Database" loading="lazy"></iframe>
  <p>Expected result: a records form and three blue nodes in a circle, with arrows from Gateway to
  Orders and from Orders to Database.</p>
  <a href="../../react/first-graph/index.html" target="_self">Open the live React tutorial</a>
</div>

::: info Preview availability
Requires repository access, Node.js 22.13+ and pnpm 11.7.0 for local setup.
Packages are not published to npm. [Project status](../project-status.html).
:::

## 1. Prepare the workspace

Graphora's packages are unpublished. From an authorized checkout, build and run
the checked-in React example against the local workspace packages:

```bash
cd graph-library
pnpm install --frozen-lockfile
pnpm build
pnpm exec vite examples/react/first-graph \
  --config examples/react/vite.config.ts
```

## 2. Render a graph

Keep the graph and layout objects stable. `Graph` treats a new graph reference
as a data update and a new layout reference as a runtime configuration change.
Defining static values outside the component is the simplest safe pattern.

These snippets come directly from the runnable tutorial, so no copying is
required to run it. Keep `examples/react/vite.config.ts` and inspect
`examples/react/first-graph/index.html`:

<<< ../../examples/react/first-graph/index.html

The complete `examples/react/first-graph/src/main.tsx`:

<<< ../../examples/react/first-graph/src/main.tsx

The component enables hover, click selection, node drag, background pan, and
wheel zoom by default. It destroys its engine and renderer when React unmounts
it. The root is explicitly unmounted on page exit and Vite hot replacement.
The example also runs under React StrictMode to exercise mount cleanup.

The container size comes from `examples/react/first-graph/src/style.css`:

<<< ../../examples/react/first-graph/src/style.css

## Map your own domain records

Both tutorials use this same small application module. It maps `services` and
`dependencies` through the public `createRawGraphFromRecords` helper; Graphora
does not require you to rename your domain fields.

<<< ../../examples/shared/first-own-graph.ts

Edit the JSON in the form, then select **Load records**. For example, add
`{"key":"payments","name":"Payments"}` to `services` and
`{"from":"orders","to":"payments"}` to `dependencies`. A successful load
replaces the graph and runs the layout. Click a node or connection: its ID appears
below the form. Clicking the background clears that result.

Errors appear beside the form and keep the previous valid graph. IDs must be
strings or finite numbers; numeric `1` and string `"1"` refer to the same ID, so
they cannot be separate nodes. Every dependency endpoint must match a service
key. Try an object as a key, a duplicate key, or an unknown `to` value to see the
validation feedback. `{"services":[],"dependencies":[]}` is valid: it clears the
canvas and shows **No services loaded**. Invalid JSON and malformed records are
also rejected before the view changes. See [graph data](../concepts/graph-data.html)
for ID and data-serialization limits.

This form is a small application recipe. For files, CSV/TSV, configurable mappings
and downloadable recipes, use the [own-data playground](../guides/csv-import.html)
and [data guide](../guides/data.html).

## Make your first change

Change `themes.blue` to `themes.teal` in the main source and save. Vite
refreshes the page: all three nodes become teal. To choose your own default color,
edit the shared theme's `node.fill`. [Item styles](../guides/styling.html) can
override individual nodes.

Your graph should show **Gateway → Orders → Database**. If the canvas is empty,
check the container height and browser console; see
[blank canvas troubleshooting](../troubleshooting.html).

## Continue with your own graph

- [Load your own data](../guides/data.html): replace the sample nodes and edges.
- [Choose a layout](../guides/layouts.html): change how nodes are arranged.
- [Style nodes and edges](../guides/styling.html): encode meaning with color.
- [Add interactions](../guides/interactions.html): select, drag, pan and zoom.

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

## Continue with controlled callbacks and a ref

Keep controlled `selection` in the parent when a detail panel also needs the
selected IDs. Pass it into `Graph` and update it through `onSelectionChange`.
If the callback supplies a proposal, apply it only while `proposal.isCurrent()`
is true. Derive the displayed details from the current application records and
clear or reconcile IDs when an update removes them.

When a route or tab unmounts `Graph`, the binding disposes its runtime. Reopen
the view by mounting a new `Graph` with the current props. Keep state above the
route boundary if you want to restore it. Before mounting with
`fitToViewOnLayout`, make sure the host has room for the configured padding.
See [viewport sizing](../troubleshooting.md#the-canvas-is-blank-or-has-the-wrong-size).
The [React callbacks example](../../react/callbacks/index.html) shows
`onNodeClick`, `onCanvasClick`, `onSelectionChange`, `onReady`, and `GraphRef`.
The [dependency explorer guide](../guides/dependency-explorer.html) shows a more
complete application.

If TypeScript compares your `GraphRef<Stop>` with `GraphRef<unknown>`, give
the component, ref and layout the same record types. For typed nodes, use
`<Graph<Stop> … />`, `useRef<GraphRef<Stop>>(null)` and
`createCircularLayout<Stop>()`. Supply the edge data type as the second
argument when you also have typed edge records.

See `GraphProps` and `GraphRef` in the
[React API reference](../api/reference/modules/_graphora_react.html).
