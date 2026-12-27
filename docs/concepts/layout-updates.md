---
title: When to Run a Layout on New Data
description: 'Decide whether and how a layout runs when new nodes arrive: manually, automatically or only for the new part.'
---

# Layout updates on new data

The layout update controller decides whether and how a layout runs when new nodes arrive. It is optional and defaults to `manual`, so installing it does not run a layout.

Newly loaded neighbors can receive positions while held nodes and the current camera remain unchanged. Existing configured layouts
and manual Engine APIs remain available.

Try the [Vanilla workflow](../../vanilla/layout-updates/index.html) or the
[thin React workflow](../../react/layout-updates/index.html). They use the same
controller, shared input/companion session and actual asynchronous fetch of local
JSON fixtures. The paginated API is simulated; there is no external backend.

## Opt in and connect a loader

Install `@graphspotlight/core` and `@graphspotlight/engine` from npm. If you only want
to add nodes without moving the others, start with
[the short version](../guides/common-tasks.md#load-more-data-without-moving-the-graph).

```ts
import { createNeighborLoader } from '@graphspotlight/core'
import { createLayoutUpdateController } from '@graphspotlight/engine'

const updates = createLayoutUpdateController(engine, {
  mode: 'new-nodes',
  fixedNodeIds: ['gateway'],
  controlledNodeIds: ['database'],
  releaseNodeIds: ['cache']
})
const loader = createNeighborLoader({
  store: engine.store,
  transport: fetchNeighbors,
  place: updates.place
})
await loader.load('gateway')

// Explicit local request; permitted old nodes must also be in releaseNodeIds.
await updates.request({
  addedNodeIds: ['new-worker'],
  anchorNodeId: 'gateway',
  kind: 'local'
}).finished
```

Automatic source observation and the loader placement callback join one bounded
job. The loader's currentness callback and AbortSignal remain authoritative.
Data already committed by a loader is not rolled back if placement is cancelled
or fails; its existing `dataCommitted` and `phase:'placement'` state explains that
boundary. Retry placement explicitly when appropriate.

Neighbor JSON pages may reference endpoints already present in the source.
Decode those fragments with native JSON parsing and let the public loader check
its response limits and validate reconciliation against the current graph before
mutation. `parseRawGraphJson` instead validates a standalone complete graph;
adding ID-only endpoint upserts merely to satisfy it would replace existing
labels/data/attributes. The examples preserve those fields and held coordinates.

You can start with a single node that has no position. It stays in the middle of
the view, and the loaded neighbors are placed around it. In a larger graph, run a
layout first: when old nodes have no position, the placement ends with a
`conflict`, and `getState().message` names them.

## Policies and authority

- `manual`: no automatic jobs. An explicit `request` or loader `place` callback
  can place additions. Without this controller, Engine behavior is unchanged.
- `new-nodes`: only newly inserted, visible, unpositioned source nodes move.
  Supplied finite positions remain authoritative, including `needsLayout` nodes.
- `local`: additionally release only the configured allowlist within bounded
  hops of additions/an explicit anchor. Fixed and controlled nodes always win.
  Soft stability is not a hard drift/no-overlap guarantee.

`setPolicy` replaces the entire policy, not selected fields. Configuration is
copied and validated before replacing active ownership; equal normalized values
are inert. Include application-owned fixed/controlled sets in replacements.
Empty-string and numeric-zero Core IDs are supported. A changed pin/controlled
set must be published via `setPolicy`; silently mutating a caller-owned array is
not an observable policy update.

Only future insertions trigger automatic jobs after activation. A filter/group
change is not a source insertion. An automatic mode places a hidden addition when a
later filter or group change shows it. Until then it stays hidden and remains
available with their full source names in the accessible companion; groups are
not automatically expanded and synthetic group coordinates stay view-owned.
Protected visible nodes without coordinates produce `conflict` instead of
inventing a fixed position. Invalid/infeasible regions are not reported as
successful overlap removal.

Removal, replacement, edge-only changes and view changes invalidate obsolete
work, so a waiting `request` resolves `stale`; edge-only changes do not
automatically request a new layout. In an automatic mode, nodes that an
invalidated job had yet to place are queued again once the source settles, unless
the whole graph was replaced or the view changed. Use atomic
data batches for node/edge additions. Measurements invalidate stale results,
without a ResizeObserver/layout feedback loop. Explicit local resize repair is
possible; a general group/resize policy is outside what this controller does.

## Optional measured insertion

`insertion:{}` opts this controller into bounded rectangle-aware insertion.
Absent settings retain its existing incremental behavior. The insertion layout
first tries complete new components around unchanged obstacles. A local request
may create space only in the same explicit release/hop allowlist, additionally
bounded by `insertion.maxLocalDisplacement` and existing regions. Fixed and
controlled keys still win. Offered new coordinates also stay fixed and are
verified, even if no new node needs numerical placement.

```ts
updates.setPolicy({
  mode: 'manual',
  fixedNodeIds: ['gateway'],
  controlledNodeIds: ['database'],
  releaseNodeIds: ['cache'],
  maxHops: 1,
  insertion: { maxLocalDisplacement: 160 },
  measureNodes: { padding: { top: 8, right: 20, bottom: 12, left: 4 } }
})
const result = await updates.request({
  addedNodeIds: ['new-worker'],
  anchorNodeId: 'cache',
  kind: 'local'
}).finished
console.log(result.status, result.insertion)
```

`result.insertion` is optional frozen diagnostics, not a second result/apply
path. `inserted` preserves all old coordinates; `space-created` moves permitted
old nodes; `no-op` can mean verified authoritative new coordinates. A valid
conflict/work limit maps to the controller's existing terminal status with no
position patch. Unexpected callback/algorithm errors retain their original cause.
Hidden-only and empty insertion requests start no solver or Engine layout job.

Successful affected-pair verification covers every requested new or actually
moved old body against the visible arrangement. Stationary old-old overlaps are
separate: their count can be null after the independent diagnostic budget ends.
No global no-overlap, optimal packing or general hard-drift guarantee is implied.
Full measurements are required; missing node-body boxes are not treated as free
points. Existing Engine measurement, source/view/geometry and ownership guards
remain authoritative. The controller and standalone layout keep their current
camera; the surrounding application still chooses explicit focus or larger layout.

Optional `measureNodes.padding` reuses the existing scoped geometry producer:
a number or complete per-side padding, in world units. Default remains 8.
Configuration is copied/validated before ownership, and changed sides advance
the policy revision. It is not a measurement callback or a source-node field.

In either runnable example, open **Add cards to a full area** and
choose **Load the sample cards**. This explicitly resets the example source
and filters, while keeping the current camera. Existing `createHtmlNodeLayer`
cards provide real variable body measurements; the application awaits their
public Engine reports, with a source-version guard and bounded cancellation/
timeout. There is no second DOM measurement or result-apply pipeline.

Then choose free insertion of a connected wide card plus a new isolated tall
card, creation of space through the explicit old-card release, or a pinned
conflict involving a new offered position. Each trial requires preparation;
failure retains source additions and leaves old positions unchanged. Clearance
is asymmetric (top 8/right 20/bottom 12/left 4 world units). Node border widths
are deliberately constant under focus/selection so interaction colors do not
resize these measured HTML fixtures. Bitmap rendering keeps the existing
canonical Canvas rectangle fallback; HTML rasterization parity is not implied.

These examples are not a performance guarantee.

## Ownership, cancellation and camera

The controller uses Engine `startLayout`, not its own apply path. Source/view/
geometry guards and the positional ownership revision reject stale work. Newer
drag intent, controlled coordinates, manual layouts, animation/simulation and
policy changes win. Pan/zoom/hover do not start layouts. Every policy apply uses
`fitToView:false`, preserving the current camera, including a pan during work.
Focus-new and full unpinned arrangement are explicit application actions.

Each request returns `{finished,cancel}`. Cancelling one coalesced loader request
cancels the shared placement, with an explicit outcome for its other callers.
The controller owns its IncrementalLayout instance and cancels that instance
cooperatively; it never calls lifetime methods on a shared/foreign layout.
Stopping publication is distinct from stopping CPU: main-thread incremental work
yields every eight ticks; an uncooperative algorithm cannot be forcibly stopped.
There is no new Worker or opaque application-data transfer.

Cancellation after atomic position publication cannot undo it. Even a dispose
inside a source publication callback can yield an `applied` terminal response
marked `superseded-after-apply`. The disposed controller keeps its final disposed
state, and old work cannot overwrite newer geometry or controller state.

Disable before a visual host unmounts; dispose terminally on ownership teardown:

```ts
updates.disable()
engine.unmount()
// Later, deliberately mount/enable again; there is no implicit replay.
// On terminal teardown:
loader.dispose()
updates.dispose()
engine.destroy()
```

Plain headless engines may deliberately request work without mounting a Canvas.
The React example uses the same public session and disposes it before its
explicit unmount action. StrictMode/remount creates a fresh owner. This is a
Cartesian graph placement policy, not a geographic layout mapping or a new app SDK.

## Bounded work and truthful state

| Admission/control                             | Default and ceiling                                    |
| --------------------------------------------- | ------------------------------------------------------ |
| Source and visible graph                      | 2,000 nodes / 6,000 edges each; smaller limits allowed |
| Request entries, pending union, movable union | 256 each                                               |
| Coalesced caller contexts                     | 32                                                     |
| Local neighborhood                            | 1 hop by default; up to 4; 2,048 visited keys          |
| Solver ticks                                  | 48 by default; up to 256                               |
| Queue coalescing                              | 16ms by default; 0–100ms                               |
| Logical job deadline                          | 2,000ms by default; 1–30,000ms                         |
| Reported IDs                                  | At most 256; strings at most 4,096 UTF-16 units        |

These are item/tick/admission limits, not display-paint, wall-time or linear
collision-complexity guarantees. A blocked event loop can delay cancellation.
No existing performance fixture, iteration budget or acceptance result is changed.

An oversized request resolves `limited` before copying or inspecting its list;
it records the request length and zero inspected additions, without retaining the
list/signal/callback or interrupting a previously admitted job. Invalid policy or
ID forms within admitted work throw before ownership. Other limits similarly
remain explicit and never drop canonical graph data to pretend completion.

`getState()` returns frozen scalar/ID summaries. `policyRevision` identifies the
configuration/constraint set; `revision` counts state publications. Old terminal
jobs keep their own policy stamp/mode after replacement. There is no stored raw
graph or Error object. Algorithm/currentness failures reject the request with
the original cause and appear as errors, not empty results. Optional
`onObserverError` follows observer isolation; obsolete listener snapshots stop on
reentrant replacement/disposal and skip removed subscribers.

`outsideCount:null` means current measurements could not be inspected; zero is
not fabricated. Source/view/policy versions are observed job provenance, not a
guarantee that a retained terminal result describes the latest graph forever.
After dispose, reading the final state performs no Engine/renderer work.

The examples include source/full-text and no-results recovery, cancelled fetch,
hidden additions, authoritative offered coordinates, held drag targets and a
separate focus action. Automated native-DOM/Chromium checks do not establish
physical touch-device, screen-reader or cross-browser behavior, or acceptance by domain users.
