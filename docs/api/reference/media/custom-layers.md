---
title: Add Canvas and HTML Layers to a Graph
description: Draw your own Canvas content or place HTML above or below the graph, for example focus rings, notes or labels.
---

# Canvas and HTML layers

Layers add your own Canvas drawing or HTML content above or below the graph, for example focus rings or labels. Canvas layer drawings do not become pick targets.

Add scoped drawing and DOM to the existing Canvas renderer:

```ts
const band = renderer.addLayer({
  id: 'team-band',
  type: 'canvas',
  order: 'background',
  coordinates: 'world',
  draw(context, layer) {
    context.fillStyle = '#c4b5fd'
    context.fillRect(-40, -40, 240, 80)
  }
})
band.disable()
band.enable()
band.dispose()
```

Canvas order is background → graph edges → underlay → nodes → decoration →
labels → overlay. Use `order: 'decoration'` for selection or focus rings that
must stay below node labels.
Registration order breaks ties. Screen coordinates (default) use CSS pixels;
world coordinates include the camera transform and device pixel ratio. Canvas
state is saved/restored and paths reset at each callback boundary, including
errors. Custom Canvas drawings do not become graph pick targets.

On a map, set `fitsMaps: true` when the layer takes every place from the `snapshot` it
gets. A map adapter otherwise shows only layers named in its `geoLayerIds`.

### Make room for a layer

A drawing outside the nodes can be cut off when you fit or export the graph. Return
its world rectangles from `bounds`, and both make room for it. `margin` adds CSS
pixels for parts that do not grow with the zoom:

```ts
renderer.addLayer({
  id: 'team-area',
  type: 'canvas',
  order: 'background',
  coordinates: 'world',
  bounds: () => [
    { x: -40, y: -40, width: 240, height: 80, margin: { top: 12 } }
  ],
  draw(context) {
    context.fillStyle = '#c4b5fd'
    context.fillRect(-40, -40, 240, 80)
  }
})
```

### Labels on a colored area

Labels draw a halo in the background color. For a `background` or `underlay` layer
that fills an area, return the same rectangles with their color from
`labelBackgrounds`. Labels in them then draw the halo in that color. Use hex or
`rgb()` colors; translucent ones work too:

```ts
labelBackgrounds: () => [
  { x: -40, y: -40, width: 240, height: 80, fill: '#c4b5fd' }
]
```

HTML layers own a scoped root above Canvas. Use DOM creation, not injected HTML:

```ts
const annotation = renderer.addLayer({
  id: 'annotation',
  type: 'html',
  coordinates: 'world',
  input: 'exclusive',
  mount(root, { signal, onCleanup, invalidate }) {
    const input = document.createElement('input')
    input.setAttribute('aria-label', 'Annotation')
    root.append(input)
    input.addEventListener('input', updateAnnotation, { signal })
    onCleanup(subscribeToAnnotationChanges(invalidate))
  },
  update(root, { snapshot }) {
    // Update content or child world positions from the current visible snapshot.
  }
})
```

World roots use a camera CSS transform; screen roots remain unscaled. Position
children within the root to anchor them to specific world points. The root itself
is renderer-owned. HTML siblings follow registration order, including after
re-enable. Pass-through input is the default; exclusive roots accept input within
their content and stop bubbling pointer, click, wheel and keyboard events without
preventing native controls. Application/global capture listeners remain app-owned.
Do not override pass-through pointer behavior on descendants.

Each enabled/mounted session starts on its first render. Canvas may provide an
optional `mount(context)` for subscriptions/resources; HTML requires `mount(root,
context)`. Mount receives a fresh AbortSignal and reverse-order `onCleanup` scope;
a returned cleanup function is shorthand. Draw/update receives a read-only
snapshot, viewport, coordinate conversions and `invalidate()` for external
changes. Do not mutate graph data or invalidate unconditionally from drawing.

Disable and unmount release session resources and remove HTML roots. Re-enable
and remount start fresh sessions. Optional definition `dispose()` runs once at
terminal disposal, including disabled layers. Failed mounts release partial
resources and disable that layer. Cleanup failures do not strand sibling layers
or the primary canvas. IDs are unique per renderer; a definition cannot be
registered twice concurrently. These methods share the lifecycle vocabulary of
[engine extensions](./extensions.md), while mounted DOM stays renderer-owned.

The engine wires renderer invalidation into its coalesced redraw scheduler.
Direct Canvas consumers receive a coalesced microtask redraw of the latest
snapshot; submit an updated snapshot after changing its viewport. Unmount cancels
queued direct redraws. HTML positioning temporarily makes a static host relative;
only an unchanged renderer-owned inline value is restored during cleanup.

Bitmap export includes Canvas layers. HTML remains excluded and its active layer
IDs appear in `GraphImageExport.omittedLayerIds`. A Canvas layer also appears in
SVG exports when it provides an `svg` method.
Try [the layer example](../../vanilla/layers/index.html) for zoom, remount, input
ownership, colored Canvas layers and export.

## Outline any set of nodes

`createOutlineLayer` draws a smooth line around the nodes you name. A node can be
in several outlines, unlike in [groups](nested-groups.md). The line bends around
nodes that are not in the set and follows nodes that move.

```ts
import { createOutlineLayer } from '@graphspotlight/engine'

renderer.addLayer(
  createOutlineLayer({
    outlines: [
      {
        id: 'on-call',
        label: 'On call this week',
        nodeIds: ['api', 'queue', 'billing'],
        style: { color: '#0b7566' }
      }
    ]
  })
)
```

`style` has the same fields as the
[style of a group](nested-groups.md#give-a-group-its-own-look). Pass a function as
`outlines` when the sets change, and return the same array until they do.
Hidden nodes are left out.
<a href="../../storybook/?path=/story/group-outlines--draw-outlines" target="_self">Try it with a food web</a>.

## Show suggested edges

`createSuggestedEdgeLayer` draws dashed arcs with a question mark between pairs of
nodes. They are not edges of the graph, so nobody can take them for data. The guide
shows [how to find such pairs](../guides/analytics.md#suggest-missing-edges).

## Name clusters from far away

When a graph is zoomed out, one large name over each cluster says more than many
small ones. The recipe `createClusterNames` writes them at the middle of the nodes
of each cluster, in every layout, and fades them out when people zoom in. Copy it
from <a href="../../storybook/?path=/story/overview-names--cluster-names" target="_self">the example with podcast topics</a>
and say which field names the cluster. SVG exports include the names.

For a heat map behind the graph, see
[`createHeatLayer`](https://github.com/kwitosse/graphspotlight/tree/main/packages/layer-density#heat-map).
