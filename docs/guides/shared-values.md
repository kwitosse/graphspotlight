---
title: Show Shared Addresses, Phones or Tags as Graph Nodes
description: 'Turn a value that several nodes share into a node, merge such nodes back into the data, or hide nodes and connect their neighbors directly.'
---

# Show shared values as nodes

Two customers with the same address have something in common, but the address is
only a field of their records. Turn it into a node and you see at once who
belongs together. The other way round, nodes that only clutter the picture can go
into the data of their neighbors, or hide while a direct edge takes their place.

<a href="../../storybook/?path=/story/react-building-blocks--shared-values" target="_self">Try
all three in Storybook</a>.

| You want to                                        | Use                                     |
| -------------------------------------------------- | --------------------------------------- |
| make a node for each address, phone number or tag  | `connectSharedValues`                   |
| put nodes of one kind into the data of their hosts | `mergeNeighbors`                        |
| hide nodes and still see what they connect         | `viewFilters` and `bridgeHiddenNodes()` |
| draw several nodes as one that opens and closes    | [groups](../concepts/nested-groups.md)  |

## Turn a value into a node

`nodeValue` returns the value of a node, a list of values, or nothing:

```tsx
import { connectSharedValues, type RawGraph } from '@graphspotlight/core'
import { Graph } from '@graphspotlight/react'
import { useMemo, useState } from 'react'

interface Customer {
  readonly address?: string
}

function Customers({ customers }: { customers: RawGraph<Customer> }) {
  const [addresses, setAddresses] = useState(true)
  const graph = useMemo(
    () =>
      addresses
        ? connectSharedValues(customers, {
            id: 'address',
            nodeValue: (node) => node.data?.address
          })
        : customers,
    [customers, addresses]
  )
  return (
    <>
      <Graph graph={graph} style={{ height: 480 }} />
      <button type="button" onClick={() => setAddresses(!addresses)}>
        Shared addresses
      </button>
    </>
  )
}
```

`customers` stays as it is, and the function returns a new graph. To turn the
addresses off, pass `customers` again. In Vue, Svelte and Angular, pass the result
to the same `graph` input. With an engine, call `engine.loadGraph(result)`.

- **Used once:** a value that only one node has makes no node. `minNodes: 1` adds
  these too, and `minNodes: 3` keeps only values with three nodes or more.
- **Same value:** values with the same text are the same, so `22` and `'22'` meet.
  Capital letters and spaces count. Clean the text in `nodeValue` if they should
  not, for example with `trim()` and `toLowerCase()`.
- **No value:** `undefined`, `null`, `NaN` and empty texts are left out.
- **Several kinds:** call the function again on its result with another `id`, for
  example for phone numbers.

`node` and `edge` set the fields of the new nodes and edges. `getSharedValue` tells
what a node stands for, for example in a style rule:

```tsx
import { connectSharedValues, getSharedValue } from '@graphspotlight/core'
import type { GraphStyleRules } from '@graphspotlight/react'

const customers = {
  nodes: [
    { id: 'ada', label: 'Ada', data: { address: 'Mill Lane 4' } },
    { id: 'ben', label: 'Ben', data: { address: 'Mill Lane 4' } }
  ]
}
const withAddresses = connectSharedValues(customers, {
  id: 'address',
  nodeValue: (node) => node.data?.address,
  node: (address, nodes) => ({ label: `${address} (${nodes.length})` }),
  edge: () => ({ label: 'lives at' })
})

const styleRules: GraphStyleRules = {
  nodes: [
    {
      id: 'addresses',
      when: (node) => getSharedValue(node) !== undefined,
      appearance: (node) => ({
        node: {
          shape: 'square',
          fill: '#d97706',
          radius: 5 + 2 * getSharedValue(node)!.count
        }
      })
    }
  ]
}
```

The new nodes are ordinary nodes. Search, filters, groups, the list for screen
readers and exports treat them like yours. Their IDs depend only on the `id`, the
value and the node, so a [saved view](../concepts/saved-views.md) with a selected or
grouped address still fits after a reload. `sharedValueNodeId('address', 'Mill Lane 4')`
returns such an ID. Restore the view after you turned the values into nodes.

By default, `Graph` arranges the new graph, because it has other nodes. With `graphUpdatePolicy="preserve"`,
your nodes keep their places and the new ones find a spot near them.

## Merge nodes into their neighbors

Data from a graph database often has a node for every address or tag.
`mergeNeighbors` takes them out and hands them to the nodes next to them:

```ts
import { mergeNeighbors } from '@graphspotlight/core'

const merged = mergeNeighbors(graph, {
  nodes: (node) => node.data?.kind === 'address',
  merge: (person, neighbors) => ({
    data: {
      ...person.data,
      addresses: neighbors.map(({ node }) => node.label)
    }
  })
})
```

`nodes` picks the nodes that go away. `merge` returns the fields that change on a
neighbor that takes them in. Each entry of `neighbors` has the `node` and the
`edges` that led to it. `into` limits which neighbors take part:
`into: (node) => node.data?.kind === 'person'`.

A node without a neighbor to go to stays, so nothing disappears unnoticed. All
edges of a merged node go away with it. The given graph stays as it is here too.

To undo `connectSharedValues`, you do not need this. Pass your own graph again.

## Hide nodes and connect their neighbors

A filter takes nodes away, and their edges with them. `bridgeHiddenNodes()` draws an
edge between visible nodes that are connected through hidden ones:

```tsx
import { bridgeHiddenNodes, Graph } from '@graphspotlight/react'

const withoutAddresses = [
  {
    id: 'no-addresses',
    kind: 'node-filter' as const,
    predicate: (node: Parameters<typeof getSharedValue>[0]) =>
      getSharedValue(node) === undefined
  }
]

function DirectConnections() {
  return (
    <Graph
      graph={withAddresses}
      viewFilters={withoutAddresses}
      viewProjection={bridgeHiddenNodes()}
      style={{ height: 480 }}
    />
  )
}
```

The edges follow every change of the filters, the hidden items and the data. Where
no node is hidden, nothing changes, so the prop can stay. With an engine, call
`engine.setViewProjection(bridgeHiddenNodes())`, and `setViewProjection(undefined)` to
turn it off.

- A path goes through at most four edges. `bridgeHiddenNodes({ maxHops: 2 })` allows
  only one hidden node between two visible ones.
- An edge has a direction if at least one edge of its path has one.
- Nodes outside the time of a [timeline](./timeline.md) or outside a
  [neighborhood](./explore.md#focus-on-a-neighborhood) are not there, so no edge
  goes through them. The same holds for edges that a filter hides.
- A hidden node with 100 neighbors gives 4,950 edges. The limit is 5,000 new edges.
  `engine.viewSnapshot().projectionReport?.complete` is `false` when it was reached.
  Group such nodes instead.
- It works up to 20,000 nodes and 100,000 edges, and not together with
  [`edgeAggregation`](../concepts/reusable-exploration.md).

To allow only certain nodes and edges, name them. See
[relationships through hidden nodes](../concepts/reusable-exploration.md#relationships-through-hidden-nodes).
