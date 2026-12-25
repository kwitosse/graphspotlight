---
title: Use GraphSpotlight in SvelteKit
description: Draw an interactive network graph in a SvelteKit route with server rendering. Load the data on the server and draw it in the browser.
---

# GraphSpotlight in SvelteKit

Use the Svelte component directly in a route. It needs no check for `browser` and
no dynamic import. The server sends an empty, labelled graph area, and the
browser draws the graph into it.

## 1. Install

```sh
npm install @graphspotlight/svelte @graphspotlight/layouts
```

## 2. Draw the graph

`src/routes/+page.server.ts` loads the data. Replace it with your own query:

```ts
export const load = () => ({
  graph: {
    nodes: [
      { id: 'web', label: 'Web shop' },
      { id: 'orders', label: 'Orders' },
      { id: 'database', label: 'Database' }
    ],
    edges: [
      { id: 'a', source: 'web', target: 'orders', directed: true },
      { id: 'b', source: 'orders', target: 'database', directed: true }
    ]
  }
})
```

`src/routes/+page.svelte` draws it:

```svelte
<script lang="ts">
  import { Graph, GraphControls, type GraphProps } from '@graphspotlight/svelte'
  import { createHierarchicalLayout } from '@graphspotlight/layouts'

  let { data } = $props()
  let selection = $state.raw<GraphProps['selection']>()
  const layout = createHierarchicalLayout({ nodeSpacing: 100 })
</script>

<div style="height: 480px">
  <Graph
    graph={data.graph}
    {layout}
    bind:selection
    fitToViewOnLayout={{ padding: 32, extent: 'rendered' }}
    ariaLabel="Service map"
  >
    <GraphControls />
  </Graph>
</div>
<p>Selected: {selection?.selectedNodeIds?.join(', ') || 'nothing'}</p>
```

## Good to know

- `Graph` fills its parent, so give the parent a height.
- To arrange a large graph in a worker, pass a function as `createLayout`. It
  runs only in the browser, and the component disposes the worker:

```svelte
<script lang="ts">
  import { Graph } from '@graphspotlight/svelte'
  import { createBrowserWorkerForceLayout } from '@graphspotlight/layouts/browser'

  let { data } = $props()
  const createLayout = () => createBrowserWorkerForceLayout({ seed: 1 })
</script>

<div style="height: 480px">
  <Graph graph={data.graph} {createLayout} />
</div>
```

[The Svelte guide](../concepts/svelte-angular.md) describes the properties and
events. Checked with SvelteKit 3.7 and Svelte 5.63 in development and production.
