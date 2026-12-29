---
title: Compare Two Versions of a Graph
description: See which nodes and edges were added, removed or changed between two graph snapshots, with position changes listed separately.
---

# Compare source revisions

Compare two snapshots to see added, removed and changed items. Position changes
are reported separately.

To show the differences to people, with marks in the graph, a list and a switch between
both versions, use [`GraphChanges`](../guides/explore.md#changes-between-two-versions).
The function on this page is for your own code.

Retain two source snapshots and compare them without mutating either graph:

```ts
import { compareGraphSnapshots, createGraphStore } from '@graphspotlight/core'

const before = createGraphStore({
  nodes: [{ id: 'service', label: 'API', position: { x: 0, y: 0 } }]
}).snapshot()
const after = createGraphStore({
  nodes: [{ id: 'service', label: 'API', position: { x: 80, y: 0 } }]
}).snapshot()
const changes = compareGraphSnapshots(before, after)
// changes.nodeIds.unchanged: ['service']
// changes.movedNodeIds: ['service']
```

The report distinguishes added, removed, changed and unchanged semantic items.
Node positions have a separate `positionChanged` flag and `movedNodeIds` list:
layout changes do not imply business changes. Changed field names explain labels,
data, attributes, edge endpoints and direction. Source records remain available
in each entry's `before` and `after`; new entries have only `after`, removed ones
only `before`. Report arrays and entries are frozen. Removed items should be
inspected against the old revision rather than inserted into the current graph.

IDs follow core string normalization, including numeric/string aliases and empty
strings. Edges require explicit stable IDs. Generated IDs can depend on input
order and are rejected. Array order, bounds, layout bookkeeping and local runtime
version counters are not semantic changes. Applications own external revision
labels and persistence; this API supplies neither history storage nor patches.

Application data defaults to identity equality (`Object.is`). Use
`equalNodeData` / `equalEdgeData` when separately loaded business objects need
application-specific value equality. Attributes are compared structurally,
independent of object-key order. Callback exceptions propagate. Callbacks must
not mutate revisions; their work remains application-owned.

Snapshots retain arbitrary application data references. Keep historical data
immutable or save independent serialized copies with your data-interchange
policy. In-place edits of shared objects cannot reconstruct their old contents.

`maxItems` bounds the combined node/edge records across both inputs (default
100,000; hard limit 1,000,000). `maxAttributeVisits` bounds shared attribute
validation and comparison (same defaults/limits). Limits must be positive
integers. Invalid source structure, cycles, unstable edge identity or exhausted
budgets throw explicitly; no incomplete report is presented as a full diff.

[Open the source revision example](/vanilla/version-comparison/index.html).
