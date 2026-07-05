# Core Package

Package name: `@graphora/core`

Responsibility: graph data model types, raw graph validation, normalization, read selectors, snapshots, mutations, and the future event foundation.

## Creating A Store

```ts
import { createGraphStore } from '@graphora/core'

const store = createGraphStore({
  nodes: [{ id: 'a' }, { id: 'b' }],
  edges: [{ source: 'a', target: 'b' }]
})
```

`createGraphStore(graph)` returns a `GraphStore`. You can also instantiate `new GraphStore(graph)` directly. A store created without graph data starts at version `0`; a successfully loaded graph starts at version `1`.

## Raw Graph Rules

- Node and explicit edge IDs may be strings or finite numbers.
- Internal lookup keys use `String(id)`, so `1` and `"1"` collide.
- `edges` is optional and defaults to an empty array.
- Edge `directed` defaults to `true`.
- Edges without IDs receive deterministic generated IDs using the reserved `__edge:` prefix.
- Self-loops and parallel edges are valid.
- Invalid graph loading throws `GraphError` with collected `GraphIssue` entries.

## Read Selectors

The current implementation supports:

- `getNode(id)`
- `getEdge(id)`
- `getNodes()`
- `getEdges()`
- `getOutgoingEdges(nodeId)`
- `getIncomingEdges(nodeId)`
- `getIncidentEdges(nodeId)`
- `getNeighbors(nodeId, direction?)`
- `getEdgesBetween(sourceId, targetId, options?)`
- `getBounds()`
- `getVersion()`
- `snapshot()`

Selector arrays are deterministic and read-only from the consumer perspective. Unknown IDs return `undefined` or empty arrays instead of throwing.

## Mutations

The store supports strict graph mutations:

- `loadGraph(graph)`
- `clear()`
- `addNode(node)`
- `addEdge(edge)`
- `removeNode(id)`
- `removeEdge(id)`
- `updateNodeData(id, data)`
- `updateEdgeData(id, data)`
- `updateNodeAttributes(id, attributes, mode?)`
- `updateEdgeAttributes(id, attributes, mode?)`
- `updateNodePosition(id, position)`

Successful mutations return `{ ok: true, version }` and increment the graph version exactly once. Invalid mutations throw `GraphError`; selectors stay forgiving.

Removing a node also removes every connected edge by default, including incoming edges, outgoing edges, self-loops, and parallel edges. Remaining nodes and edges are reindexed in deterministic order, adjacency indices are rebuilt, and bounds are recomputed.

## Current Boundary

This package currently implements raw graph normalization, read access, and scoped graph mutations. Event subscriptions, renderer behavior, layouts, interactions, ports, handles, grouping, filtering, and GraphML are deferred to later tasks.
