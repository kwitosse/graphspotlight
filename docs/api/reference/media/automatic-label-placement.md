# Measured automatic label placement

Opt into alternative positions around visible nodes and connections:

```ts
const renderer = new CanvasGraphRenderer({
  labels: {
    mode: 'placement',
    placementGap: 4,
    collisionPadding: 3,
    maxPlacementChecks: 10000,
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

The default `all` mode and existing `automatic` suppression mode remain available.
`placement` is a separate opt-in policy for diagrams that need alternatives.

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

Set these options in each label's style to use the NetExplorer pilot controls.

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
- `label.backgroundStrokeWidth` sets a centered backing stroke in CSS pixels
  when `label.backgroundStroke` supplies the color. Zero hides the stroke.
  A label using an Alpha.2 style option gets a centered one-pixel default.
  Centered borders extend half the stroke beyond the backing rectangle, and
  contribute to picking, collision bounds and export extents.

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

Defaults cap search at 10,000 rectangle/segment checks and 12 milliseconds, with
linear geometry preparation and label ordering overhead. A long explicit route
also consumes checks while generating candidates. Exhaustion suppresses the
remaining labels in stable priority/input order. Check-limited results are
repeatable for fixed inputs; elapsed-time limits can change the accepted prefix
across machines. This is bounded best-effort placement, not a hard frame-time or
all-labels-visible guarantee. Increase budgets deliberately for your diagram.

Wait for the fonts your application uses before rendering (`document.fonts.ready`
for already requested document fonts), and call `renderer.invalidateLabels()`
after later font loads or font changes. This clears reused metrics before
requesting a render. Canvas measures the font currently available; it does not download
fonts or monitor application styles. The
[routing and label example](../../vanilla/obstacle-routing/index.html) demonstrates
placement, exact edge picking, rerouting after movement and refresh after zoom.

## Node label readability

Every label is painted with a halo in the label backplate color, or the theme
background, so edges and outlines do not run through glyphs. The halo defaults
to `max(3, fontSize / 3)` CSS pixels; set `labels.haloWidth` to widen it or `0`
to turn it off. Canvas, PNG and SVG export use the same width.

In `all` and `automatic` modes a node's default label sits below the node's
outer stroke edge with a `max(5, fontSize * 0.4)` gap. If your application draws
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
new CanvasGraphRenderer({
  labels: {
    mode: 'automatic',
    nodeGap: 12,
    sizeToNode: { basis: 'screen' }
  }
})
```
