---
title: Show Live Data in a Graph
description: 'Add logs, traces or agent steps to a graph many times per second: the fastest way in React, Vue, Svelte, Angular and with an engine.'
---

# Show live data

Logs, traces and agents add a few nodes many times per second. This page shows
how to keep the graph calm and quick while they arrive. For a few updates per
minute, [loading more data](./common-tasks.md#load-more-data-without-moving-the-graph)
is all you need.

## Three rules

1. **Update once per frame at most.** Collect the messages that arrive in between.
   People cannot see more, and each update costs about the same for one node as for
   five.
2. **Keep the objects of unchanged items.** Pass the same `data` object again, not a
   copy. A new object counts as a change, so the graph reads and draws that node
   again.
3. **Give new nodes a `position` if you know it.** Otherwise the graph searches a
   free spot next to a neighbor. With thousands of nodes, that adds about two
   thirds to the time of an update.

## React

Create a new array with the old items and the new ones. `graphUpdatePolicy="preserve"`
keeps all known nodes where they are:

```tsx
import { useEffect, useState } from 'react'
import { Graph, type GraphProps } from '@graphspotlight/react'

type GraphData = NonNullable<GraphProps['graph']>
interface Message {
  readonly nodes: GraphData['nodes']
  readonly edges: NonNullable<GraphData['edges']>
}

export function LiveGraph({ url }: { url: string }) {
  const [graph, setGraph] = useState<Message>({ nodes: [], edges: [] })

  useEffect(() => {
    const socket = new WebSocket(url)
    let waiting: Message[] = []
    let frame = 0
    socket.onmessage = ({ data }) => {
      waiting.push(JSON.parse(data) as Message)
      frame ||= requestAnimationFrame(() => {
        const messages = waiting
        waiting = []
        frame = 0
        setGraph(({ nodes, edges }) => ({
          nodes: [...nodes, ...messages.flatMap((message) => message.nodes)],
          edges: [...edges, ...messages.flatMap((message) => message.edges)]
        }))
      })
    }
    return () => {
      cancelAnimationFrame(frame)
      socket.close()
    }
  }, [url])

  return (
    <Graph
      graph={graph}
      graphUpdatePolicy="preserve"
      followNewNodes
      style={{ height: 600 }}
    />
  )
}
```

[`followNewNodes`](./common-tasks.md#follow-live-data-with-the-camera) moves the
camera only when a new node is out of view, and stops when a person moves it.

## Vue, Svelte and Angular

The same rules hold. Keep the graph in a state that is replaced as a whole, so that
the framework does not watch every node:

| Framework | State                                                | Component                                                                 |
| --------- | ---------------------------------------------------- | ------------------------------------------------------------------------- |
| Vue       | `const graph = shallowRef({ nodes: [], edges: [] })` | `<Graph :graph="graph" graph-update-policy="preserve" />`                 |
| Svelte    | `let graph = $state.raw({ nodes: [], edges: [] })`   | `<Graph {graph} graphUpdatePolicy="preserve" />`                          |
| Angular   | `graph = signal({ nodes: [], edges: [] })`           | `<graphspotlight-graph [graph]="graph()" graphUpdatePolicy="preserve" />` |

In Vue, `ref` instead of `shallowRef` wraps every node and edge in a proxy, which is
slow with thousands of them. In Svelte, the same is true for `$state` without `.raw`.

## Straight into the engine

With thousands of nodes, writing to the engine saves a few milliseconds more, because
nothing has to compare the old graph with the new one. Put everything from one frame
into one batch:

```ts
import type { GraphEngine } from '@graphspotlight/engine'

export function addCall(engine: GraphEngine, id: string, caller: string) {
  const at = engine.store.getNode(caller)?.position ?? { x: 0, y: 0 }
  engine.store.applyBatch([
    {
      type: 'add-node',
      node: { id, label: id, position: { x: at.x + 60, y: at.y + 20 } }
    },
    {
      type: 'add-edge',
      edge: { id: `${caller}-${id}`, source: caller, target: id }
    }
  ])
}
```

Use one way or the other. A component that gets a new `graph` later replaces what you
wrote into its engine.

## How fast it is

Script time per frame with 5,000 nodes and 10,000 edges, on a cloud computer without a
graphics card:

| One change per frame              | Engine | React |   Vue |
| --------------------------------- | -----: | ----: | ----: |
| Change one node                   |   4 ms |  7 ms |  4 ms |
| Add five nodes with a position    |  13 ms | 16 ms | 12 ms |
| Add five nodes without a position |  21 ms | 27 ms | 17 ms |

The browser counts a part of the work in Vue elsewhere, so in practice it is about as
fast as React.

With 50 new nodes per second for a minute and a pointer that moves all the time, no
input gets lost, no known node moves, and memory grows only by 3 to 5 KB for each new
node.

Only the parts of the picture that change are painted, and all other nodes keep their
place. Measure on the devices of your users, because painting depends on them.

## Show only the last minutes

A graph that only grows gets slow and hard to read at some point. Remove the oldest
nodes in the same update that adds new ones, so that memory stays the same. All
others keep their place:

```ts
import type { GraphEngine } from '@graphspotlight/engine'

type Batch = Parameters<GraphEngine['store']['applyBatch']>[0]

/** Adds what is new and removes the oldest nodes together with their edges. */
export function addAndForget(engine: GraphEngine, added: Batch, limit = 2000) {
  const { nodes } = engine.store.snapshot()
  const arrivals = added.filter(({ type }) => type === 'add-node').length
  const tooMany = Math.max(0, nodes.length + arrivals - limit)
  engine.store.applyBatch([
    ...nodes
      .slice(0, tooMany)
      .map(({ id }) => ({ type: 'remove-node' as const, id })),
    ...added
  ])
}
```

No edge in `added` may end at a node that leaves in the same update.

Removing costs more than adding, because the edges of the old nodes go as well, and
the picture below them has to be painted again. With 5,000 nodes and no graphics card,
replacing five nodes keeps the browser busy for about 65 ms if edges are short and
for about 190 ms if they cross the whole page. In such a graph, replace nodes a few
times per second instead of in every frame.

These cost more, because they still paint the whole picture:

- **Your own canvas drawings and layers, moving edges, and jumps where edges cross.**
- **Graphs with fewer than 1,000 edges.** They are small enough that it does not
  matter.

[Large graphs](./large-graphs.md) lists what else helps, such as groups and filters.
