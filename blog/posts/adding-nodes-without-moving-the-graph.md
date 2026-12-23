---
title: How to add nodes to a graph without moving everything else
description: A full layout after a data refresh moves every node. How to place only the new ones, what that costs, and when to rearrange anyway.
date: 2026-12-23
topic: Layouts
cover: /blog/media/adding-nodes-without-moving-the-graph/cover.webp
coverAlt: The same service map after two updates. With a full layout, all 12 services left their old positions. With local placement, none moved and the two new services sit next to Payments.
---

You have a service map open. You have found Payments, you know Orders is to its left, and you are following the edge between them. Then the data refreshes, two new services appear, and every node jumps. The new picture may be perfectly good. You still have to start reading again.

This happens when a changed graph is treated as a new graph: merge the data, run the layout, draw. For a first render that is right. For someone who is already looking, the positions are part of what they know.

Here is the difference on a small made-up service map. Press the button and watch the green edge.

```demo
{ "src": "/blog/demos/stable-update/index.html", "title": "The same update with a full layout and with local placement.", "height": 520, "phoneHeight": 800 }
```

## What a full layout does to an existing picture

The map has 12 services with 12 calls between them, arranged by a force layout. Then Payments gets two new dependencies, Fraud and Ledger. The examples use GraphSpotlight, the TypeScript library this blog belongs to. This is the setup:

```js [setup.js]
import { reconcileGraph } from '@graphspotlight/core'
import {
  createGraphEngine,
  createLayoutUpdateController
} from '@graphspotlight/engine'
import { createForceLayout } from '@graphspotlight/layouts'

const calls = [
  ['Web', 'Gateway'],
  ['Mobile', 'Gateway'],
  ['Gateway', 'Auth'],
  ['Gateway', 'Orders'],
  ['Gateway', 'Catalog'],
  ['Gateway', 'Search'],
  ['Orders', 'Inventory'],
  ['Orders', 'Payments'],
  ['Orders', 'Notify'],
  ['Orders', 'Orders DB'],
  ['Inventory', 'Stock DB'],
  ['Catalog', 'Search']
]

const toGraph = (calls) => ({
  nodes: [...new Set(calls.flat())].map((id) => ({ id, label: id })),
  edges: calls.map(([source, target]) => ({
    id: `${source}->${target}`,
    source,
    target
  }))
})

const before = toGraph(calls)
const after = toGraph([...calls, ['Payments', 'Fraud'], ['Payments', 'Ledger']])

const engine = createGraphEngine({
  graph: before,
  layout: createForceLayout({ spacing: 'labels' })
})
```

In a page you would also pass a renderer and mount the engine. The positions are the same without them. After the first layout, this is the obvious way to bring in the new data:

```js [full-layout.js]
reconcileGraph(engine.store, after)
await engine.runLayout({ fitToView: false })
```

`reconcileGraph` merges by ID, so existing nodes keep their positions. The second line then replaces those positions. All 12 existing nodes moved, by up to 58 graph units. With the graph fitted to an 800 by 600 view, that is about 126 pixels. The layout did its job. It was asked to arrange 14 nodes, and nothing told it that 12 of them were already placed.

The size of the jump is also hard to predict. We listed the same calls in 200 different orders and repeated the update. Every node moved every time, and the largest move ranged from 36 to 242 units.

## Place only what is new

The alternative is to treat the old positions as fixed and solve only for the new nodes:

```js [local-placement.js]
const updates = createLayoutUpdateController(engine, { mode: 'manual' })
const { addedNodeIds } = reconcileGraph(engine.store, after)

const result = await updates.request({
  addedNodeIds,
  anchorNodeId: 'Payments',
  kind: 'local'
}).finished
```

The merge reports which IDs are new. The controller places those near the anchor and leaves the rest alone. `result.status` tells you whether that worked: `applied` here, `conflict` or `limited` when it could not place them. None of the 12 existing nodes moved in any of the 200 runs, and the camera stayed where it was.

You don't need this library for the idea. Any layout that supports pinned nodes can do a version of it: pin what is on screen, start the new nodes next to a neighbor, and run a few iterations.

## The same thing in React

The `Graph` component runs a full layout and fits the view again when its `graph` prop changes. One prop changes that:

```tsx [ServiceMap.tsx]
import { Graph } from '@graphspotlight/react'
import type { RawGraph } from '@graphspotlight/react'

export function ServiceMap({ data }: { data: RawGraph }) {
  return (
    <Graph
      graph={data}
      graphUpdatePolicy="preserve"
      ariaLabel="Service dependencies"
      style={{ width: '100%', height: 480 }}
    />
  )
}
```

The first data is still arranged and fitted. After that, existing nodes, the selection and the camera stay as they are, and new nodes appear next to their neighbors. If your data carries its own coordinates, those win. Passing a different `layout` still runs a full layout.

## What you give up

Local placement keeps the reader oriented. It does not keep the drawing optimal.

- **New nodes take the space that is left.** In a crowded area they can end up close to edges they have nothing to do with.
- **New nodes can land off screen.** The camera does not follow them. In 91 of our 200 runs, at least one new service ended up outside a view that had been fitted to the old graph. Say that something was added and offer a "show new" button, so the reader decides when the camera moves.
- **It adds up.** After many updates, the arrangement reflects the history of the data more than its structure.
- **It has limits.** This controller accepts at most 2,000 nodes and 6,000 edges, and places up to 256 nodes per request.

These numbers come from one small synthetic graph, so try it with a graph shaped like yours.

## Which one to use

| Situation                                 | Update                                              |
| ----------------------------------------- | --------------------------------------------------- |
| First render, or a different dataset      | Full layout                                         |
| Someone is reading and a few nodes arrive | Place only the new nodes                            |
| The reader presses "tidy up"              | Full layout, animated so the change can be followed |
| Most of the graph has changed             | Full layout, and say that the view was rearranged   |

The decision belongs to the application, because only the application knows whether someone is in the middle of reading.

## Positions are not the only thing to keep

Selection should survive an update as long as the selected item still exists. If it was deleted, clear the selection and the detail panel together, so the panel does not describe something that is gone. The [reconciliation guide](/docs/concepts/data-reconciliation.html) has a recipe for this.

Canvas adds one more duty. Screen readers cannot see individual nodes on a canvas, so a change that is obvious on screen is silent for them. Put a list of nodes and connections next to the graph and announce what was added. GraphSpotlight has an [optional HTML list](/docs/concepts/graph-companion.html) for this. It is tested automatically in Chromium and has not been checked with real screen readers, so test it with yours.

## Try it

GraphSpotlight is MIT-licensed and in public alpha, so APIs can change. For React, run `npm install @graphspotlight/react` and follow the [React starter](/docs/getting-started/react.html). The [layout update guide](/docs/concepts/layout-updates.html) covers the controller, including how to let selected old nodes move.

_Drafted with AI assistance. The code samples and numbers were run before publishing._
