# Reusable exploration and a semantic companion

The example also offers [optional scalar runtime diagnostics](./runtime-diagnostics.md).

Search, focus and selection belong to the shared interactions package, so vanilla
and React applications use the same behavior. Try the
[accessible exploration example](/vanilla/exploration/).

`searchGraph(snapshot, query, options)` is pure: it searches source IDs, labels
and edge endpoints using all whitespace-separated terms, case-insensitively.
`nodeText` and `edgeText` include domain fields; `nodeFilter` and `edgeFilter`
limit matches. Pass a current snapshot each time. Neither search nor these
predicates mutate source data or install graph-view filters.

```ts
import {
  createGraphExploration,
  attachGraphCompanion
} from '@graphora/interactions'

const exploration = createGraphExploration(engine, {
  subscribe(refresh) {
    const stopSource = engine.onAny(refresh)
    const stopRuntime = engine.onAnyLifecycle((event) => {
      if (
        event.type === 'render:after' ||
        event.type === 'view:changed' ||
        event.type === 'view:error'
      )
        refresh()
    })
    return () => {
      stopSource()
      stopRuntime()
    }
  }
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

## Explicit virtual relationships through hidden intermediates

`viewProjection` adds a bounded indirect relationship between visible services
without creating a source edge. An explicit allowlist identifies both hidden
intermediates and original evidence edges. For example:

```ts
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
indirect witness. Traversal is outgoing over directed allowed edges; cycles and
self-loops are safe, and no virtual self-edge is produced. Selected undirected
evidence is explicitly unsupported. Numeric aliases, `0` and empty graph IDs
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
configuration transaction. Projection and grouping together are unsupported in
this first slice; no existing aggregation is duplicated.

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

The existing [exploration example](https://graphora.194.164.194.141.sslip.io/vanilla/exploration/)
offers Docs → API through hidden Web, evidence inspection, virtual selection,
filter changes, and PNG/SVG export. This is a bounded relationship workflow,
not all-path enumeration, transitive closure, weighted analytics, port semantics
or compound-group projection.
