# Your first Svelte graph

Draw a small service map with the `Graph` component, select a service and
replace the data with your own.

### 1. Install

For a new app, create one first. In an existing Svelte app, skip this step:

```sh
npm create vite@latest my-graph -- --template svelte-ts
cd my-graph
```

Then install two packages:

```sh
npm install @graphspotlight/svelte @graphspotlight/layouts
```

[Open this starter in StackBlitz](https://stackblitz.com/github/kwitosse/graphspotlight/tree/main/examples/starters/svelte)
to try it without installing anything.

To start a new app that already contains the graph from this page, run this instead of
the steps above and below:

```sh
npm create graphspotlight@latest my-graph -- --template svelte
```

### 2. Draw the graph

These two files are the whole example. In a new app, replace
`src/App.svelte` and add `src/graph.ts`.

`src/App.svelte`:

```svelte
<script lang="ts">
  import { Graph } from '@graphspotlight/svelte'
  import { createHierarchicalLayout } from '@graphspotlight/layouts'
  import { describe, graph } from './graph'

  // The layout runs again only when its options change.
  const layout = createHierarchicalLayout({ nodeSpacing: 100 })
  let details = $state(describe([]))
</script>

<!-- The graph fills its parent. Without a height it stays blank. -->
<div style="height: 70vh">
  <Graph
    {graph}
    {layout}
    fitToViewOnLayout={{ padding: 32, extent: 'rendered' }}
    ariaLabel="Service map"
    onselectionChange={({ selectedNodeIds }) =>
      (details = describe(selectedNodeIds))}
  />
</div>
<p aria-live="polite">{details}</p>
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

Run `npm run dev` and click a service. The text below the graph names the services
it calls.

Keep the graph object and the layout outside of values that change. A new graph
object loads the data and arranges the nodes again.
