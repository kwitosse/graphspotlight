# Dependency investigation journey

This walkthrough follows a dependency investigation: search, load neighbors, mark cycles, group by team and restore a saved view. Use it to see how these public APIs work together; its paginated data source is simulated.

Try the same workflow in [Vanilla](../../vanilla/dependency-flow/index.html) and
[React](../../react/dependency-flow/index.html). Both use one shared application
session built from public library APIs. React owns its `Graph` lifecycle; Vanilla
owns its engine and native input. The session mounts one native source companion,
one result list, one HTML-card layer and one optional minimap.

1. Search for **API gateway** in source exploration, focus its result and select
   its checkbox. A private note in its HTML card is application state; typing
   does not mutate source data or move the graph.
2. Load the next neighbor page twice for the gateway. The first page adds Orders
   and unequal-cost parallel connections; the second adds Events. Choose Orders
   in the source-service control and load its page to add Payments and Ledger.
   Loading Ledger adds Archive. Previously loaded positions stay fixed while
   new services are locally arranged and animated.
3. Find dependency cycles. The reusable analysis returns precisely
   `orders-payments`, `payments-ledger` and `ledger-orders`, also exposed in the
   accessible result list. Computing does not select those items.
4. Group by teams and choose semantic overview. Nested organization/team groups
   collapse through the public semantic controller. Source text remains in the
   companion even when its original objects are hidden. Choose semantic detail
   to expand again. Rich cards virtualize while their canonical rectangles and
   edge attachments remain measured; the minimap follows the current view.
5. Save the investigation view, change detail/selection, navigate back and
   restore the bookmark. Camera, canonical positions, grouping and selection
   restore through public saved-view history. Automatic semantics stay suspended
   after restoration until explicitly resumed, so they cannot overwrite the
   restored configuration immediately.

## What the example owns

The paginated API is **simulated**, backed by a static fixture catalog. Each page
uses an actual asynchronous `fetch` with node/cursor query parameters and an
AbortSignal; the adapter selects the explicit fixture page. No external backend
is connected. Cursor advancement follows committed loader state. Cancelled or
stale uncommitted responses never publish a late page or advance the cursor.
Transport failures can retry the uncommitted request through the public loader.
If data was committed before cancellation or placement failure, that data remains
available; cancellation does not roll it back. The status reports this distinction.

Placement checks `isCurrent` and the signal before/after asynchronous layout and
before animation. Only added node keys are movable; all existing coordinates are
fixed. Abort cancels the animation before a delayed positional result can apply.
The fixed-size 184×112 cards reserve their exact engine-owned rectangle before
offscreen cards mount; actual ResizeObserver measurements match the local CSS
box. This avoids readiness changes invalidating measured-layout provenance in
the middle of animation. Measurements use scoped ownership and never source
style/data writes.

The shared session coordinates `createNeighborLoader`, `createIncrementalLayout`,
`animateLayoutResult`, `investigateGraph`/`projectGraphInvestigation`,
`createSemanticZoomController`, `createSavedViewHistory`, `createHtmlNodeLayer`,
the semantic companion/result presenter and `createMinimapPlugin`. It implements
application command wiring, not an alternate graph algorithm. The original
[React Explorer](../../react/explorer/index.html) remains available.

View checkpoints wait for loading/animation to settle. History is view navigation,
not source-data undo: loaded services remain loaded when navigating back. Saved
views do not serialize DOM measurements, private notes or computed analysis.
Analysis projection conservatively reports stale computation after a changed
source version and clears stale highlights until recomputed.

Dispose cancels loading/animation, releases layout/controller/extension resources,
removes native listeners/presenters/HTML cards and clears only owned measurements.
The examples include delayed-response cancellation/stale/failure checks and a
complete desktop/narrow-screen browser journey for both adapters. These fixtures
provide no performance/scale, external-backend, physical touch or screen-reader
verification claim.
