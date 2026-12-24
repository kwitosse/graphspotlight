---
title: Expand Groups Without Moving the Graph
description: Open a nested group or enlarge a card while the rest of the graph stays in place, so people keep their bearings.
---

# Open and resize groups

Open a nested group or enlarge a card while the rest of the graph stays put.
Use this when people should not lose their place in a large graph.

Use the [Vanilla example](/vanilla/local-groups/index.html) or
[React card example](/react/local-groups/index.html) to open a nested group,
grow a card and inspect a bounded repair or an explained conflict. The same
public controller serves both frameworks.

## Explicit ownership

`createLocalGroupLayoutController` is an opt-in workflow over existing grouping,
measured geometry and scoped Engine layout. It does not enable automatic layout
on ordinary graph updates. Known source positions are preserved when reopening;
an explicit `open` can place previously unpositioned visible members near the
group anchor. Synthetic group positions remain view-owned. Opening and closing
do not alter business data or source membership.

Regions use the existing world-coordinate system. They are not compound parent
transforms or independent nested layout engines. Configure a finite region for
each group and explicitly name siblings that may move during repair. Fixed and
application-controlled nodes remain authoritative; the controller preserves the
2D camera and selection rather than fitting the view implicitly.

```ts
import { createLocalGroupLayoutController } from '@graphspotlight/engine'

// The existing engine already has the application's public grouping configured.
const groups = createLocalGroupLayoutController(engine, {
  groups: [
    {
      groupId: 'services',
      bounds: { minX: -300, minY: -180, maxX: 300, maxY: 180 },
      releaseNodeIds: ['neighbor-service']
    }
  ],
  fixedNodeIds: ['gateway'],
  controlledNodeIds: [],
  requireMeasurements: true,
  insertion: { maxLocalDisplacement: 100 }
})

// Pass groups.measurements as the measurement host of the HTML/React card layer.
const result = await groups.open('services').finished
if (result.status === 'conflict') {
  // Show result.reason; do not silently run a global layout or move hard anchors.
}

groups.close('services')
// Dispose the layer and controller with their owning application/React lifecycle.
groups.dispose()
```

The [public Engine API](/api/reference/modules/_graphspotlight_engine.html) exposes the
controller, options, job and result types. The complete runnable examples use
`createHtmlNodeLayer` and `createReactHtmlNodeLayer` with the controller's public
measurement host; they do not call private layout or snapshot internals.

## Measured changes and conflicts

The measurement host coalesces changed width/height reports, including font or
image-driven size changes. Position-only notifications do not trigger another
repair, so successful layout does not feed a ResizeObserver loop. Changed cards
remain authoritative; only configured released siblings can move within the
declared displacement and solver budgets. Replacing in-flight measurements keeps
all still-valid affected cards in the repair scope.

A card larger than its region, protected-node overlap, missing measurements or
exhausted work budget produces a named conflict or limit instead of a partial
position publication. Expose that result and let the application choose a larger
region, smaller card or different explicit release policy. Nested-group changes,
filters, member deletion, newer dragging and disposal invalidate obsolete work.
Late jobs cannot write into a newer investigation state.

Repeated close/open preserves known context. This is not a general undo system,
per-group camera or unrestricted compound layout. See the
execution evidence for exact tested sources,
original regression failures and isolated installed-consumer proof. Browser,
hardware and screenreader coverage remains limited to the named evidence.
