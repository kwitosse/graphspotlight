---
title: Graph Rendering and Layout Architecture
description: How layouts compute positions, how the renderer draws and picks items, and how you replace either part.
---

# Rendering and layouts

Rendering and layout are separate package responsibilities. Layouts compute
world positions from graph snapshots. Renderers draw resolved snapshots and
perform hit testing.

## Canvas renderer

`CanvasGraphRenderer` is the first concrete renderer. It owns one `<canvas>`
inside the container passed to `mount` and implements the public
`GraphRenderer` contract.

```ts
import { CanvasGraphRenderer, createViewport } from '@graphspotlight/renderer'

const renderer = new CanvasGraphRenderer()
const viewport = createViewport({ width: 640, height: 360 })
```

Canvas routes parallel and reciprocal edges separately and renders self-edges
as loops. The same derived route drives drawing, arrowheads, edge labels, and
picking, while source graph records stay unchanged.

An edge label sits at the middle of its edge. Labels of edges between the same
two nodes move apart so that they do not cover each other. The outer labels of
a group move away from it, and inner labels move along their own edge. The label
of a single edge does not move. Screen offsets, `labels.edgeLabelGap` and rotated
labels still start from the middle. On very short edges there may not be enough
room for every label.

For denser views, opt into automatic label display:

```ts
const renderer = new CanvasGraphRenderer({
  labels: { mode: 'automatic', minZoom: 0.65, edgeMinZoom: 1 }
})
```

Canvas and WebGL use automatic labels by default. At low zoom they keep
selected, focused, or hovered labels, labels with authored positions, the names
of large nodes and a few names of important nodes. At higher zoom they suppress
overlapping ordinary labels. Labels hidden by resolved styles stay hidden in
every mode.
Use `labels: { mode: 'all' }` to draw all visible labels at every zoom, including
when exporting an annotated view.

The current Canvas renderer draws:

- background
- straight or simple curved edges
- directed end arrowheads
- nodes
- node and edge labels
- hover, focus, selection, and drag interaction overlays

Renderer snapshots are already resolved by the engine. Renderers should not
parse raw graph data directly.

`GraphRenderer.frame` is an optional animation capability. A renderer can omit
it or expose `undefined` when the capability is unavailable. Both forms are
valid with TypeScript's `exactOptionalPropertyTypes` enabled.

## Optional WebGL renderer

`@graphspotlight/renderer-webgl` implements the same contract with WebGL2 for nodes,
edges and markers. Canvas stays the default; opt in explicitly:

```ts
import { createGraphRenderer } from '@graphspotlight/renderer-webgl'

const renderer = createGraphRenderer({ renderer: 'webgl' })
```

Labels, picking and image/SVG export reuse the Canvas code paths, so they
match the default renderer. Without WebGL2, after a lost GPU context or for a
frame with dashed strokes, the frame is painted by Canvas and
`getFrameReport()` names the reason. Custom Canvas visuals, layers, edge flow
and style transitions remain Canvas-only. See the package README for the
capability matrix and the `renderer:benchmark` comparison.

## Density overview

For dense graphs without usable groups, `@graphspotlight/layer-density` adds a
derived density underlay to the Canvas renderer. Every visible node is counted
in a deterministic world-aligned grid (no sampling); nodes stay drawn and
pickable above it, and each cell exposes its member ids for an explicit
drill-down. Use semantic zoom, grouped views and edge corridors first when the
data has groups.

```ts
import { createDensityOverview } from '@graphspotlight/layer-density'

const overview = createDensityOverview({ maxZoom: 0.75, minNodes: 500 })
canvasRenderer.addLayer(overview.layer)
```

### Compare contours and density cells

The <a href="../../storybook/?path=/story/density-contours--compare-hotspots" target="_self">density contours story</a>
includes a copyable Canvas underlay built on `computeDensityGrid`. It uses the
same unweighted node counts as `paintDensityGrid`. Copy the recipe from the story,
register its layer on your Canvas renderer, and request a new frame whenever
the host changes the mode or threshold.

```ts
import { createDensityContours } from './density-contours'

const density = createDensityContours((frame) => {
  legendStatus.textContent = frame.message
  cellLegend.hidden = frame.mode !== 'cells'
  contourLegend.hidden = frame.mode !== 'contours'
  if (frame.mode === 'contours') {
    outerKey.hidden = !frame.outer
    coreKey.textContent =
      frame.coreLevel === null
        ? ''
        : `Solid core at ${frame.coreLevel} nodes per cell`
  }
})
const handle = canvasRenderer.addLayer(density.layer)

density.setCoreLevel(12)
engine.render()

// On host teardown:
handle.dispose()
```

At overview zoom, the dashed contour at four nodes per cell outlines two
hotspots separated by an empty region. Both have a solid core at eight.
At twelve, only the west hotspot has a core. Use the outlines to follow the
extent of each hotspot or find which one survives a higher threshold. Switch
to **Density cells** for local variation or to identify the bin to inspect.
Use the graph itself to inspect an individual node or link. The same graph
objects are pickable in all three modes.

The recipe places each count at its world-space cell center. Empty cells and
a one-cell border contribute zero. Marching squares linearly interpolates
the crossings and joins shared lattice edges. Ambiguous squares use the
bilinear saddle, with a fixed northwest–southeast tie rule. When three
corners equal the threshold and the fourth lies below it, the path follows
the two level edges. A square with four equal corners can contribute a
plateau, and point contacts and retraced edges contribute no area. Outlines
approximate an interpolated count field. Zoom can change the world cell
width and the counts per cell, so compare thresholds at the same grid size.

The existing grid bins all visible nodes. The additional contour work
visits at most 2,048 sample sites per level and keeps paths for only two
levels. The host checks the padded bounds before allocating the sample
array. The recipe caches the grid for the current node snapshot and zoom
bucket, and caches the world paths for that grid. Pan, resize and device
pixel ratio changes reproject those paths through the renderer. An oversized
sample area, empty grid or absence of any closed outline falls back to cells
with a text status. Use the completed frame's mode and contour levels for
the legend so it also follows automatic fallback and recovery. The host
can also choose **Graph only**.

## Viewport model

The viewport is pure state:

- `center`: world coordinate shown at the center of the viewport
- `zoom`: pixels per world unit
- `width` and `height`: screen size in pixels
- `minZoom` and `maxZoom`: clamping range for zoom gestures

`fitBounds`, `engine.fitToView()` and the `fitToView` layout option always show the whole
scene. When the bounds need a zoom below `minZoom`, the fit lowers `minZoom` to
the fitting zoom. Pass `belowMinZoom: 'clamp'` to keep the floor instead; the
frame then stays centered on the bounds at `minZoom`.

Use `worldToScreen`, `screenToWorld`, `panBy`, `zoomAt`, and `fitBounds` for
coordinate and camera math.

## Small nodes

When a graph is zoomed out, no node gets smaller than 4 CSS pixels, and the
outline gets thinner so that the fill stays visible. A `minSize` in a node style
or style rule changes the limit. `minSize: 0` draws nodes in their exact size.
Fitting, labels, picking and exports use the drawn size.

A small node also reacts to a pointer up to 6 pixels from its center, before any
edge that runs there.

## Large nodes

Plain nodes grow with the zoom up to twice their size. From there on, zooming in
only adds space, so nodes that cover each other come apart. Up to zoom 2, nothing
is held back. Set another limit in CSS pixels with `maxSize` in the theme, a node
style or a style rule. `0` lets nodes grow without a limit:

```ts
engine.setStyleRules({
  nodes: [{ id: 'largest-size', appearance: { node: { maxSize: 32 } } }]
})
```

Edges end at the drawn border. Names, icons, badges, picking, fitting and exports
use the drawn size too, and a drawing of your own keeps its line widths. Nodes of
different sizes look alike once all of them reach the same limit. If size carries
a meaning, give each node a limit in proportion to its size, for example twice
its `radius * 2`.

Nodes with a size of their own keep growing with their content: cards, `fitLabel`
and nodes with a width and height. By default, so do nodes with an `image`, closed
groups, and nodes with a `radius` below 1, whose graph has a much smaller unit
than a pixel. If `minSize` is larger than `maxSize`,
`minSize` wins.

## Picking

`renderer.pick(point, snapshot?)` returns a typed node, edge, canvas, miss, or
null result. The Canvas renderer picks nodes first, then visible straight and
quadratic edges along their drawn, arrow-clipped paths. Edge tolerance is at
least six CSS pixels, independent of zoom, or half the visible stroke width.
Hidden, transparent, and zero-width edges are excluded. Edge pick distance uses
world units. Self-loops use the same visible loop for picking.

Interactions such as hover, clicks, and context menus consume pick results
instead of duplicating renderer hit testing.

### Raise active items

Set `raiseActiveItems: true` in `createGraphEngine` to paint selected, highlighted,
focused and hovered edges and selected nodes last within their respective layers. The
dragged node is painted above the other nodes, and the hovered edge above the other
edges. Each group keeps its relative graph order. When a layout gives the edges their
routes, active edges are raised without this option, because several routes can share
one line.
The engine also accepts `setRaiseActiveItems(true)` on a running graph
(for example through the React graph ref's `getEngine()`).

Paint and picking share this order. A node overlap hits the topmost
containing node, and equally distant edge hits favor the last painted edge.
Measured HTML cards use the same relative stacking order within their layer.
Graph-scope PNG and SVG exports from the live renderer preserve its last
rendered order. HTML overlays continue to sit above Canvas and are omitted
from these exports. The option defaults to false, and changing it leaves
source records, positions, and interaction state intact.

When engine-owned filters are active, use `engine.pick(point)`. It supplies the
current visible render snapshot, blocks stale-view picks, and decorates node or
edge hits with matching source provenance. Calling a renderer's cached private
snapshot directly cannot provide those view consistency guarantees.

## Layouts

Layouts consume immutable core graph snapshots and return plain result objects.
They do not mutate the store, mount DOM nodes, or depend on renderer or React
packages.

```ts
import {
  createCircularLayout,
  createForceLayout,
  createHierarchicalLayout
} from '@graphspotlight/layouts'

const circular = createCircularLayout({ radius: 160 })
const force = createForceLayout({ iterations: 120, seed: 1 })
const hierarchical = createHierarchicalLayout({
  direction: 'LR',
  rankSpacing: 100,
  nodeSpacing: 60
})
```

The current built-in layouts are:

- circular layout for deterministic snapshot-order placement
- bounded force layout backed by `d3-force`
- deterministic grid layout and an optional no-overlap pass
- hierarchical/DAG layout with the method of Dagre, with top-to-bottom,
  bottom-to-top, left-to-right, and right-to-left rank flow

Hierarchical layout is intended for dependency-style directed graphs. It
computes node centers and
[bend points for long edges](../guides/layouts.md#long-edges). Cyclic graphs,
disconnected components, self-loops, and parallel edges receive complete finite
positions, although a cycle necessarily prevents every edge from following the
selected rank direction.

With `keepOrder: true`, a changed graph is arranged
[in the order of the picture before](../guides/layouts.md#keep-the-order-when-data-changes).
For insertion into an existing acyclic dependency graph, use
[stable hierarchy insertion](stable-hierarchy-insertion.md) to retain preferred
or exact ranks and prior within-rank order through an explicit baseline.
Measured body packing can still move node centers.

The engine applies layout results when callers use `runLayout()` or
`applyLayoutResult()`.

See [layout artifact stages](layout-artifacts.md) for custom polylines and measured
label centers, including stage invalidation and renderer support. For one atomic
position → optional repair/packing → routing → labels computation, see
[layout composition](layout-pipeline.md).

## Examples

- `examples/vanilla/basic/`
- `examples/vanilla/force-layout/`
- `examples/performance/medium-graph/`
- `examples/react/explorer/` (select **Hierarchical** in the layout control)

For labels that need alternative positions, use the opt-in
[measured placement policy](automatic-label-placement.md). It checks actual
rendered paths and text bounds and reports suppressed conflicts or budget limits.
