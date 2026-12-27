# @graphspotlight/renderer

Draws GraphSpotlight graphs on Canvas, including labels, styles, picking, and
image and SVG export.

**Stability:** stable candidate, one of the six core packages. The API can still
change during the public alpha.

[Website](https://graphspotlight.dev/) · [Docs](https://graphspotlight.dev/docs/) · [Examples](https://graphspotlight.dev/gallery/) · [GitHub](https://github.com/kwitosse/graphspotlight)

## Install

```sh
npm install @graphspotlight/renderer @graphspotlight/engine
```

Using React? Start with
[`@graphspotlight/react`](https://www.npmjs.com/package/@graphspotlight/react),
which installs both packages. This is a public alpha. APIs can change between releases, so pin the exact version.

## Canvas 2D Renderer

`CanvasGraphRenderer` is the first concrete renderer. It owns one `<canvas>`
element inside the container passed to `mount`, uses Canvas 2D drawing
primitives, and implements the public `GraphRenderer` lifecycle.

`setVisuals({ node, edge })` installs pure custom bounds/draw/hit callbacks;
`invalidateVisuals()` refreshes captured application state and picking indexes.
Node visuals may reach past their node body. Expanded rectangle bodies and
virtualized HTML cards are available through
[measured HTML nodes](../../docs/concepts/measured-html-nodes.md).
`distanceToEdgePath` exposes the same
resolved-path distance used by built-in picking for custom edge hit tests.
[Ready-made styles](../../docs/concepts/ready-made-styles.md) such as
`createMetricCardVisual`, `createPieVisual` and `createFlowEdgeVisual` need no
drawing code.
See the [custom Canvas guide](../../docs/concepts/custom-canvas-visuals.md)
and the Custom visuals toggle in the node shapes example.

`createCanvasImageCache` adds shared, reference-owned image loading with entry
and retained-pixel budgets, cancellation/retry and CORS/export-readiness checks.
Reusable image, icon, ring, meter and badge visuals use the same bounded hooks.
See [managed visual assets](../../docs/concepts/managed-visual-assets.md) for
ownership, invalidation wiring and deterministic failure/export behavior.

`createHtmlNodeLayer` mounts measured, virtualized cards through a structural
engine measurement host; no engine dependency is introduced here. HTML remains
omitted from bitmap capture with a canonical Canvas rectangle fallback. Try the
React/vanilla cards example (`examples/react/html-nodes/`).

Minimal usage:

```ts
import { createGraphEngine } from '@graphspotlight/engine'
import { CanvasGraphRenderer, createViewport } from '@graphspotlight/renderer'

const renderer = new CanvasGraphRenderer()
const engine = createGraphEngine({
  graph: {
    nodes: [
      { id: 'a', label: 'Alpha', position: { x: -40, y: 0 } },
      { id: 'b', label: 'Beta', position: { x: 40, y: 0 } }
    ],
    edges: [{ id: 'ab', source: 'a', target: 'b', label: 'connects' }]
  },
  renderer,
  viewport: createViewport({ width: 640, height: 360 })
})

renderer.resize({ width: 640, height: 360 })
engine.mount(document.querySelector('#graph')!)
```

The renderer clears and paints the snapshot background, then draws edges,
basic directed arrowheads, nodes, and resolved labels in a stable order. It
uses `worldToScreen` for placement and stores a device-pixel-ratio-adjusted
canvas backing size during `resize`.

Image export is available from the Canvas renderer after it has rendered at
least one snapshot:

```ts
const image = renderer.exportImage({ type: 'image/png' })

console.log(image.width, image.height, image.backgroundColor)
```

This exports the current viewport from the Canvas backing store. `width` and
`height` are backing-pixel dimensions, `displayWidth` and `displayHeight` are
CSS-pixel dimensions, and `pixelRatio` records the ratio used for the backing
store. The background is the rendered snapshot theme background. Pass
`scope: 'graph'` to export the whole visible graph without moving the camera.
See [bounded bitmap export](#bounded-bitmap-export).

Edge, arrow, and label behavior:

- straight edges render as one Canvas line segment
- curved edges use a quadratic curve when `edge.style.curved` is true
- parallel and reciprocal edges receive separate, stable quadratic routes
- self-edges render as loops; additional loops expand away from the node
- directed edges draw an end arrowhead only when `edge.style.arrow.end` is true
- arrowhead tips are offset from the target node radius when the target node is
  present in the render snapshot
- node labels are placed below the resolved node radius with a small font-scaled
  gap
- edge labels follow the midpoint of the actual line, curve, or loop route
- hidden or empty labels are skipped
- a background-color halo keeps text legible where routes pass underneath it

Drawing, labels, arrow direction, and picking share the same derived route.
Derivation never modifies graph records or the renderer snapshot.

By default, labels that would cover each other are left out. Larger nodes keep
their name first, or nodes with a higher `label.priority` in their style. When
the view is zoomed far out, only a few names stay. Pass `labels: { mode: 'all' }` to draw every
label. You can also tune the default:

```ts
const renderer = new CanvasGraphRenderer({
  labels: {
    mode: 'automatic',
    minZoom: 0.65,
    edgeMinZoom: 1,
    collisionPadding: 3,
    showEdgeLabels: true
  }
})
```

Automatic mode keeps dragging, selected, focused, hovered, and highlighted
labels ahead of ordinary labels. Explicit `label.visible: false` always wins.
Set `showEdgeLabels: false` to suppress edge labels at every zoom.

Current limits:

- `pick(point, snapshot?)` tests visible nodes first, then the rendered edge
  routes, and returns a typed canvas result when neither is hit.
- `exportImage(options?)` is Canvas-only and exports the current viewport unless
  you pass a `scope`. It fails if called before mount or before the first render.
  Supported requested
  types are `image/png`, `image/jpeg`, and `image/webp`; browsers may fall back
  to PNG for unsupported encoders, and the returned `type` reports the detected
  data URL type.
- resize scheduling, `ResizeObserver`, and animation-frame invalidation belong
  to `TASK-033`.
- styling is limited to already-resolved snapshot fields. Broad style and theme
  resolution is intentionally small for V0.1.

## Styling And Themes

`@graphspotlight/renderer` owns the V0.1 style and theme model. The public helpers are
pure and framework-agnostic:

- `resolveRenderTheme(theme?)`
- `resolveNodeStyle(input)`
- `resolveEdgeStyle(input)`
- `resolveLabelStyle(input)`
- `resolveInteractionStyles(input?)`
- `mergeInteractionRenderState(input?)`

The style priority order is:

1. built-in default theme tokens
2. user-provided theme overrides
3. explicit item style overrides
4. interaction overlays

Interaction overlays apply in this order: dimmed context, programmatic
highlight, hover, focus, selection, active drag. Later overlays win for the
same property only, so highlighting can reduce unrelated context without
overwriting pointer or selection feedback. A hidden label stays hidden when it
is highlighted.

Graph data can opt into item-level style overrides through the project-owned
attribute key:

```ts
import { GRAPHORA_STYLE_ATTRIBUTE } from '@graphspotlight/renderer'

const graph = {
  nodes: [
    {
      id: 'service-api',
      label: 'API',
      attributes: {
        [GRAPHORA_STYLE_ATTRIBUTE]: {
          fill: '#16a34a',
          radius: 24,
          label: { visible: true, fontSize: 14 }
        }
      }
    }
  ],
  edges: [
    {
      source: 'service-api',
      target: 'database',
      attributes: {
        [GRAPHORA_STYLE_ATTRIBUTE]: {
          stroke: '#475569',
          strokeWidth: 3,
          arrow: { end: true, size: 10 }
        }
      }
    }
  ]
}
```

This is deliberately not a selector engine. V0.1 supports node fill, stroke,
stroke width, radius, opacity, visibility; edge stroke, stroke width, opacity,
visibility, curved flag, arrow end settings; and label fill, font family, font
size, font weight, and visibility.

## Reusable Light And Dark Presets

Import `GRAPHORA_LIGHT_THEME` or `GRAPHORA_DARK_THEME` from
`@graphspotlight/renderer` and pass it directly as `createGraphEngine({ theme })`.
Light is the canonical `DEFAULT_RENDER_THEME`; both presets and all nested
objects are frozen. Resolution copies caller overrides into immutable tokens.

```ts
import { createGraphEngine } from '@graphspotlight/engine'
import { GRAPHORA_DARK_THEME } from '@graphspotlight/renderer'

const engine = createGraphEngine({
  graph,
  renderer,
  theme: {
    ...GRAPHORA_DARK_THEME,
    node: { ...GRAPHORA_DARK_THEME.node, radius: 22 },
    edge: {
      ...GRAPHORA_DARK_THEME.edge,
      arrow: { ...GRAPHORA_DARK_THEME.edge.arrow, size: 10 }
    }
  }
})
```

Spread each nested object you override to retain the remaining preset tokens.
Passing only `node: { radius: 22 }` replaces that input object; omitted fields
then fall back to built-in light defaults. Nested arrow overrides work the same
way. No merge helper is needed for the existing small token surface.

A node's explicit `GRAPHORA_STYLE_ATTRIBUTE` fill still wins over the preset
fill. Interaction overlays remain higher priority. Their built-in colors come in
a light and a dark set, picked from the theme's `backgroundColor`, or from the
label color if the background is transparent. `renderColorScheme(theme)` returns
the set that applies. Your own `interactionStyles` are the same for both. Presets do
not follow OS color preferences. Call `engine.setTheme(theme)` to switch later.

`haloWidth` on nodes and edges paints a soft glow in the stroke color. Edge
labels take `edgeLabel` from the theme; omitted fields follow `label`.

The custom-styles vanilla example compares both presets and toggles path
highlighting. Themes remain renderer configuration, with no new package or
React provider. A future `@graphspotlight/themes` package needs multiple renderer
consumers, larger collections, palette dependencies or external reuse demand;
see ADR `0020` in the product workspace.

## Renderer Contract

`@graphspotlight/renderer` now exposes the public `GraphRenderer` contract. The
contract is framework-agnostic and does not import React.

Renderer lifecycle:

- `mount(container)` attaches renderer-owned resources to an `HTMLElement`.
- `resize(size)` accepts the shared `ViewportSize` shape.
- `render(snapshot)` receives a renderer-ready `RenderSnapshot`.
- `pick(point, snapshot?)` returns a typed node, edge, canvas, or miss result,
  or `null` when a renderer chooses not to report a result.
- `unmount()` releases mounted resources while keeping the renderer reusable.
- `destroy()` is optional and releases final renderer resources.

`RenderSnapshot` is resolved drawing input. It contains:

- `viewport`: current `ViewportState`
- `nodes`: render nodes with graph identity, world position, size/radius,
  optional labels/data/attributes, resolved node style, and `needsLayout`
- `edges`: render edges with graph identity, endpoint identity, resolved
  endpoint world points, optional labels/data/attributes, direction, and style
- `labels`: resolved label items owned by nodes or edges
- `theme`: default resolved theme values for V0.1
- `interaction`: hover, selection, focus, and drag state for draw passes
- `version`: compatible optional source version for cache invalidation
- `sourceVersion`: explicit canonical source snapshot version
- `view`: optional visible-view ID and membership version

Renderers should not accept raw graph input directly. Raw graph parsing,
normalization, mutation, and store snapshots remain outside the renderer
package. The engine is responsible for adapting core graph snapshots into
renderer-ready snapshots before calling `render`.

The current contract defines the API shape only. It does not implement Canvas
drawing, render scheduling, hit-test algorithms, interactions, layouts, React
bindings, or custom visual plugins.

## Viewport Model

The current implementation exposes pure viewport state and coordinate utilities.
These utilities do not depend on DOM, Canvas, or browser globals.

Coordinate convention:

- World coordinates are graph coordinates.
- Screen coordinates are pixel coordinates relative to the top-left of the render surface.
- Positive `x` moves right.
- Positive `y` moves down.
- `zoom` is pixels per world unit.
- `center` is the world coordinate shown at the center of the viewport.

Public viewport helpers:

- `createViewport`
- `setViewport`
- `worldToScreen`
- `screenToWorld`
- `panBy`
- `zoomAt`
- `fitBounds`
- `clampZoom`
- `clampViewportZoom`

`setViewport`, `zoomAt`, and `fitBounds` clamp zoom to the viewport's
`minZoom` and `maxZoom`.

`panBy` accepts a screen-space drag delta. A drag delta of
`{ x: 10, y: 0 }` at zoom `1` moves the viewport center to the left by `10`
world units, so visible world content follows the drag direction.

`fitBounds(null)` returns the current viewport normalized through the same
validation and clamping path. Zero-size bounds center on the point and use the
clamped maximum zoom.

## Built-in node shapes

Set `theme.node.shape` or `attributes['graphora:style'].shape` to `circle`
(default), `ellipse`, `square`, `rounded-rect`, `pill`, `diamond`, `triangle`,
`pentagon`, `hexagon` or `octagon`. Without an own size, the radius defines the
size. `ellipse`, `pill`, `rounded-rect` and the polygons fill the width and
height of a sized node. A sized `circle` or `diamond` is drawn as a rectangle.
Custom drawing code can read the body of a node from `paintedNodeShape`,
`nodeBodyExtent`, `nodeBodyBoundary` and `NODE_SHAPE_OUTLINES`. Fill, stroke, opacity, labels
and interaction emphasis continue to compose normally; interaction overlays
cannot switch shapes.

`theme.edge.shape` and edge style attributes accept `line`, `curve`,
`curve-horizontal` and `curve-vertical`. The last two draw an S-curve between
the facing sides of two nodes, for example in a left-to-right hierarchy. Without
a gap between those sides they fall back to a line. Routes with bends win over
both.
The existing `curved` flag remains supported; when both occur in one input,
`shape` wins. Parallel/reciprocal routes and self-loops still route automatically.

Use `isBuiltInNodeShape(value)` and `isBuiltInEdgeShape(value)` to validate
untyped inputs. Unknown values resolve to circle/line. The immutable
`BUILT_IN_NODE_SHAPES` and `BUILT_IN_EDGE_SHAPES` arrays support application
controls; arbitrary Canvas callbacks are intentionally outside this registry.

Drawing, fill picking and endpoint clipping share geometry. Stroke outside the
fill is excluded from picking and clipping. Labels and layout bounds retain
the current radius-based policy; independent engine dimensions, image nodes,
icons and custom visual callbacks are future work. See the vanilla node-shapes
example for all forms with directed, reciprocal and self-loop edges.

## Explicit layout geometry

Optional `RenderEdge.route` supplies a world-space center-anchored polyline. Canvas
clips endpoint legs and shares its resolved segments across draw, pick, arrows,
fallback labels and bitmap export. `RenderLabel.layoutCenter` overrides automatic
anchor selection with centered screen-sized text; visibility and collision policy
still apply. Edges without usable routes keep the existing line/curve/loop fallback.
See [layout artifacts](../../docs/concepts/layout-artifacts.md).

## Immutable scenes and spatial picking

The engine prepares snapshots with `freezeRenderSnapshot`. Direct renderer users
can call this helper to copy and freeze rendering geometry, styles and camera
state while retaining opaque application data and attributes. Reuse the returned
snapshot until rendering fields change; then prepare a new snapshot. Arbitrary
mutable snapshots remain supported through the uncached reference path.

Canvas retains one prepared scene, reuses edge geometry, lazily indexes picking
candidates and skips offscreen primary shapes. Precise hit testing and original
draw/tie order are preserved. Labels retain their full placement pass, including
visible labels whose owners are offscreen. Camera, graph, style, interaction or
view changes produce a new engine snapshot and replace the cache. Unmount and
destroy release the retained snapshot and scene; implicit picking after unmount
returns the canvas until a new snapshot is rendered.

## Measured alternative label positions

`labels: { mode: 'placement' }` measures actual Canvas text bounds and searches
positions around visible nodes and edge paths. Priorities, deterministic check
limits and a time cutoff produce explicit placement/suppression diagnostics.
`getLabelPlacements()` exposes the latest immutable report; resize/unmount/destroy
clear it. `placeRenderLabels(snapshot, measure, options)` exposes the same policy
with an application metrics provider. See
[automatic label placement](../../docs/concepts/automatic-label-placement.md)
for defaults, fonts, candidate limits and explicit layout centers.

Use `exportSvg({ includeLabelPlacementBudget: true })` to receive
`labelPlacementBudget` when the final SVG placement pass reaches its time or
work limit and omits labels. The report gives the limit and `omittedCount`.
Hidden labels, zoom suppression and collision omissions are separate
placement outcomes. Default exports keep their existing result shape, and
the option preserves SVG contents and placement limits. The obstacle routing
example (`examples/vanilla/obstacle-routing/`) displays the diagnostic.

## Edge dashes and endpoint markers

Edge styles accept bounded `strokeDash`/`strokeDashOffset` in CSS pixels and
independent `startMarker`/`endMarker` shape/size configurations. Canvas, SVG,
culling, label obstacles and edge picking share immutable marker primitives;
dash gaps remain part of the same selectable relationship. Legacy end arrows
remain the fallback. See [styling](../../docs/concepts/styling.md) and the
PNG/SVG example (`examples/vanilla/image-export/`)
for limits, precedence and the opt-in control.

`OnDemandCanvasGraphRenderer` is `CanvasGraphRenderer` for a smaller first
download. It loads the code for crossing jumps, style transitions and edge flow
when options for one of them are first set. The framework components use it. See
[bundle size](../../docs/concepts/bundle-size.md).

`CanvasGraphRenderer({ crossings: { enabled: true } })` adds bounded crossing
jumps to built-in paths. `setEdgeCrossings` replaces the policy, while
`getEdgeCrossings` reports the last live paint's accepted bridges and omissions.
An opaque halo is required; custom edge visuals are excluded. PNG/SVG return
their own optional `edgeCrossings` diagnostics without changing live picking.
Reports describe a bounded display policy, not a graph crossing analysis.
The PNG/SVG example includes a crossing fixture with half-transparent edges.

`CanvasGraphRenderer({ styleTransitions: { enabled: true } })` optionally blends
resolved native `node.fill`, `node.stroke` and `edge.stroke` colors. The default
180ms transition follows the existing style/interaction priority and retargets
from the visible color. Geometry, opacity, selection and accessible text update
immediately. `setStyleTransitions` replaces validated options;
`finishCurrentStyleTransitions` finishes the latest targets on the next paint.
`getStyleTransitionReport` describes the last successful paint.

Opaque hex, black/white and a strict numeric rgb/rgba subset interpolate in
encoded sRGB. Unsupported/nonopaque paints stay canonical, with diagnostics.
Custom visuals and DOM contents are excluded. Defaults bound active owners to
500, channels to 1000 and inspected snapshot items to 20000; hard ceilings are
2000, 4000 and 100000. Overflow snaps without queuing. Hidden/Reduced Motion
finishes colors; flow and color transitions share the existing host scheduler
and one mounted environment scope. PNG/SVG freeze one published sample without
advancing live state. The same
PNG/SVG example (`examples/vanilla/image-export/`)
includes explicit color controls. See [styling](../../docs/concepts/styling.md)
for configuration and limitations.

## Label formatting

Plain-text labels support explicit breaks, bounded wrapping/ellipsis, line height, backing and explicit LTR/RTL shaping. `layoutLabelText` and
`resolveRenderLabelLayouts` share measured blocks across drawing and placement.
With `maxWidth`, lines break at spaces, after hyphens, between Chinese and
Japanese characters except before closing marks, and between Thai, Lao, Khmer and
Burmese words. A longer word breaks between two letters.
See [label formatting](../../docs/concepts/styling.md) and the
runnable style example (`examples/vanilla/custom-styles/`).
Await font readiness and call `renderer.invalidateLabels()` after font changes.
The internal live metric LRU bounds both entries (16384) and serialized-key UTF-16
units (262144); oversized keys above 4096 units are measured without caching.
These are key/entry bounds, not a heap-memory guarantee. Unmount/destroy and
explicit invalidation clear it; detached exports use separate temporary caches.

Additional presentation labels share this layout and export pipeline. Enable
`labels.pickable` for owner picks carrying independent `label` hit metadata, or
inspect them explicitly with `pickLabel`. Owner click/context-menu/tooltip events
retain their existing types and forward the metadata. See the same formatting
guide for registry identity, offsets, ownership reports and companion navigation.

## Display detail

Use [display detail](../../docs/concepts/display-detail.md) for explicit runtime
modes, zoom/count hysteresis and direct renderer policy decisions.

## Custom layers

`CanvasGraphRenderer.addLayer` installs Canvas or HTML definitions with scoped
mount resources and enable/disable/dispose handles. See [custom layers](../../docs/concepts/custom-layers.md)
for coordinates, ordering, input ownership, invalidation and export omissions.

## Optional edge corridors

Optional `createEdgeBundlingRenderer(base, options)` derives inspectable shared
route corridors while preserving original edge identity, direction and source
provenance. It forwards existing renderer capabilities, applies the same routes
to picking/export and restores original connections for focus. The conservative
default edge budget avoids expensive large cold derivations. See
[edge bundling](../../docs/concepts/edge-bundling.md) for raw dense measurements,
bounded fallbacks and the explicit overlap-picking policy.

## Bounded bitmap export

`exportImage()` preserves the live viewport capture. Pass `scope: 'graph'` or
`scope: 'selection'` with `pixelRatio`, `padding`, `backgroundColor`, `layers` and
`assets` to repaint a detached bitmap without changing camera, picking or source
positions. Graph scope exports the current visible grouped/filtered snapshot.
Selection accepts visible `nodeIds`/`edgeIds` or uses the current selection.
HTML layers are omitted with metadata; arbitrary Canvas layer extents can clip
to the graph crop. Managed resource fallbacks can be reported or rejected.
Finite allocation limits apply before backing-store creation. See
[bitmap export](../../docs/concepts/bitmap-export.md) for limits and policies.

`exportSvg()` emits a standalone vector document from the same scopes and shared
geometry/label layout. Custom visual/layer `svg` hooks return a safe primitive
AST; unsupported custom visuals can be omitted, rejected or explicitly embedded
as bounded per-visual PNGs. HTML stays omitted with metadata. See
[SVG export](../../docs/concepts/svg-export.md) for safety, fonts and limits.

`exportGraphPdf()` from `@graphspotlight/renderer/pdf` turns the same drawing into
a PDF in the browser. It is a separate entry point, so only apps that import it
load it. See [PDF export](../../docs/concepts/pdf-export.md) for fonts.

## App-owned annotations

`createGraphAnnotations` owns a validated immutable note document separately from
graph records, labels and SavedView v1. Node/edge anchors follow original-source
provenance; world anchors retain explicit coordinates. `createGraphAnnotationLayer`
uses shared measured plain text for Canvas and SVG. Missing owners retain their
notes; optional export layers keep their existing crop boundaries. The
[annotation guide](../../docs/concepts/annotations.md) covers limits, persistence,
font invalidation and the accessible editor from interactions. Try the opt-in
export example (`examples/vanilla/image-export/`).

## Directed activity flow

`setEdgeFlow` explicitly registers active original directed source relationships;
visible native end triangles retain direction while paused. The optional frame
capability uses the existing engine scheduler, with no renderer RAF/timer. R08
arcs and bundled routes share the actual displayed path and bounded distance
tables. Pause/Hidden/Reduced Motion release frame demand. PNG/SVG export one
frozen phase without replacing live report/clock state. See
[activity flow](../../docs/concepts/edge-flow.md) for work limits and the opt-in
export example (`examples/vanilla/image-export/`).

For a bitmap of the graph or selection independent of the live camera, pass
`{ scope: 'graph', scale: 1, pixelRatio: 2 }` to `exportGraphImage()`.
`scale` is a positive, finite world-to-CSS scale (as for SVG), and
`pixelRatio` controls bitmap density. The offscreen export does not move the
camera or emit camera updates. The existing allocation ceilings still apply;
viewport export is unchanged and does not accept a detached scale.

An HTML layer with `input: 'exclusive'` can set `wheel: 'graph'` to allow
graph zoom over its controls without sharing pointer or keyboard input.
Leave it unset for normal exclusive behavior, especially when the layer's
contents need to scroll or handle the wheel themselves.

### Edge label orientation

Set `labels: { edgeOrientation: 'along-path' }` on `CanvasGraphRenderer` to center ordinary edge labels at the rendered path's arc-length midpoint and keep their text upright. The default is horizontal. Explicit path anchors, screen offsets, and layout centers retain their authored placement. Curves use the placement engine's sampled path. Collision checks first compare screen-axis envelopes, then test the oriented blocks including collision padding. Blocks that only touch can both be placed. Picking checks the rotated block itself. Use label style `backgroundFill`, `backgroundPadding`, and `backgroundStroke` for a filled backing with a one-CSS-pixel inset border.
