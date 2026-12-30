---
title: Save and Restore a Graph View
description: Store camera, positions, groups, selection and filters of a graph and restore them later, also after the data changed.
---

# Save And Revisit An Exploration

For a ready-made list in which people save, name and open views, put
[`GraphSavedViews`](../guides/explore.md#saved-views) inside `Graph`. This page is about
the functions below it, for an app with its own controls and filters.

Saved views retain camera, runtime positions, pinned nodes, hidden items,
grouping/collapse,
selection/focus, filter configuration and an application layout choice. They do not contain source
business data or undo graph edits. Restoring against newer topology preserves new
source items and reports saved IDs that no longer exist.

Open **Saved views and navigation** in the
[composable views example](../../vanilla/composable-filters/index.html).
Collapse groups, save JSON, change filters, then restore or use Back/Forward.
Repeated **Zoom one step** actions form one history entry until **Finish zooming**. Bookmarks let you return to an investigation independently of history.

```ts
import { createSavedViewHistory } from '@graphspotlight/engine'

const history = createSavedViewHistory(engine, {
  maxEntries: 50,
  maxBookmarks: 20,
  layoutIds: ['force', 'dag'],
  codecs: appFilterCodecs,
  filterCodecIds: { search: 'service-search' }
})
history.record({ layoutId: 'force' }) // initial pre-gesture view
// During one app-owned drag/zoom gesture, record with the same key:
history.record({ gestureKey: 'camera-drag' })
history.endGesture()
history.back()
history.bookmark('investigation')
history.restoreBookmark('investigation')
```

Recording is explicit; the helper installs no automatic event listeners. This lets
applications group a drag into one navigation step and avoid recording every frame.
New navigation drops forward entries. History drops oldest entries at capacity;
adding a new bookmark at its separate capacity throws, while replacing an existing
bookmark is allowed. Count limits are not hard byte limits: each entry includes
O(source nodes + configured groups + selection/config) state.

## Register filter configuration, never functions

`SavedViewFilterCodec` has `id`, `encode(filter)` and `decode(config, descriptor)`.
Capture uses `filterCodecIds` to select the registered codec for each filter ID.
The codec stores explicit JSON-safe app configuration and reconstructs a predicate
through registered application code. Its returned filter ID must match the saved
descriptor. Saved enabled state is applied after decoding.

Codecs must be pure and deterministic. For example, store a search query and a
field name, then build a predicate over known application data fields. Do not
evaluate code from JSON or use Function/toString serialization. Unknown codec IDs,
layout IDs and malformed config are errors, not instructions to guess behavior.
Opaque callback closures are not frozen by configuration getters.

Pass a note registry as `annotations` to store drawings, arrows, boxes and notes with the
view, see [save notes with the view](annotations.md#save-notes-with-the-view).

For direct persistence use `captureSavedView`, `parseSavedView` and
`restoreSavedView`. The application owns storage and may use JSON.stringify on a
captured value. Functions, cycles, undefined nested values, non-finite numbers and
custom objects are rejected by strict JSON validation. Captured/parsed entries are
defensive frozen copies. Unsupported versions require an explicit `migrate`
callback; its output is fully revalidated as version 1.

## Restore against current data

Restore prunes missing source positions/group members and unavailable selection or
focus IDs with `missingNodeIds`/`missingEdgeIds` diagnostics. Source IDs resolve to
their current stored representations. Configured synthetic positions include
groups hidden by filters or expansion; visible aggregate selections are retained
only if that aggregate still exists. Source topology, attributes and business-data
references remain current. Hover and highlights are transient and reset.

`pinnedNodeIds` is only in a saved view when nodes were pinned. Views saved by an
older version restore without pins.

Camera dimensions/constraints remain those of the mounted view. Positive saved
zoom is clamped to current limits and reported through `zoomClamped`. Restored
`layoutId` is returned for the app's layout control and next explicit layout action;
restore never silently runs layout or changes the engine's constructed layout.

Position capture reads canonical published source/view geometry, not transient
render-only animation overlays. Camera capture reads the current engine camera.
Await or cancel an in-progress animation before capture when an exact visual
checkpoint is required; saving mid-animation does not serialize its timeline.
Restore uses ordinary configuration/position/camera APIs and their existing
animation invalidation rules.

The engine exposes `getViewConfiguration`, combined `setViewConfiguration` and
`setSyntheticNodePositions` so applications can use these same runtime contracts.
Configuration getters freeze arrays and clone/freeze group attributes. Combined
filter/group publication avoids evaluating an invalid intermediate configuration.

## Validation and partial publication

Parsing, migration, codec decoding, layout-ID checks and a temporary candidate-view
evaluation complete before live mutation. The temporary runtime is disposed; no
second persistent graph engine is retained. Validation failures leave the view
untouched, except independent side effects from an impure application callback.

Live restoration proceeds through positions, combined configuration, synthetic
positions, interaction and camera. Existing store observers can throw after
positions have already published; reentrant code can also invalidate restoration.
`SavedViewRestoreError` reports its failed `phase`, completed `appliedPhases` and
`cause`. The failed phase itself may already have published effects. No rollback
of arbitrary observer effects is claimed. Back/Forward cursors move only after
successful restore, so a failed restore retains the previous history cursor even
when runtime recovery is necessary. Inspect the error and resolve its cause before
retrying; do not label a partial failure as successful navigation.

## Share a view by link

Put only a random reference into the link and keep the view on your server. The
server checks who asks, as for every other request, and then returns the graph
and the view. Give someone without access the same answer as for an unknown
reference. Then the link reveals nothing, not even that the view exists.

Before you restore a view, remove filters whose codec your app does not know,
because an unknown codec stops the restore. Tell people which parts were left
out: the removed filters, and the `missingNodeIds` and `missingEdgeIds` of the
result. Camera, groups, selection and the other filters still apply.

<a href="/storybook/?path=/story/shared-view-link--open-a-colleagues-view" target="_self">Open the shared link recipe</a>.
It plays both people and the server on one page. Replace its `createViewStore`
with your own API.

## Share a sequence of views

To hand an investigation to someone else as ordered steps with notes, see
[Share an investigation as a story](./investigation-stories.md). It replays
steps through this same history.
