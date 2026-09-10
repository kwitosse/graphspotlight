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
- Optional labels, directed flags, positions, and recursive attributes are
  validated alongside IDs and endpoints.

## JSON And Snapshots

`RawGraph` is also the save/reload boundary. `parseRawGraphJson` parses and
validates JSON. `serializeRawGraph` validates input and refuses opaque data
that JSON would lose or coerce, such as functions, bigint, dates, class
instances, non-finite numbers, accessors, custom `toJSON`, and cycles.

Use `snapshotToRawGraph(store.snapshot())` before saving runtime state. The
conversion preserves every edge ID, including generated IDs, and copies raw
structural containers while retaining opaque `data` references. Positioned
nodes keep finite coordinates; nodes with a `null` runtime position omit the
raw `position` field.

```ts
import {
  createGraphStore,
  parseRawGraphJson,
  serializeRawGraph,
  snapshotToRawGraph
} from '@graphora/core'

const saved = serializeRawGraph(snapshotToRawGraph(store.snapshot()), {
  space: 2
})
const reloaded = createGraphStore(parseRawGraphJson(saved))
```

## Business Records

`createRawGraphFromRecords` is a one-call mapper rather than a second graph
model. Supply node records and explicit accessors; add edge records with
source/target accessors when needed. Accessors may return labels, data,
attributes, positions, edge IDs, and directed flags. The mapper preserves
returned data references, does not mutate the records, and validates the final
`RawGraph`.

The data-roundtrip vanilla example maps service and dependency records, assigns
generated edge IDs through normalization, saves JSON, and reloads it into a new
engine.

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

Core owns data normalization, graph identity, JSON interchange, record mapping,
mutation semantics, snapshots, events, and bounds. Rendering, layouts,
interactions, React bindings, schema migration, remote loading, non-JSON
formats, batch mutations, undo/redo, filtering, grouping, and GraphML are
outside the current core package.

Runnable examples live under `examples/vanilla/` and use this data shape through
`createGraphEngine`.
