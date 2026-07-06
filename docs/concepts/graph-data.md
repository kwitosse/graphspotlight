# Graph Data

Graphora starts with plain graph data and normalizes it into a `GraphStore`.
The core package is framework-agnostic; it does not know about Canvas, React,
DOM events, or layout algorithms.

```ts
import { createGraphStore } from '@graphora/core'

const store = createGraphStore({
  nodes: [
    { id: 'api', label: 'API' },
    { id: 'db', label: 'Database' }
  ],
  edges: [{ id: 'api-db', source: 'api', target: 'db' }]
})
```

## Raw Graph Rules

- Node IDs and explicit edge IDs can be strings or finite numbers.
- Internal lookup keys use `String(id)`, so `1` and `"1"` collide.
- `edges` is optional and defaults to an empty array.
- Edges default to `directed: true`.
- Edges without IDs receive deterministic generated IDs with the reserved
  `__edge:` prefix.
- Self-loops and parallel edges are allowed.
- Invalid graph loading throws `GraphError` with collected `GraphIssue` values.

## Store Capabilities

`GraphStore` exposes deterministic read selectors such as `getNode`,
`getEdge`, `getNodes`, `getEdges`, adjacency selectors, `getBounds`,
`getVersion`, and `snapshot`.

Mutations are strict and versioned:

- `loadGraph`
- `clear`
- `addNode`
- `addEdge`
- `removeNode`
- `removeEdge`
- `updateNodeData`
- `updateEdgeData`
- `updateNodeAttributes`
- `updateEdgeAttributes`
- `updateNodePosition`

Successful mutations return `{ ok: true, version }`, increment the version once,
emit granular events, then emit one `graph:changed` event. Invalid mutations
throw before state changes or events.

## Current Boundary

Core owns data normalization, graph identity, mutation semantics, snapshots,
events, and bounds. Rendering, layouts, interactions, React bindings,
serialization, batch mutations, undo/redo, filtering, grouping, and GraphML are
outside the current core package.

Runnable examples live under `examples/vanilla/` and use this data shape through
`createGraphEngine`.
