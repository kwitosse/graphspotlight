---
title: Search and Focus Nodes in a Graph
description: Add node search, focus and selection with accessible lists. The same behavior works in React and plain TypeScript.
---

# Search, focus and selection

Search, focus and select graph items with shared behavior and accessible lists.
Vanilla and React applications use the same behavior from the shared interactions
package.

Try the [accessible exploration example](/vanilla/exploration/). It also offers
[optional runtime diagnostics](./runtime-diagnostics.md).

`searchGraph(snapshot, query, options)` is pure: it searches source IDs, labels
and edge endpoints using all whitespace-separated terms, case-insensitively.
`nodeText` and `edgeText` include domain fields; `nodeFilter` and `edgeFilter`
limit matches. Pass a current snapshot each time. Neither search nor these
predicates mutate source data or install graph-view filters.

Pass `{ fuzzy: true }` to `searchGraph` or `createGraphExploration` to tolerate
a single insertion, deletion, substitution or adjacent transposition per
query term in explicit node and edge label words. The comparison uses lowercase
NFC text and Unicode code points. Every query term must match. Exact substring
results and canonically equivalent label matches rank ahead of one-edit matches.
Each tier preserves snapshot order, with nodes before edges. A blank query
returns all items allowed by the predicates in snapshot order.

Typo matching considers terms of 3–32 code points made of letters, numbers or
combining marks. Up to eight terms and 256 UTF-16 code units per query are
eligible. The fallback checks up to 1,000 nonempty explicit labels of at most
256 UTF-16 code units. Each term is checked once against the full search text
for each eligible item before the fallback. The fallback reuses those exact hits
and compares the remaining terms only with the explicit label. Results retain
their original node and edge IDs, including duplicate labels and parallel edges.
Items outside the label limits use the exact search, which stops at the first
missing term.

Try the <a href="/storybook/?path=/story/fuzzy-search--find-by-label" target="_self">keyboard recipe</a>
and copy its source to show the ranked results in a single list. The native
companion presents the order within separate node and edge lists.

For a vanilla Canvas graph, copy this subscription helper into your app. It
refreshes source and view changes immediately and reads selection and focus
after a frame. Hover and camera movement can repaint without repeating search.

<<< ../../examples/vanilla/exploration/src/subscribe-exploration-changes.ts

```ts
import {
  createGraphExploration,
  attachGraphCompanion
} from '@graphspotlight/interactions'
import { subscribeExplorationChanges } from './subscribe-exploration-changes.js'

const exploration = createGraphExploration(engine, {
  subscribe: (refresh) => subscribeExplorationChanges(engine, refresh)
})
const detach = attachGraphCompanion(companionElement, exploration)
// Before removing the component or destroying the engine:
detach()
exploration.destroy()
```

Alternatively render `exploration.getState()` with your own HTML or framework.
Subscribe to receive changed states, and call `setQuery`, `focus` and `select`
from application controls. React can subscribe with an effect and dispose that
subscription on unmount. The controller reads public snapshots and writes only
interaction state; it has no dependency on the engine or React package.

Hidden source matches remain listed and explain that filters or grouping hide
them. Activation is disabled for those items and while a filter error leaves the
view stale. Clearing a graph filter makes existing source matches available
again. Search text does not change the graph filter or move graph focus.
Custom predicates can close over application state; call `refresh()` after that
state changes.

Focusing an item does not select it. Selection checkboxes do not move logical
focus. Hidden selection is retained, deleted selection is removed. Focus hidden
or removed by view changes moves to the nearest remaining visible item
in source node-then-edge order, followed by synthetic items. Empty views clear focus. Canvas/programmatic state
updates are reflected without moving DOM focus away from application controls.

The DOM companion uses native lists, buttons and checkboxes with a labeled search
input and polite status announcements. DOM rows retain their elements when state
changes. If a focused row disappears, focus returns to the companion search
field. It installs no global keyboard shortcuts and does not intercept typing.
Applications own layout and styles; use `.graphora-companion`,
`[data-graphora-item]` and `[data-focused="true"]` for presentation.

The controller lists original source items. Synthetic group IDs are not
individually selectable through this source-item companion; grouped-away source
items are explained as hidden. A grouped summary view can be added by the
application using its provenance model.

Existing visible synthetic focus and selections are preserved by the controller;
they are not erased just because search only lists source items. Last known
synthetic identities are retained while the view is stale. Application observers
must settle: synchronous reentrant updates are coalesced into at most sixteen
passes before an explicit non-settling error is thrown. A caller can remove the
offending observer and refresh again.

Chromium tests establish DOM semantics, input focus and actual Canvas/list
synchronization. Actual screen-reader and physical assistive-technology testing
is still required before claiming a fully accessible graph experience. The
Canvas itself does not gain semantic item DOM from this helper.

## Relationships through hidden nodes

`viewProjection` adds a bounded indirect relationship between visible services
without creating a source edge. For the usual case, `bridgeHiddenNodes()` from
`@graphspotlight/engine` returns the configuration. It connects all visible nodes
through all hidden ones and [needs no lists](../guides/shared-values.md#hide-nodes-and-connect-their-neighbors):

```ts
import { bridgeHiddenNodes } from '@graphspotlight/engine'

engine.setViewProjection(bridgeHiddenNodes())
```

To decide yourself what may take part, name the hidden intermediates and the
original evidence edges in lists:

```ts
import { createGraphEngine } from '@graphspotlight/engine'

const engine = createGraphEngine({
  graph,
  renderer,
  viewFilters: [
    {
      id: 'hide-queues',
      kind: 'node-filter',
      predicate: (node) => node.data?.kind !== 'queue'
    }
  ],
  viewProjection: {
    id: 'services-through-queues',
    terminalNodeIds: ['service-a', 'service-b'],
    viaNodeIds: ['queue'],
    edgeIds: ['a-to-queue', 'queue-to-b'],
    maxHops: 4,
    maxFanout: 64,
    maxVisits: 50_000,
    maxOutputEdges: 500,
    maxWitnessItems: 10_000
  }
})
```

Each of the three lists can be left out. Without `terminalNodeIds`, every visible
node can be an endpoint. Without `viaNodeIds`, a path can go through every hidden
node except those outside the time of a timeline or outside a neighborhood. Without
`edgeIds`, it can use every edge that no edge filter hides. A list that is left out
follows each change of the filters and the data, also in a saved view.

The `edgeIds` allowlist expressly authorizes reading those source edges even if
ordinary filters hide them. The projection does not silently resurrect arbitrary
filtered edges. Only visible authorized terminals can be endpoints, and only
hidden authorized `viaNodeIds` can be intermediates. Visible nodes stop traversal;
hidden configured terminals are inactive and appear in the report. Source data,
positions and topology remain unchanged. Direct visible source edges can coexist
with a separate indirect relationship for the same ordered pair.

`engine.viewSnapshot().projectionReport` explains work and completeness;
`provenance.edges` contains `kind: 'projection'` records whose immutable
`witness.nodeKeys` and `witness.edgeKeys` show the exact original path. Picking a
virtual edge returns this same authoritative provenance. No source business
`data` or first-edge style is copied onto the virtual edge. Its label explicitly
states “Indirect”. Source serialization still exports only original records;
Canvas, layout and PNG/SVG export consume the active virtual edge normally.

The policy returns one deterministic shortest eligible witness per ordered pair,
with at least two original edges. Parallel alternatives and longer paths are
neither enumerated nor counted. A direct edge does not prevent discovering an
indirect witness. Traversal follows the direction of directed edges and uses
undirected ones both ways. A path without any directed edge gives one undirected
virtual edge per pair. Cycles and self-loops are safe, and no virtual self-edge is
produced. Numeric aliases, `0` and empty graph IDs
follow Core semantics. The projection's own `id` must be nonempty.

Defaults / hard ceilings are: hops 4 / 32, inspected fanout per expanded node
64 / 1,024, globally inspected adjacency entries 50,000 / 1,000,000, additional
output edges 500 / 5,000 and total witness node+edge entries 10,000 / 100,000.
Explicit allowlists are capped at 1,000 terminals, 20,000 intermediates and
100,000 edges; the source itself is limited to 20,000 nodes / 100,000 edges.
Configuration is copied and frozen. Input indexing is separately bounded, queues
are iterative, and a relationship is never emitted without a full witness.

Budget stops produce a deterministic partial result with
`projectionReport.complete === false` and explicit `limitedBy` reasons. Display
that report alongside evidence. Under a fanout limit the returned path is
shortest in the inspected adjacency, not necessarily in all authorized edges.
Hops define the requested query scope. An empty partial result does not prove
that no indirect relationship exists.

`engine.setViewProjection(config)` changes the projection;
`setViewProjection(undefined)` disables it. Existing two-argument
`setViewConfiguration(filters, grouping)` preserves it. The optional third
argument supplies a new projection, or `null` explicitly disables it, in one
configuration transaction.

Projection and grouping work together. A path through hidden nodes that ends
inside a closed group belongs to the merged edge of that group. Its provenance
lists the paths in `projections`. Semantic aggregation cannot be combined with
projection.

Unknown authorized IDs, invalid budgets, and synthetic/source identity collisions
fail atomically. A subsequent source edit deleting authorized evidence makes the
view stale until explicit configuration repairs it. Synthetic identities encode
the projection ID and ordered endpoints and are checked against the entire
source namespace, including hidden items. Witness changes advance the view and
retire the old synthetic interaction state. Selecting a hidden original evidence
edge does not choose an arbitrary virtual edge; virtual selection uses its own
ID, while source selection stays recoverable.

Saved views persist the optional version-one `projection` field and preflight
restoration against the same runtime. Old version-one states without it restore
with projection disabled. Malformed present configuration is rejected, and
reentrant projection changes cannot silently pass restoration guards.

The existing [exploration example](../../vanilla/exploration/index.html)
offers Docs → API through hidden Web, evidence inspection, virtual selection,
filter changes, and PNG/SVG export. This is a bounded relationship workflow,
not all-path enumeration, transitive closure, weighted analytics or port
semantics.

## Summarizing parallel service relationships

Use semantic aggregation when several original relationships share endpoints
and a business type. Keys are explicit scalar tuples; direction and endpoints
are always part of identity. Different units should have different keys.

```ts
engine.setViewEdgeAggregation({
  id: 'requests-by-type',
  key: (edge) => [edge.data?.kind ?? ''],
  weight: (edge) => edge.data?.requests ?? 0
})
```

Callbacks receive post-filter original records and a captured source version.
They must be synchronous and pure. Missing weights default to one only when the
weight callback is omitted. Invalid keys/weights fail the whole candidate view.
Tuple entries may be strings, finite numbers, booleans or null; at most eight
own scalar entries are copied, without invoking an iterator or `toJSON`.

Buckets with at least two members become synthetic edges. Inspect
`engine.viewSnapshot().provenance.edges` for `kind: 'aggregate'` with an
`aggregation` summary: `count`, deterministic compensated `sum`, the normalized
key and original `{ edgeKey, weight }` contributions. Group aggregates have no
such metric summary until aggregation is enabled alongside grouping. Ungrouped
singletons retain their original records. Ungrouped summaries display count and
sum by default. Pass `label: false` to suppress the primary label, or a pure
synchronous `label(summary)` formatter returning a string of at most 4096
characters or `undefined`. Separate additional edge labels retain their own
visibility when a style rule hides the primary label.
Floating-point sums are not exact currency arithmetic.

When collapsing groups, configure both features in the same transaction.

```ts
const result = engine.setViewConfiguration([], groups, undefined, {
  id: 'service-traffic',
  key: (edge) => [edge.data?.kind ?? null],
  weight: (edge) => edge.data?.requests ?? 0,
  label: ({ count, sum }) => `${count} Links · ${sum} Anfragen`
})
if (!result.ok) throw result.error
```

In a grouped view the existing boundary buckets determine the visible IDs and
preserve direction, including any `edgeTypeAttribute` classification. The
`key` callback runs when grouping is disabled. The weights are read from
filtered original edges. A group-boundary bucket can have a single contributor
and keeps its original data and, by default, its original label. Visible edges
whose endpoints remain original nodes stay as source records. The grouped
aggregation report counts the inputs to the boundary buckets, including those
with a single contributor. Expanding a group recomputes its visible boundary
without changing source records.

Selecting an original member paints its summary and keeps original selection
intent. Selecting a summary selects its synthetic ID only. Weight-only edits
retain direct summary selection/focus; changed membership retires it. Disable
with `setViewEdgeAggregation(undefined)` to recover original relationships in
an ungrouped view. With collapsed groups, this call removes the metrics from
the group edges. Then call `setViewGroups(undefined)` to show individual source
edges allowed by the current filters.
PNG/SVG export the visible summary and its full bucket metrics, including when
only one original member is selected. Source serialization still exports originals.
The activity flow excludes synthetic summaries.

Virtual projection requires aggregation to be disabled. Use the
fourth argument of
`setViewConfiguration(filters, grouping, projection, aggregation)` to switch
modes atomically; null explicitly disables a mode. Earlier calls preserve the
aggregation configuration. SavedView v1 stores an optional
`edgeAggregation: { id, codecId, config }`; register
`edgeAggregationCodecs` and `edgeAggregationCodecId` when capturing active
aggregation. Codecs persist app configuration, never callbacks. Restore decodes
and preflights metrics/evidence before publication. Older states disable the mode.

Default limits are 20,000 eligible edges, 20,000 buckets, 5,000 output summaries,
1,024 encoded key characters and 1 Mi retained candidate identity characters.
Each can be explicitly increased within hard ceilings (100,000 / 100,000 /
20,000 / 8,192 / 8 Mi respectively). Candidate identity accounting includes
singletons. Collision checking additionally caps the whole source namespace at
20,000 nodes and 100,000 edges, even if filtered. Limit/collision/configuration
errors publish no partial summary. Core mutations during callbacks invalidate
the candidate; reconfigure explicitly to repair a stale view.

The exploration example includes a parallel HTTP/queue fixture, metric and
contribution inspection, real picking, weight/filter edits and PNG/SVG export.
