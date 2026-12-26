---
title: Use GraphSpotlight in Astro
description: Add an interactive network graph to an Astro page as a React, Vue or Svelte island. Works with static output and server rendering.
---

# GraphSpotlight in Astro

Add the graph to a page as an island. The page is static HTML with an empty,
labelled graph area, and only the graph loads JavaScript.

## 1. Install

This example uses React. Astro adds the integration for you:

```sh
npx astro add react
npm install @graphspotlight/react @graphspotlight/layouts
```

## 2. Draw the graph

`src/components/ServiceMap.tsx`:

```tsx
import { useState } from 'react'
import {
  Graph,
  GraphControls,
  type GraphProps,
  type RawGraph
} from '@graphspotlight/react'
import { createHierarchicalLayout } from '@graphspotlight/layouts'

const layout = createHierarchicalLayout({ nodeSpacing: 100 })
const fit = { padding: 32, extent: 'rendered' } as const

export function ServiceMap({ graph }: { graph: RawGraph }) {
  const [selection, setSelection] = useState<GraphProps['selection']>({})
  return (
    <>
      <Graph
        graph={graph}
        layout={layout}
        fitToViewOnLayout={fit}
        selection={selection}
        onSelectionChange={setSelection}
        ariaLabel="Service map"
        style={{ height: 480 }}
      >
        <GraphControls />
      </Graph>
      <p>Selected: {selection?.selectedNodeIds?.join(', ') || 'nothing'}</p>
    </>
  )
}
```

`src/pages/index.astro` loads the data and passes it to the island:

```astro
---
import { ServiceMap } from '../components/ServiceMap'

const graph = {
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
---

<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>Service map</title>
  </head>
  <body>
    <ServiceMap graph={graph} client:visible />
  </body>
</html>
```

## Good to know

- The graph needs a `client:` directive. Without one, the page shows an empty area.
  `client:visible` loads the graph when people scroll to it, `client:load` right
  away.
- Pass only plain data to the island. Create layouts and callbacks inside it.
- With `<ClientRouter />`, add `transition:persist` to the island to keep the
  graph and its selection on the next page.
- For Vue or Svelte, run `npx astro add vue` or `npx astro add svelte` and install
  `@graphspotlight/vue` or `@graphspotlight/svelte`. The island then looks like
  the page in the [Nuxt](./nuxt.md) or [SvelteKit](./sveltekit.md) guide, with
  the graph as a property.

Checked with Astro 7.5 in development and with static output, with React, Vue and
Svelte islands.
