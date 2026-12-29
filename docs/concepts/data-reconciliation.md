---
title: Update Graph Data Without Losing the View
description: Apply new data by matching stable IDs and keep positions, camera and selection. Also covers loading neighbors with limits.
---

# Reconcile data by ID

`reconcileGraph` applies new data while keeping positions, camera and selection by matching stable IDs. Use it instead of `loadGraph` when you do not want to replace the complete source graph.

```ts
import { reconcileGraph } from '@graphspotlight/core'

const diff = reconcileGraph(engine.store, incomingGraph)
// Complete replacement by ID: missing nodes/edges are removed.
const upsert = reconcileGraph(engine.store, loadedNeighbors, { mode: 'upsert' })
// Partial response: omitted existing items are retained.
```

All incoming edges require explicit stable IDs. Numeric/string aliases normalize
as in core; duplicate incoming IDs fail before mutation. Final endpoints must
exist. Upsert responses can reference existing nodes without repeating them.
RawGraph optional fields are complete records, not field patches: omitted labels,
attributes and data clear those values on matched items. Omitted `directed` means
true. Use the low-level batch operations for field-only updates instead.

By default matched nodes retain existing positions, including unpositioned state.
Use `positions: 'replace'` to apply supplied coordinates; omitted coordinates then
clear the position. Invalid incoming coordinates are rejected even under preserve.
New nodes use supplied coordinates or require application-owned layout. The helper
does not relayout, move the camera or create an interaction controller.

## Explicit Graphology adoption

The optional `@graphspotlight/adapter-graphology` adds `captureGraphologySnapshot`,
`createGraphologyPullBridge` and `graphSnapshotToGraphology`. The pull bridge
captures isolated JSON values, detects supported source mutations during mapping
and applies one ordinary diff. It adopts removals and rewiring while retaining
positions by default; repeated unchanged values leave source version untouched.
It never subscribes a live update loop or writes changes back automatically.

Graphology snapshot export is a detached, mutable consumer handoff. Construct
a fresh compatible Graphology consumer, import the payload, then publish your
application reference after success. A foreign import can fail partway through;
the adapter does not claim rollback. Default omitted opaque data is counted,
and reserved label/x/y attribute collisions reject rather than overwrite data.
Try the [live Graphology workflow](../../vanilla/data-roundtrip/index.html#graphology-panel),
read its [Graphology example source](../../source/examples/vanilla/data-roundtrip/src/graphology-demo.ts.html),
or open the [Graphology adapter API](../api/reference/modules/_graphspotlight_adapter-graphology.html).

Comparison uses label/direction/endpoint values, structural attribute equality and
Object.is for opaque data. Optional `equalNodeData`/`equalEdgeData` callbacks can
compare application-owned records. They must be pure; a callback that changes the
store invalidates reconciliation before its commit. Such independent callback
effects cannot be rolled back. Fresh JSON objects count as changed opaque data
unless a suitable domain equality callback is provided.

The returned frozen diff includes added/updated/removed/unchanged node and edge
IDs plus the existing batch result. Matched IDs keep their stored representations.
Order stays with the existing store; input array reordering alone does not reorder
retained nodes. Existing records retain identity where indices do not shift.
One effective diff publishes one batch; an empty diff leaves state arrays, version
and events unchanged. Validation failures publish nothing. Existing observer
exceptions after publication retain committed changes.

`update-node-label`, `update-edge-label` and `update-edge-endpoints` are public
batch primitives. Labels accept a string or undefined to clear. Endpoint operations
require both source and target; optional `directed` preserves existing direction
when omitted. They preserve edge IDs/generated-ID provenance and rebuild adjacency
atomically, including loops, parallel links and subsequent node removals.

Try the “Update data and keep positions” control in the
[data roundtrip example](../../vanilla/data-roundtrip/index.html). It applies the
edited JSON to the mounted engine; “Reload saved JSON” demonstrates full reload.

## Remove selections after a source deletion

A selected item can be absent from a filtered or collapsed view while its source
record still exists. Keep selection and focus through those view changes. After
reconciling authoritative data, use the removal diff and check the live source
store before clearing its selection or focus. Use `upsert` for partial responses
and view filters for visibility.

This recipe combines existing public APIs. It compares IDs the way the source
store does, so deleting numeric ID `7` also removes selected ID `"7"`. Surviving
selection IDs keep their original representation and order. A source deletion
that changes selection publishes the complete new selection once. Focus-only
changes, upserts and repeated reconciliations produce no selection notification.
The reconciliation leaves camera and retained node positions in place by default.

A source observer can throw after the batch has already published. In that
case the recipe compares the snapshot at the batch boundary with the live source
store, clears selection and focus for the committed removals, and rethrows the
original exception. Validation failures and other errors before publication leave
selection and focus alone. If a host callback also throws during that cleanup,
the recipe reports the secondary error to the console before rethrowing the
original. On a successful source update, errors from selection callbacks
propagate normally.

::: details Shared deletion logic
<<< ../recipes/reconcile-host-selection.ts#shared
:::

### Vanilla with `attachGraphInput`

Pass a function that updates the inspector and its actions from the new
selection. Use the returned `reconcile` for source updates and `detach` on
teardown. Both pointer selection and source deletion use that same publisher.

<<< ../recipes/reconcile-host-selection.ts#vanilla

### React with a mounted `GraphRef`

Use this recipe when the host updates the mounted source imperatively. Keep the
initial `graph` prop stable and route subsequent source changes through
`reconcileReactSourceSelection`. The recipe reads the source on the mounted
engine, so an unrelated render of the host does not replace it.

- **Uncontrolled selection.** Pass the mounted ref value and incoming graph. The recipe calls
  `GraphRef.setSelection` only when deletion changes the selection. Use the
  existing `onSelectionChange` to update the inspector and its actions.
- **Controlled selection.** Pass a getter for the latest host selection and
  the same commit function the host uses for `onSelectionChange`. Supply that
  committed state back through the `selection` prop and render the inspector
  from it. The recipe calls the host commit function once and never writes
  controlled selection through the ref. React applies the prop without
  echoing a selection callback.

<<< ../recipes/reconcile-host-selection.ts#react

If a host stores an open panel target separately, clear it in the same update
when its ID appears in the corresponding removal list. Actions should resolve
their target against the live source store before acting.

## Load neighbors with limits

People open and close neighbors without code of yours with
[`GraphExpand`](../guides/explore.md#open-neighbors). For full control, use the loader:

```ts
import { createNeighborLoader } from '@graphspotlight/core'

const loader = createNeighborLoader({
  store: engine.store,
  transport: ({ nodeId, signal }) => myApi.loadNeighbors(nodeId, signal),
  maxConcurrent: 4,
  maxResponseNodes: 1000,
  maxResponseEdges: 5000,
  place: async ({ addedNodeIds, signal, isCurrent }) => {
    // App-owned incremental placement: honor signal and recheck isCurrent()
    // before applying asynchronous results. Existing node positions stay fixed.
  }
})
const request = loader.load('gateway')
console.log(loader.getState('gateway')) // loading
const terminal = await request // success, error or cancelled
loader.dispose() // on view teardown
```

The controller contains no fetch client, timers or automatic retries. Your transport
returns a partial RawGraph with explicit edge IDs; successful data is atomically
upserted. The optional placement callback receives only newly added IDs plus the
reconciliation result. The demo uses local delayed records, deliberate failure,
Retry and Cancel controls and a simple local placement callback. Production apps
can call incremental layout through this hook without adding engine/layout
dependencies to core.

Repeated load calls for the same normalized root share one request. `retry(id)`
supersedes an active request; `cancel(id)` resolves it immediately and aborts its
signal. Late responses cannot commit after cancellation, retry, source replacement
or dispose. Source record changes cancel conservatively, including root attribute
updates or index shifts; independent source changes should trigger a fresh request.
The request's own root updates do not invalidate its upsert.
Pure drag/layout position changes also keep the request valid while preserving
its latest coordinates. Real root data, label or attribute changes still reject
the response; position-only rebinding never accepts a stale event version.

Physical capacity includes aborted work until the app's underlying promise settles.
An abort-ignoring transport therefore cannot create unbounded network work by
repeated retry. Excess admission throws GraphError (`capacity`) instead of queuing;
retry after settlement. Applications must bound transport duration themselves.
`getPendingCount()` exposes this physical work, including placement. Default state
retention is 1000 roots; oldest completed records are evicted when necessary.
Per-response limits do not cap total accumulated source graph size.

Terminal state reports `dataCommitted`. A placement error or cancellation after
upsert does not roll source changes back. Placement code must honor signal and
`isCurrent()` before its asynchronous side effects. Likewise existing store
observer exceptions can occur after successful publication; phase `commit` and
dataCommitted true distinguish this from rejected input. Validation/transport
errors preserve the previous source. No subscription callback is required: read
the loading state immediately and await the returned terminal promise. Dispose
unsubscribes source monitoring, cancels requests and clears retained states.
