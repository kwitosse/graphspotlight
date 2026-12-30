---
title: Automatic Label Placement in Graphs
description: Move node and edge labels to free positions to reduce overlaps, and control what happens to labels that do not fit.
---

# Automatic label placement

Automatic label placement moves node and edge labels to other positions to reduce overlaps. It is opt-in and best effort: a label that does not fit can be hidden.

Opt into alternative positions around visible nodes and connections:

```ts
import { CanvasGraphRenderer } from '@graphspotlight/renderer'

const renderer = new CanvasGraphRenderer({
  labels: {
    mode: 'placement',
    placementGap: 4,
    collisionPadding: 3,
    maxPlacementChecks: 20000,
    maxPlacementMs: 12
  }
})
```

Canvas measures glyph extents with the actual resolved font and middle baseline,
including the text outline. It tries eight positions around node bounds and
positions on either side of edge paths. Straight, curved, looped and accepted
layout routes share the renderer's geometry. Candidate rectangles avoid node
bodies/strokes, edge strokes/arrows and already accepted labels. Conservative
curve flattening includes its approximation error; bounding rectangles can
reject visually empty corners of nonrectangular nodes.

Dragging, selection, focus, hover and highlights get first choice, in that order.
Node labels precede edge labels on a tie. An emphasized label bypasses the normal
zoom threshold but still has to fit without collisions. Existing explicit
`layoutCenter` values are tried first. A layout artifact accepts them at one
reference camera, so when one is blocked at the current zoom the renderer gives
the label a second pass with its owner's own candidates, around the labels
already accepted, and reports `fallback: 'owner'` for it. Application
`screenOffset` positions stay fixed candidates. Hidden owners/styles,
labels below their zoom threshold, offscreen candidates and unresolved conflicts
are suppressed. Node/edge picking and source graph membership remain unchanged.

## Default behavior

Without a mode, the label of a hovered, focused, selected or dragged item always
shows. Labels of highlighted neighbors come next, followed by all others. They
show where they do not cover an earlier label.

Names below their nodes stay calm while the camera moves. A name that shows once
stays while you zoom in, and panning does not change which names show. For this,
a name waits until there is room for it beside every more important one, so a
crowded picture shows somewhat fewer names than would fit. This applies to the
default and the automatic mode with up to 10,000 labels. Names that grow with the
zoom (`worldSize`, or `sizeToNode` with `basis: 'screen'`) are chosen anew in
every frame. A label on an edge keeps its place along the edge while that is
free.

When names compete for the same place, the larger node wins, then the node with
more edges. A higher `label.priority` in a style or style rule goes before both:

```ts
import { createGraphEngine } from '@graphspotlight/engine'

const engine = createGraphEngine({
  graph: { nodes: [], edges: [] },
  styleRules: {
    nodes: [
      {
        id: 'customers-first',
        when: (node) => node.attributes?.kind === 'customer',
        appearance: { label: { priority: 1 } }
      }
    ]
  }
})
```

Zoomed far out, nodes that are still at least 10 pixels large keep their names.
Of the smaller ones, only the most important show theirs, so an overview of
thousands of nodes still has a few names to start from.

Edge labels also keep clear of nodes. If the middle of the edge is taken, the
label moves along the edge, and it hides if there is no free place. Set
`avoidNodeOverlap: false` to keep edge labels in the middle, or `true` to keep
node names away from other nodes, too.

The label of a merged edge, for example "3 links", stays visible as long as node
names do. Labels of single edges always need zoom 1 in graphs with more than 200
edges. In smaller ones they also show from zoom 0.35 on if the edge is long
enough on screen for the text. If you set `edgeMinZoom`, only that limit counts,
for both.

Text starts on the side of its first letter, so Hebrew and Arabic names need no
setting. `label.direction` in a theme or style fixes it to `'ltr'` or `'rtl'`.

Omitting the mode applies automatic suppression to ordinary labels.
Explicitly positioned labels with a screen offset, path anchor or layout center
stay eligible at low zoom and may overlap earlier labels. Setting
`mode: 'automatic'` also applies zoom and collision checks to those labels.
`minZoom` applies to node labels and `edgeMinZoom` to edge labels. The default
`minZoom` is 0.35 when you omit the mode and 0.65 when you set one. Below it, a
few important names still show. If you set `minZoom`, all of them hide there.
`placement` also uses these thresholds. `all` ignores both thresholds and
honors label and owner visibility and `showEdgeLabels`.

## Keep edge labels on their routes

Set `labels: { mode: 'placement', edgeLabelPlacement: 'on-path' }` to try
several centers along each ordinary edge's visible route. Node labels are
placed first. Edge label boxes avoid node bodies, placed node names, arrow
markers and supplied obstacles. They may overlap other edge labels and cross
strokes. Explicit path anchors, screen offsets and layout centers retain their
placement rules. `edgeOrientation: 'along-path'` and
`label.rotation: 'along-edge'` supply an exact first candidate and the upright
tangent at the midpoint. If that position is blocked, the route search can
move an ordinary label along the route while retaining that angle. Placement
still avoids node bodies and placed node names. An explicit per-label
`pathLabelOverlap: 'avoid'` also avoids earlier edge labels in this mode.

The default is `'around-path'`. A route may have no fitting tested position at
the current camera. The placement report marks that label as `conflict`, or
`budget` if the search runs out of checks or time.

## Rotate labels and control overlap

The renderer-wide `labels.edgeOrientation: 'along-path'` uses the path midpoint
and an upright tangent for ordinary edge labels. Exactly vertical paths use
+90°. Authored path anchors, screen offsets and layout centers keep their
positioning rules. Renderer-wide `labels.pathLabelOverlap: 'allow'` lets
eligible native path labels overlap and pass over other eligible paths.

Set these options in each label's style to control individual labels.

- `label.rotation: 'along-edge'` uses the geometry's exact midpoint in the
  default placement policy, including when an authored anchor also exists.
  Exactly vertical labels use +90° so
  text reads from top to bottom in either edge direction.
  `label.rotation: 'none'` keeps that label horizontal.
- `label.pathLabelOverlap: 'allow'` lets this along-edge label pass over
  earlier label boxes under the default placement policy, which also checks
  unrelated paths, node bodies, markers, obstacles, clipping and budgets.
  Its box still participates in later collision checks. The default
  per-label policy is `'avoid'` in `'around-path'` placement.
- For screen-sized labels, `label.backgroundStrokeWidth` sets a centered
  backing stroke in CSS pixels when `label.backgroundStroke` supplies the
  color. Zero hides the stroke.
  A label using an Alpha.2 style option gets a centered one-pixel default.
  Centered borders extend half the stroke beyond the backing rectangle, and
  contribute to picking, collision bounds and export extents. With
  `labels.worldSize`, the backing stroke scales with the resolved font and is
  drawn inside the measured label block.

## Inspect and reuse results

After a successful placement-mode render:

```ts
const report = renderer.getLabelPlacements()
// report.placements: id, owner, priority, status, screen/world centers, bounds
// report.checks and report.exhausted: null, 'checks', or 'time'
```

Each label reports `placed`, `hidden`, `zoom`, `conflict` or `budget`. Placed bounds
include measured text, halo and collision padding. Reports and nested coordinates
are immutable. Resize/unmount/destroy clear the report; subsequent renders
remeasure and replace it, including after camera, graph, route, style or interaction
changes. No label positions are written back into graph data.

The public `placeRenderLabels(snapshot, measureLabel, options)` utility exposes the
same policy for custom renderers and exports. Its metrics provider returns a
symmetric `{ width, height }` in CSS pixels around the middle-baseline center;
include any text halo in those dimensions. `resolveVisibleLabelIds` remains a
lightweight inspection helper and uses a conservative text estimator when no
Canvas is involved; its results are not a font-metric guarantee.

## Budgets and fonts

Defaults cap search at 20,000 rectangle/segment checks and 12 milliseconds, with
linear geometry preparation and label ordering overhead. Only nodes, edges and
labels near a candidate position count as checks. A map with 20 nodes and 30
labeled edges needs about 1,400 of them. A long explicit route also consumes
checks while generating candidates. Exhaustion suppresses the
remaining labels in stable priority/input order. Check-limited results are
repeatable for fixed inputs; elapsed-time limits can change the accepted prefix
across machines. This is bounded best-effort placement, not a hard frame-time or
all-labels-visible guarantee. Increase budgets deliberately for your diagram.

Labels are measured and placed again when a web font that they use has loaded.
Call `renderer.invalidateLabels()` after other font changes. This clears reused
metrics before requesting a render. Canvas measures the font currently available;
it does not monitor application styles. The
[routing and label example](../../vanilla/obstacle-routing/index.html) demonstrates
placement, exact edge picking, rerouting after movement and refresh after zoom.

## Long names

A node name of more than 48 characters continues on the next line. It gets up to
three lines, each about 18 times as wide as the font size, and ends with an
ellipsis when there is more. The tooltip shows the full name. Layouts and the
first fit make room for the lines. Set `maxWidth` or `maxLines` in the label
style to decide yourself; `maxLines: 1` keeps every name on one line.

## Node label readability

Every label is painted with a halo in the label backplate color, or the theme
background, so edges and outlines do not run through glyphs. The halo defaults
to `max(4, fontSize / 2.4)` CSS pixels on node labels and `max(3, fontSize / 3)`
on edge labels. On an edge wider than 2 pixels it grows with the edge, up to 8
pixels, so the line does not show between two words. Set `labels.haloWidth` to
use one width for all labels, or `0` to turn the halo off. Canvas, PNG and SVG export use the same width.

In `all` and `automatic` modes a node's default label sits below the node's
outer stroke edge with a `max(6, fontSize * 0.75)` gap. If your application draws
selection or focus rings outside the node, reserve their room with
`labels.nodeGap` and draw them in a layer with `order: 'decoration'`, which
paints after nodes but before labels. `placement` mode keeps using
`placementGap`.

`labels.sizeToNode` scales node label fonts with node size:
`fontSize * clamp(nodeSize / reference, min, max)` with defaults `reference: 32`,
`min: 0.85` and `max: 1.6`. The default `basis: 'world'` ignores zoom, so text
keeps its screen size while large and small nodes get proportionate labels;
`basis: 'screen'` follows the drawn node size within the same clamp. It is off
by default and changes only node labels.

```ts
import { CanvasGraphRenderer } from '@graphspotlight/renderer'

new CanvasGraphRenderer({
  labels: {
    mode: 'automatic',
    nodeGap: 12,
    sizeToNode: { basis: 'screen' }
  }
})
```

## World units for labels, edge strokes and interaction outlines

Use world units when labels and native edge widths should grow with the
diagram. A floor keeps the overview legible and a font ceiling limits how
much space a label takes when zoomed in.

```ts
import { CanvasGraphRenderer } from '@graphspotlight/renderer'

const renderer = new CanvasGraphRenderer({
  labels: {
    worldSize: { minPixels: 8, maxPixels: 44, minBackgroundStrokePixels: 0.75 }
  },
  worldEdgeStroke: { minPixels: 2 },
  worldInteractionNodeStroke: { minPixels: 3 }
})
```

`labels.worldSize` sets the native node and edge label font, including
additional labels registered with `engine.setAdditionalLabels()`, to
`clamp(fontSize × zoom, minPixels, maxPixels)`. Omit either limit for an open
bound. Line height, maximum text width, background padding and
`backgroundStrokeWidth` use the same proportion. The background border
defaults to width 1 when it has a color; width 0 disables it. The optional
border minimum applies inside the measured block. This policy takes precedence
over `labels.sizeToNode` and is independent of node size. Explicit halo widths,
placement gaps and screen offsets still use CSS pixels.

Use `backgroundInsets: { left: 14, right: 2 }` in a label style to make the
label backing asymmetric. Unspecified sides use `backgroundPadding`, which
defaults to zero. Each inset shares the label's unit policy. The measured
backing and the text offset are shared by Canvas, picking, placement and SVG.

Canvas drawing, the WebGL label layer, collision and placement, label picking,
and Canvas PNG and SVG export use the resolved sizes. PNG pixel ratio controls
bitmap resolution. SVG graph or selection exports with an explicit `scale`
resolve sizes at that scale. Supply label size tokens once through the graph
style or theme and change the camera as usual.

`worldEdgeStroke` applies to native edges in Canvas and WebGL, including
WebGL's Canvas fallback. Set it on either renderer constructor or on
`createGraphRenderer()`. For a positive stroke the width is
`max(strokeWidth × zoom, minPixels)` in CSS pixels. The minimum defaults to
zero. Zero-width strokes stay hidden. The rendered width also informs edge
picking. Node body clipping, dash lengths, explicit markers and custom edge
painters such as Waterpipe retain their existing contracts.

Canvas exposes `worldInteractionNodeStroke` for native outlines on selected,
highlighted, hovered, focused and dragged nodes. It scales the effective
outline after style resolution. Idle outlines keep their CSS-pixel widths.
Node picking and connection endpoints follow the node body, and label
placement and export bounds account for the visible outline. The option
belongs to `CanvasGraphRenderer`. WebGL node outlines use CSS pixels on both
its GPU and fallback paths. The GPU uses a signed-distance outline, which
blends polygon corners differently from the Canvas path and its miter joins.

A Canvas visual that augments a measured node keeps its native outline and
body picking. With `measuredBody: 'replace'`, the visual supplies its own
outline and point picking while the measured body still clips native edges.
The world outline option only scales the native outline.

PNG and SVG use the same widths as the native Canvas paint at the output
scale. For a graph or selection export with an explicit `scale`, the renderer
recomputes stroke widths at that scale. The pixel ratio changes bitmap
resolution independently of CSS widths. Omitting the world options keeps
the CSS-pixel defaults.

<a href="../../storybook/?path=/story/native-world-strokes--compare-renderers" target="_self">Compare native strokes and trigger the WebGL Canvas fallback in Storybook</a>.
