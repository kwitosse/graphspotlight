# Your first React graph

Draw a small service map with the `Graph` component, select a service and
replace the data with your own.

### 1. Install

For a new app, create one first. In an existing React app, skip this step:

```sh
npm create vite@latest my-graph -- --template react-ts
cd my-graph
```

Then install two packages:

```sh
npm install @graphspotlight/react @graphspotlight/layouts
```

[Open this starter in StackBlitz](https://stackblitz.com/github/kwitosse/graphspotlight/tree/main/examples/starters/react)
to try it without installing anything.

To start a new app that already contains the graph from this page, run this instead of
the steps above and below:

```sh
npm create graphspotlight@latest my-graph -- --template react
```

### 2. Draw the graph

These two files are the whole example. In a new app, replace `src/App.tsx`
and add `src/graph.ts`.

`src/App.tsx`:

```tsx
import { useState } from 'react'
import { Graph } from '@graphspotlight/react'
import { createHierarchicalLayout } from '@graphspotlight/layouts'
import { describe, graph } from './graph'

// The layout runs again only when its options change.
const layout = createHierarchicalLayout({ nodeSpacing: 100 })

export default function App() {
  const [details, setDetails] = useState(describe([]))
  return (
    <>
      {/* The graph needs a height. Without one it stays blank. */}
      <Graph
        style={{ height: '70vh' }}
        graph={graph}
        layout={layout}
        fitToViewOnLayout={{ padding: 32, extent: 'rendered' }}
        ariaLabel="Service map"
        onSelectionChange={({ selectedNodeIds }) =>
          setDetails(describe(selectedNodeIds))
        }
      />
      <p aria-live="polite">{details}</p>
    </>
  )
}
```

`src/graph.ts`:

```ts
/** Replace these records with your own. Keep the IDs stable and unique. */
export const graph = {
  nodes: [
    { id: 'web', label: 'Web shop' },
    { id: 'gateway', label: 'Gateway' },
    { id: 'checkout', label: 'Checkout' },
    { id: 'catalog', label: 'Catalog' },
    { id: 'orders', label: 'Orders' },
    { id: 'payments', label: 'Payments' },
    { id: 'database', label: 'Database' }
  ],
  edges: [
    ['web', 'gateway'],
    ['gateway', 'checkout'],
    ['gateway', 'catalog'],
    ['checkout', 'orders'],
    ['checkout', 'payments'],
    ['orders', 'database'],
    ['catalog', 'database']
  ].map(([source, target]) => ({
    id: `${source}-${target}`,
    source: source!,
    target: target!,
    directed: true
  }))
}

const label = (id: unknown) =>
  graph.nodes.find((node) => node.id === id)?.label ?? String(id)

/** Text for the panel next to the graph. */
export function describe(selectedIds: readonly unknown[]): string {
  if (selectedIds.length === 0) return 'Select a service.'
  return selectedIds
    .map((id) => {
      const calls = graph.edges
        .filter((edge) => edge.source === id)
        .map((edge) => label(edge.target))
      return `${label(id)} calls ${calls.join(' and ') || 'no other service'}.`
    })
    .join(' ')
}
```

Run `npm run dev` and click a service. The text below the graph names the
services it calls. If the graph stays blank, check that the element has a
height and that every node has a unique ID.

Keep the graph object outside the component or memoize it. A new graph object
loads the data and arranges the nodes again.
