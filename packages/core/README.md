# Core Package

Package name: `@graphora/core`

Responsibility: graph data model types, raw graph validation, normalization, read selectors, snapshots, mutations, and graph events.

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

`updateNodePositions(updates)` is a narrow atomic operation for layout result
application. It validates all IDs and finite points before mutation, rejects
duplicate IDs, rebuilds state once, increments the version once, then emits one
`node:positions-updated` summary and one `graph:changed` event with reason
`position:update`. Empty input is a no-op. `updateNodePosition` keeps its
existing one-node behavior and granular event.

Removing a node also removes every connected edge by default, including incoming edges, outgoing edges, self-loops, and parallel edges. Remaining nodes and edges are reindexed in deterministic order, adjacency indices are rebuilt, and bounds are recomputed.

## Events

`GraphStore` implements a small synchronous typed event target:

```ts
const unsubscribeNodeAdded = store.on('node:added', (event) => {
  console.log(event.nodeId, event.version)
})

const unsubscribeAll = store.onAny((event) => {
  console.log(event.type, event.version)
})

unsubscribeNodeAdded()
unsubscribeAll()
```

Supported event types:

- `graph:loaded`
- `graph:cleared`
- `node:added`
- `node:removed`
- `node:updated`
- `edge:added`
- `edge:removed`
- `edge:updated`
- `node:position-updated`
- `graph:changed`

Every successful mutation emits its granular event or events first, then one aggregate `graph:changed` event with the same final graph version. `graph:changed.reason` is one of `load`, `clear`, `node:add`, `node:remove`, `node:update`, `edge:add`, `edge:remove`, `edge:update`, or `position:update`.

`removeNode(id)` emits one `edge:removed` event for each connected edge in current edge order, then `node:removed`, then one `graph:changed`. Removal events include IDs and normalized keys captured before removal. Add and update events include the current frozen runtime record where it still exists.

Invalid mutations throw `GraphError` before state changes, version increments, or event emission. Unsubscribe functions are safe to call more than once, and events are dispatched synchronously without timers, promises, DOM `EventTarget`, or external emitter dependencies.

## Current Boundary

This package currently implements raw graph normalization, read access, scoped graph mutations, atomic multi-node position updates, snapshots, and graph event subscriptions. Renderer behavior, layouts, interactions, ports, handles, grouping, filtering, general batch mutations, runtime collections, undo/redo, async event queues, DOM `EventTarget` integration, and GraphML are deferred to later tasks.
