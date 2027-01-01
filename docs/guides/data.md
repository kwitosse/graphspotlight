---
title: Load Graph Data From JSON or Records
description: Turn records, trees or adjacency lists into nodes and edges, load and validate saved JSON, and update a graph that is already on screen.
---

# Load your own data

Turn your records into nodes and edges, load saved JSON and update a running
view. Use this once the starter graph works and you want your own data in it.

Start from the [JavaScript / TypeScript](../getting-started/vanilla.html) or
[React](../getting-started/react.html) tutorial. Replace its sample graph with
your nodes and edges; the renderer and layout can stay the same.

[Open the data roundtrip demo](../../vanilla/data-roundtrip/index.html) to try
mapping business records, editing saved JSON and reloading a graph.
For data owned by another graph instance, see
[how to pull an explicit Graphology snapshot](../concepts/data-reconciliation.html#explicit-graphology-adoption).
Moving an app from Graphology? Follow the
[Graphology migration guide](../migrations/graphology.md).

## Describe nodes and connections

Each node needs a unique string `id`. An edge's `source` and `target` must
reference existing node IDs. Give edges explicit IDs when you will update or
select them later. Labels are display text and can change independently of IDs.

```ts
const graph = {
  nodes: [
    { id: 'gateway', label: 'Gateway' },
    { id: 'orders', label: 'Orders' },
    { id: 'database', label: 'Database' },
    { id: 'payments', label: 'Payments' }
  ],
  edges: [
    { id: 'go', source: 'gateway', target: 'orders', directed: true },
    { id: 'od', source: 'orders', target: 'database', directed: true },
    { id: 'op', source: 'orders', target: 'payments', directed: true }
  ]
}
```

A node can also have a `type`, which gives it a color, and a `color` and `size` of its
own. See [color nodes by data](./common-tasks.md#color-nodes-by-data).

In the vanilla tutorial, use this value as the engine's `graph` option. In
React, replace the top-level `graph` constant. Save: the circular layout now
shows four nodes and three connections, including Orders → Payments.

## Map business records

Keep application field names in your data and map them at the boundary:

```ts
import { createRawGraphFromRecords } from '@graphspotlight/core'

const graph = createRawGraphFromRecords({
  nodes: [
    { key: 'orders', name: 'Orders', team: 'commerce' },
    { key: 'payments', name: 'Payments', team: 'billing' }
  ],
  edges: [{ from: 'orders', to: 'payments' }],
  node: {
    id: (service) => service.key,
    label: (service) => service.name,
    data: (service) => service
  },
  edge: {
    source: (dependency) => dependency.from,
    target: (dependency) => dependency.to
  }
})
```

This produces two nodes connected by one edge. `data` keeps your original
record available for detail panels; it does not automatically style nodes.
Use [data-driven styles](./styling.html) to show categories with color.

## Convert a tree or an adjacency list

<a href="/storybook/?path=/story/structured-records--inspect-inputs" target="_self">Run and copy the structured records recipe</a>.
Use `recordsFromTree(roots, groups)` for parent-to-child links or
`recordsFromAdjacency(rows, groups)` for neighbors recorded on each source row.
The example returns a validated `RawGraph`, nested engine view grouping and a
lookup of fixed port sides keyed by edge ID.

```ts
import { createGraphEngine } from '@graphspotlight/engine'
import { createObstacleRouter } from '@graphspotlight/layouts'
import { recordsFromTree } from './structured-records'

const { graph, grouping, portSides } = recordsFromTree(
  [
    {
      id: 'gateway',
      ports: [{ id: 'send', side: 'right' }],
      children: [
        {
          id: 'worker',
          ports: [{ id: 'receive', side: 'left' }],
          fromParent: { sourcePort: 'send', targetPort: 'receive' }
        }
      ]
    }
  ],
  [{ id: 'platform', nodeIds: ['gateway'], groups: [{ nodeIds: ['worker'] }] }]
)
const engine = createGraphEngine({ graph, viewGroups: grouping })
const router = createObstacleRouter({
  portSides: (edgeId) => portSides.get(String(edgeId))
})
```

- **Identity.** Explicit IDs are kept as strings. Identical input in the same
  order produces identical records and snapshots. Generated IDs start with
  `~record/` and encode one-based positions, such as `~record/node/1/2`.
  Use explicit IDs for identities that must survive reordering. The recipe
  rejects repeated explicit IDs within each entity type and reserves the
  generated prefix. Source node and edge IDs must also start with a character
  other than `[`. This reserves the array-shaped ID space for synthetic group
  nodes and edges, including edges created only when a group is collapsed.
- **Input shape.** Tree records accept `children` and `fromParent`. Adjacency
  rows accept `neighbors`. The types exclude the other shape's fields, and the
  converters report any such field at its input path before producing a graph.
- **Connections.** Each child or adjacency entry creates one edge, directed
  by default. Use `directed: false` for an undirected edge. Reciprocal and
  parallel adjacency entries remain separate. Adjacency cycles and self-links
  are valid. Tree and group objects must form forests. A repeated object or
  ancestor produces a field-specific error.
- **Groups and ports.** Nest `groups` to infer `parentId`. List each node in at
  most one direct group. Declare each port on its own endpoint. A named port
  that is absent produces an error. An omitted port leaves that end automatic.
  Port names stay in graph attributes. Pass the side lookup to the
  [obstacle router](../concepts/obstacle-routing.html#fixed-ports-on-measured-rectangles)
  when the application supplies measured geometry and runs routing. The lookup
  keys are source edge IDs. Synthetic edges created by collapsing groups use
  automatic ports unless the application assigns sides for them.
- **Bounds.** The example takes typed host records and reports the first error
  with its code and position. It accepts up to 500 nodes, 1,000 edges, 100 groups,
  16 nesting levels, 16 ports per node, 128 characters per explicit ID and
  160 per label. Build the result before replacing application state.

This recipe prepares host data for the engine. Portable groups and named ports
in GraphML belong to the [GraphML exchange profile](./graphml-exchange.html).

## Load and validate saved JSON

```ts
import { parseRawGraphJson } from '@graphspotlight/core'

const graph = parseRawGraphJson(jsonText)
```

`jsonText` must contain GraphSpotlight's raw graph shape. Parse before replacing the
current view, catch validation errors in your application, and show them near
the input. The data roundtrip demo keeps the last valid graph when JSON is
invalid. Fetching remote data, authentication and loading UI belong to your
application.

## Update an existing view

For React, keep graph identity stable until data changes and use
[`graphUpdatePolicy="preserve"`](../getting-started/react-payments.html#data-that-changes-during-rendering)
when filters should retain positions. For direct engine updates, see
[graph mutations and batches](../concepts/graph-data.html).

The [core API reference](../api/reference/modules/_graphspotlight_core.html) documents
`RawGraph`, `createRawGraphFromRecords` and `parseRawGraphJson`.
