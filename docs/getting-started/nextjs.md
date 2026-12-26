---
title: Use GraphSpotlight in Next.js
description: Draw an interactive network graph in the Next.js App Router. Load the data on the server and pass it to a client component.
---

# GraphSpotlight in Next.js

Load your data in a server component and draw it in a client component. The
server sends the page with an empty, labelled graph area, and the browser draws
the graph into it.

## 1. Install

```sh
npm install @graphspotlight/react @graphspotlight/layouts
```

## 2. Draw the graph

`app/graph.ts` loads the data. Replace it with your own query:

```ts
import type { RawGraph } from '@graphspotlight/react'

export async function loadGraph(): Promise<RawGraph> {
  return {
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
}
```

`app/ServiceMap.tsx` is the client component:

```tsx
'use client'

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
        graphUpdatePolicy="preserve"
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

`app/page.tsx` stays a server component:

```tsx
import { Suspense } from 'react'
import { loadGraph } from './graph'
import { ServiceMap } from './ServiceMap'

async function Services() {
  return <ServiceMap graph={await loadGraph()} />
}

export default function Page() {
  return (
    <Suspense fallback={<p>Loading the graph</p>}>
      <Services />
    </Suspense>
  )
}
```

With `src/app`, put the files there instead.

## Good to know

- Pass only plain data from the server to the client component. Layouts and
  callbacks are functions, so create them in the client component.
- New Next.js projects turn on
  [Cache Components](https://nextjs.org/docs/app/api-reference/config/next-config-js/cacheComponents).
  Next.js then keeps a page in the background when people follow a link, and
  shows it again when they come back. `graphUpdatePolicy="preserve"` keeps the
  positions and the camera for that moment.
- In `0.1.0-alpha.5` and older, coming back to such a page fails with
  "GraphEngine has been destroyed" if the graph contains `GraphControls`. Install
  a newer version.
- For a large graph, [run the layout in a worker](./isolated-consumers.md#next-js-client-recipe).

Checked with Next.js 16.5 and React 19.3 in development and production, with
Turbopack and webpack.
