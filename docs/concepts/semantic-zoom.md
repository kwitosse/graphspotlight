---
title: Semantic Zoom for Network Graphs
description: Show groups and combined edges in the overview and reveal the original nodes when people zoom in.
---

# Semantic zoom

Semantic zoom changes the visible topology: an overview shows groups and exact
aggregate relationships; zooming in reveals original nodes and edges. It composes
with display-detail policies for labels, but does not move the camera or run layout.

Open **Semantic zoom** in the
[composable views example](../../vanilla/composable-filters/index.html).
Enable the policy, choose Overview/Detail zoom and try the existing group buttons.
Select Web in overview: its public selection/focus remains `web`, while
the visible containing group receives render-only feedback. API highlights remain
application-owned. The policy is off by default in this shared example.

```ts
import { createSemanticZoomController } from '@graphspotlight/engine'

const semantic = createSemanticZoomController(engine, {
  groups: [
    { id: 'organization' },
    { id: 'frontend', parentId: 'organization', nodeIds: ['web', 'docs'] }
  ],
  overviewBelow: 0.5,
  detailAbove: 0.8
})
semantic.setManualStates([{ groupId: 'frontend', state: 'expanded' }])
// Explicit unmounted/app-driven camera integration:
engine.setViewport({ zoom: 0.3 })
semantic.refresh()
semantic.dispose() // leaves the last published grouping intact
```

Detail enters overview at `zoom <= overviewBelow`; overview returns to detail at
`zoom >= detailAbove`. Values in between retain mode, preventing threshold jitter.
The default initial mode in the band is detail; `initialMode` can explicitly choose
overview. Thresholds must be finite positive values with overviewBelow < detailAbove
and should fit the application's camera limits.

## Manual actions and ownership

Automatic overview collapses root groups by default; supply
`overviewCollapsedGroupIds` for another explicit set. Detail expands automatically
collapsed groups. Manual collapsed/expanded overrides always outrank automatic
mode. Overrides apply in action order: expanded removes a group and its ancestors
from the collapsed set; collapsed adds it. The latest related hierarchy action
wins. `auto` removes one override; `clearManualOverrides` removes all. Batch updates
validate completely and publish once.

The controller listens to source changes and render scheduling/before-render hooks.
It does not listen recursively to its own view publications. Unchanged camera/view
inputs use a fast path; identical desired grouping publishes nothing. A pending
frame may require one subsequent frame when camera changes after snapshot creation.
The controller never changes zoom, positions, layout, source data or app interaction
state, so there is no group-to-layout-to-zoom feedback loop.

External grouping publications suspend ownership, including equal-valued explicit
SavedView configuration restoration. The engine's monotonic `groupingRevision`
tracks committed grouping/configuration publications; failed candidate validation
and source/filter-only refreshes do not advance it. It remains advanced if a later
observer makes an already-published view stale. `resume`/explicit `refresh` reacquires
the controller's configured grouping intentionally. `suspend` pauses it; do not run
competing controllers for one engine.

Reentrant changes allow at most `maxRefreshPasses` immediate passes (default 2,
accepted range 1–8). Exhaustion/publication failure enters sticky `error` status;
automatic hooks do not retry every frame. Inspect `getState().error`, fix its cause
and resume explicitly. Arbitrary app callback side effects are not rolled back.
Dispose removes hooks; getState remains readable as disposed.

## Preserve original selection and edge evidence

`projectGroupedInteraction` is a pure render helper also used by the engine.
Selected/focused source nodes resolve through visible group provenance. Source edge
selection/focus resolves to the aggregate containing its exact original-edge key;
an internal edge can visually indicate its containing group. Filtered-away originals
are not projected through unrelated groups. Hover and drag remain actual visible
pointer targets, not inferred source proxies.

This never rewrites engine.getInteractionState(), canonical source focus, selection
or app highlight arrays. When representation changes without retiring an actual
interaction target, the engine retains the interaction object's identity. Explicit
synthetic group/aggregate selections follow existing semantics: they retire when
their representation/membership changes. Expanding a selected group does **not**
silently select all its original nodes or edges.

## Optional community-derived groups

```ts
import { detectCommunities } from '@graphspotlight/analytics'

const partition = detectCommunities(engine.snapshot(), {
  projection: 'undirected',
  seed: 42,
  maxIterations: 100,
  maxEdgeVisits: 100000
})
if (partition.converged) {
  semantic.setGroups(
    partition.communities.map((community) => ({
      id: `community:${String(community.id)}`,
      nodeIds: community.nodeIds
    }))
  )
}
```

Detection is app-owned and never reruns on every camera frame. The bounded LPA
helper is a heuristic, and its first-member IDs/seeded partitions depend on snapshot
order. Applications needing continuity across changing partitions must assign their
own persistent group IDs. New unassigned nodes stay visible until the app updates
membership; source refresh alone does not repartition them.

This page covers topological semantic zoom. Existing label/count/zoom LOD
policies remain available independently. Movement-specific and custom-visual detail
controls are separate work; enabling semantic zoom does not provide those
rendering integrations.
