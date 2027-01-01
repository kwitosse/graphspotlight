---
title: Graph Themes and Style Overrides
description: Reference for themes, light and dark presets, per-item style overrides and hover and selection styles of nodes and edges.
---

# Themes and styles

Set themes, per-item overrides and interaction styles for nodes and edges.
Styling belongs to the renderer and works with any framework.

The engine combines
graph data, theme inputs, explicit item overrides, and interaction state into
resolved render snapshots.

## Ready-made color themes

Five sets of colors give a graph its own look. Each has a light and a dark
mode. Sizes, shapes, fonts and positions stay as they are, and the default look
only changes if you pass a theme.

| Function              | Look                                                          |
| --------------------- | ------------------------------------------------------------- |
| `createFjordTheme`    | Cool teal on a pale blue or deep sea background               |
| `createMeadowTheme`   | Fresh green on a leafy white or forest background             |
| `createEmberTheme`    | Warm orange on cream or dark brown                            |
| `createOrchidTheme`   | Bright violet on a soft white or night purple background      |
| `createGraphiteTheme` | Quiet gray, so that only groups and active items have a color |

```tsx
import { Graph, type GraphProps } from '@graphspotlight/react'
import { createFjordTheme } from '@graphspotlight/renderer'

export function Network({
  graph,
  dark
}: Pick<GraphProps, 'graph'> & { dark: boolean }) {
  const { theme, interactionStyles } = createFjordTheme(dark ? 'dark' : 'light')
  return (
    <Graph
      graph={graph}
      theme={theme}
      interactionStyles={interactionStyles}
      style={{ height: 400 }}
    />
  )
}
```

The same call always returns the same object, so you can make it while
rendering. Without a framework, pass both parts to `createGraphEngine`. Switch
later with `engine.setTheme` and `engine.setInteractionStyles`.

Each theme also has colors for your own marks and panels:

- `colors`: six fills for groups or categories, in a fixed order. Use them with
  [`createCategoricalStyleScale`](style-scales.md), or as `colors` of
  `createAnalysisStyles`. Put more than six groups under one neutral color.
- `status`: `good`, `warning` and `critical`. Add a symbol or a word, so that the
  color is not the only sign.
- `surface`: `fill`, `border`, `text` and `mutedText` for cards and tooltips.

Automated tests check every theme. Text has a contrast of at least 4.5:1, node
labels 7:1, and nodes and edges 3:1 against the background. The six colors, the
status colors and the outlines for highlight, focus and selection each stay
apart in simulations of red, green and blue color blindness. Simulations are
no substitute for a test with people, so keep labels or a legend.

An app only ships the themes it imports.

<a href="/storybook/?path=/story/color-themes--pick-colors" target="_self">Try the themes</a>,
<a href="/storybook/?path=/story/color-vision--check-colors" target="_self">see them as color-blind people do</a>
or <a href="/storybook/?path=/story/graph-builder--build-your-look" target="_self">combine them with a layout and styles</a>.

## Atlas for service maps and diagrams

Atlas is an opt-in light or dark preset in `@graphspotlight/renderer`.
It leaves the default theme, existing icon visuals and host interaction
palettes unchanged. Choose the appearance explicitly and keep the layers
you need.

```ts
import { createGraphEngine } from '@graphspotlight/engine'
import { CanvasGraphRenderer, createAtlasTheme } from '@graphspotlight/renderer'

const { labels, icons, theme, interactionStyles, styleRules } =
  createAtlasTheme('light')
const renderer = new CanvasGraphRenderer({
  labels,
  visuals: { node: (node) => (node.id === 'api' ? icons.server : null) }
})
const engine = createGraphEngine({
  renderer,
  theme,
  interactionStyles,
  styleRules,
  graph: {
    nodes: [
      { id: 'api', label: 'API', position: { x: -85, y: 0 } },
      { id: 'db', label: 'Ledger', position: { x: 85, y: 0 } }
    ],
    edges: [
      { id: 'write', source: 'api', target: 'db', label: 'write' },
      { id: 'ack', source: 'db', target: 'api', label: 'ack' }
    ]
  }
})
engine.mount(document.querySelector<HTMLElement>('#graph')!)
engine.render()
```

Give the host a nonzero size. To use your own tokens, spread overrides last
within each group, e.g. `node: { ...theme.node, radius: 20 }`. The optional
edge caption rule sets 12 px regular text under 13 px semibold node names.
Prepend it to your own edge rules or omit it to use a single host label style.
Item attributes and interaction overlays retain their existing priority.
When changing the canvas background, also update the label backing. Use your
own visual resolver for custom shapes, explicit foreground colors or logos.

The optional server, document and image icons use the circular node target,
fill and outline. Below 18 CSS pixels across, they retain the circle and omit
the small glyph. The automatic policy shows ordinary node names from 0.55×
and edge captions from 0.95×. Active items remain eligible at overview zoom.
Selection fills the label, focus outlines it, and hover strengthens its type.
A host still owns keyboard navigation, the text alternative and zoom controls.
At small zoom levels offer a larger target in a list or inspector.

- `labels.avoidNodeOverlap` reserves visible node rectangles and excludes
  partial labels in automatic mode. Active labels can cover nearby nodes.
  Authored anchors keep their existing precedence. Use placement mode when
  labels must also avoid arbitrary routes.
- `labels.edgeLabelGap` places horizontal captions outside straight and
  quadratic paths in automatic and all modes. Atlas reserves 9 CSS pixels
  from the centerline. Increase this for wide Waterpipe tracks. Loops,
  polylines, explicit anchors, offsets and rotated labels keep their own
  placement. Without a gap, labels sit on their edges and labels of parallel
  edges move apart.
- For Waterpipe use undirected links if the visual encodes utilization
  alone. Supply percentage labels and the original data in a companion
  view. A custom edge visual owns direction markers. Native directed edges
  and parallel routes retain their original geometry and picking.

## Crossing jumps

Crossing jumps are opt-in renderer presentation. They leave source topology,
positions, route artifacts and owner selection unchanged:

```ts
const renderer = new CanvasGraphRenderer({
  crossings: { enabled: true, radius: 6, haloWidth: 2, maxChecks: 50000 }
})
// After painting, inspect accepted bridges and any bounded-work omissions.
const report = renderer.getEdgeCrossings()
```

Only built-in edge paths participate; custom draw hooks keep their own geometry.
Higher draw order owns the raised arc. Junctions, tangencies, overlapping paths,
node bodies and endpoint-marker neighborhoods do not receive jumps. A provably
opaque halo is required; supply `haloColor` on a transparent background. Unsupported
halo paints suppress decoration with a partial report. Half-transparent edge
paint stays half-transparent over the opaque local backing.

Defaults cap 5000 nodes/edges, 50000 input points, 20000 flattened segments,
50000 work checks and 2000 jumps. Curves approximate within 0.5 CSS pixels;
insufficient input, geometry or work budgets produce `partial`, never a claim of
complete graph crossing analysis. `minZoom` defaults to 0.75. Radius and halo,
like dashes, use CSS pixels regardless of zoom or DPR. Dash phase continues along
the connected display path; a solid arc keeps the jump visible through dash gaps.

Picking retains the original continuous relationship and also reaches the raised
arc. Canvas, PNG and SVG share display parts and conservative halo bounds; export
results carry their own optional `edgeCrossings` report without replacing live
picking or diagnostics. Replacing policy with `setEdgeCrossings` invalidates the
display cache. The [PNG/SVG example](../../vanilla/image-export/index.html)
includes an explicit crossing fixture and full relationship inspection.

## Edges in dense graphs

Up to 150 edges, the default edge style is drawn as it is. Above that, edges
fade and their arrows shrink in a few steps, so that crossing lines do not merge
into one solid area. The full effect is reached at 4,000 edges.

Hovered, selected, focused and highlighted edges keep their full strength. So
do edges with a `stroke`, `strokeWidth`, `opacity`, `strokeDash`, `haloWidth`,
`arrow` or marker of their own, from an attribute or a style rule. An
`opacity` or `arrow.size` in the `edge` part of your theme also stays as it is.

`denseEdge` in the theme sets the look at 4,000 edges, and `false` turns the
effect off:

```ts
engine.setTheme({ denseEdge: { opacity: 0.4, arrowSize: 6 } })
engine.setTheme({ denseEdge: false })
```

## Theme and style helpers

`@graphspotlight/renderer` exposes pure helpers:

- `resolveRenderTheme`
- `resolveNodeStyle`
- `resolveEdgeStyle`
- `resolveLabelStyle`
- `resolveInteractionStyles`
- `mergeInteractionRenderState`

The style priority order is:

1. built-in default theme tokens
2. user-provided theme overrides
3. explicit item style overrides
4. interaction overlays

Interaction overlays apply in this order: dimmed context, programmatic
highlight, hover, selection, focus, active drag.
Later overlays win for the same property only. For an item that is selected and
focused, both stroke widths add up, so that keyboard users see the focus and the
selection. On labels, selection wins over focus.

## Theme input

Pass theme and interaction style inputs through `createGraphEngine`:

```ts
const engine = createGraphEngine({
  graph,
  renderer,
  theme: {
    backgroundColor: '#f8fafc',
    node: { fill: '#94a3b8', radius: 18 },
    edge: { stroke: '#475569' },
    label: { visible: true }
  },
  interactionStyles: {
    hover: {
      node: { fill: '#38bdf8', stroke: '#0369a1', strokeWidth: 3 },
      edge: { stroke: '#0369a1', strokeWidth: 4 },
      label: { fill: '#0c4a6e' }
    },
    selection: { node: { stroke: '#7c3aed', strokeWidth: 3 } }
  }
})
```

Set `theme.parallelEdges` to `'symmetric'` to place the middle edge of an odd
bundle on the straight line between its nodes. The remaining edges curve on
both sides, including edges directed in the reverse direction. This option
applies to bundles without explicit routes or port anchors. Self-loops keep
their own geometry. The default `'offset'` curves every unrouted edge in a
parallel bundle.

### Switch interaction styles on a mounted graph

Use `engine.setInteractionStyles(palette)` to apply a complete palette when
your application's appearance changes. Existing selection, hover, focus and
highlights use the new palette on the next render.

```ts
// Use the SDK defaults for omitted overlay fields.
engine.setInteractionStyles({
  selection: { edge: { stroke: '#b91c1c', strokeWidth: 5 } }
})

// Use only these interaction overrides. Omitted fields follow the item's
// underlying appearance and any other supplied interaction overlays.
engine.setInteractionStyles(
  { selection: { edge: { stroke: '#b91c1c' } } },
  'replace'
)

engine.resetInteractionStyles()
```

Each call supplies a fresh palette. The default `'merge'` uses the SDK
defaults as its base, so passing `{}` restores those defaults. Passing
`{}` with `'replace'` removes all interaction overlays. Reset restores the
palette resolved from the engine's creation options. Use
`engine.getInteractionStyles()` to read the immutable effective palette.
The engine validates the entire palette before applying it and keeps the
same graph, selection, viewport and renderer. An empty label overlay has the same effect as omitting that overlay.
Reapplying an equivalent resolved palette preserves a region selection in progress. A different palette
can invalidate its capture.

Endpoint markers have their own defaults. When an interaction overlay supplies
`startMarker` or `endMarker`, omitted marker fields use the standard shape
`triangle` and the standard size of the shape, `8` CSS pixels for a triangle. This also applies in `'replace'` mode.
For example, on an edge with a theme marker of `{ shape: 'diamond', size: 23 }`,
`endMarker: { size: 17 }` produces a triangle of size 17 and
`endMarker: { shape: 'bar' }` produces a bar of size 8. Omit the entire
`endMarker` field to keep the underlying marker.

Interaction stroke widths use CSS pixels by default. To use world units,
set the `CanvasGraphRenderer.worldEdgeStroke` option. That policy also applies to native edge widths supplied by
interaction overlays. Node outline widths use CSS pixels.

## Reusable light and dark presets

The constants still carry the project's earlier name, Graphora. Import
`GRAPHORA_LIGHT_THEME` or `GRAPHORA_DARK_THEME` from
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
then fall back to built-in defaults. Nested arrow overrides work the same
way. No merge helper is needed for the existing small token surface.

A node's explicit `GRAPHORA_STYLE_ATTRIBUTE` fill still wins over the preset
fill. Interaction overlays remain higher priority. Their built-in colors come in
a light and a dark set, picked from the theme's `backgroundColor`, or from the
label color if the background is transparent. `renderColorScheme(theme)` returns
the set that applies. Your own `interactionStyles` are the same for both.

While a graph is mounted and its theme names no color, it uses the dark preset on a
dark page and the light one on a light page. It looks at the first background behind
it that is not see-through, or at the color of an empty page, and again when a
class, a style or the system setting changes. Any color in the theme, such as
`node: { fill: '#257de0' }`, turns this off, because it was chosen for one
background. To keep the light look on every page, pass `GRAPHORA_LIGHT_THEME`. Call
`engine.setTheme(theme)` to switch yourself.

`haloWidth` on nodes and edges paints a soft glow in the stroke color. Edge
labels take `edgeLabel` from the theme; omitted fields follow `label`.

The custom-styles vanilla example compares both presets and toggles path
highlighting. Themes remain renderer configuration, with no new package or
React provider.

## Item overrides

A node can have a `color` and a `size`, and an edge a `color`. They end up in
`GRAPHORA_STYLE_ATTRIBUTE`, which can override every style property of one item:

```ts
import { GRAPHORA_STYLE_ATTRIBUTE } from '@graphspotlight/renderer'

const graph = {
  nodes: [
    {
      id: 'api',
      attributes: {
        [GRAPHORA_STYLE_ATTRIBUTE]: {
          fill: '#16a34a',
          radius: 24,
          label: { visible: true, fontSize: 14 }
        }
      }
    }
  ]
}
```

## Supported style properties

Nodes support fill, stroke, stroke width, radius, opacity, visibility, and label
style overrides, plus `icon`, `iconColor`, `image`, `imageFit` and `badges`. See
[Add icons, images and badges](../guides/styling.md#add-icons-images-and-badges).

Edges support stroke, stroke width, opacity, visibility, curved flag, arrow end
settings, and label style overrides. An arrow is 8 CSS pixels long by default,
and three times the stroke width on wider lines, up to 24. An `arrow.size` from
an attribute, a style rule or the theme is used as it is. A theme with the
default size of 8 counts as not set. Hovering and selecting do not change the
arrow size.

Labels support fill, font family, font size, font weight, visibility and bounded
plain-text formatting. `placement: 'inside'` writes a node label
[inside its node](../guides/styling.md#place-labels-inside-nodes), and
`placement: 'outside'` turns it [away from the middle of a circle](../guides/styling.md#place-names-around-a-circle). The node style
[`fitLabel`](../guides/styling.md#size-nodes-to-fit-their-text) sizes the node for its label. Explicit line breaks are honored. `maxWidth` sets text
advance width in CSS pixels; `maxLines` defaults to 64 (maximum 256). `lineHeight`
is in CSS pixels and defaults to 1.2 × font size. `ellipsis` defaults to “…”.
`backgroundFill` and `backgroundPadding` add a rectangular backing; `direction`
selects `ltr` (default) or `rtl` native per-line shaping. Wrapping prefers spaces
and otherwise preserves grapheme boundaries, including CJK and emoji. It does
not implement full Unicode paragraph/line-breaking rules or rich HTML.

```ts
const theme = {
  label: {
    maxWidth: 160,
    maxLines: 3,
    lineHeight: 20,
    backgroundFill: '#ffffff',
    backgroundPadding: 4,
    direction: 'ltr' as const
  }
}
```

`layoutLabelText(text, style, measure)` returns immutable display lines, centered
alphabetic baselines, bounds and a truncation flag. `resolveRenderLabelLayouts`
uses those blocks for the shared Canvas/export and automatic placement policy.
Bounds include glyph overhang, halo and backing padding; `maxWidth` constrains
advance width rather than unusual glyph overhang. The metrics provider must use
the same font, direction, center alignment and alphabetic baseline as drawing.
The pure label-ID inspector uses a conservative estimator rather than Canvas
font metrics. Explicit layout centers anchor the full block.

A mounted renderer measures and draws again when the browser has loaded a web
font that its labels use. With custom visuals or layers, it does so for every
loaded font. It stops listening when it is unmounted. The browser does not
report a `FontFace` that was loaded before `document.fonts.add()`. Call
`renderer.invalidateLabels()` in that case and after other font changes; it requests a fresh engine
render when attached, or schedules a standalone renderer redraw. It clears reused
font metrics before scheduling, including when scheduling fails. Layout resolves
on every render; exact metrics for identical font/text state may be reused without
changing the cached world scene.
Unformatted one-line labels keep existing Canvas top/middle anchors.

The live Canvas metric LRU holds at most 16,384 entries and 262,144 serialized-key
UTF-16 units; individual keys above 4,096 units are measured without caching.
These are entry/text-unit limits, not a process-memory guarantee. Keys include the
actual normalized font, direction, spacing and inherited language. Unmount and
destroy clear the live cache. Bitmap/SVG exports measure in separate detached
contexts with temporary caches; export measurements cannot alter live label
reports or picking. Plain-text wrapping, glyph overhang and CSS-pixel bounds are
unchanged.

Layout work examines at most 65,536 UTF-16 code units per label and displays at
most 256 lines. Overflow receives a bounded ellipsis (up to 1,024 code units).
Source full text remains unchanged; expose it through accessible graph
navigation or a companion text list, as in the
[custom styles example](../../vanilla/custom-styles/index.html).
These are per-label work/output limits, not a graph-wide byte/time guarantee.

Colors are CSS colors as Canvas reads them, so CSS variables such as
`var(--brand)` do not work. Resolve them first:

```ts
const brand = getComputedStyle(container).getPropertyValue('--brand').trim()
```

The renderers name every color they cannot draw once in the console. Use
`transparent` to leave out a fill.

## What styling rules do not cover

Data-driven rules, palettes, collision/placement and display detail are available
through their corresponding APIs. Arbitrary rich HTML, rotation and label
editing remain separate work.

## Choose arrowheads

`startMarker` and `endMarker` of an edge style say what stands at each end:

```ts
const inherits = { endMarker: { shape: 'triangle', hollow: true } } as const
const placesOrders = {
  startMarker: { shape: 'crow-one' },
  endMarker: { shape: 'crow-zero-or-many' }
} as const
```

| Shape                                                                                | Usual meaning                                     |
| ------------------------------------------------------------------------------------ | ------------------------------------------------- |
| `triangle`                                                                           | A direction                                       |
| `triangle` with `hollow`                                                             | Inheritance in UML                                |
| `diamond`, `diamond` with `hollow`                                                   | Composition and aggregation in UML                |
| `open-arrow`                                                                         | A dependency in UML, or a light arrow             |
| `crow-one`, `crow-zero-or-one`, `crow-one-or-many`, `crow-zero-or-many`, `crow-many` | How many rows of a table belong to one of another |
| `circle`, `bar`                                                                      | Ports, inhibition in biology                      |
| `custom`                                                                             | Your own corners in `points`                      |

`hollow` works with triangle, circle, diamond and custom shapes. The line ends at
the outline, so the background shows inside. Without a `size`, each shape gets one
that fits it. The size is in CSS pixels and does not change with the zoom.

For a shape of your own, list 3 to 64 corners. Each one is a distance behind the
end of the edge and a distance to the side, in lengths of `size`:

```ts
const swallowtail = {
  endMarker: {
    points: [
      [0, 0],
      [1, 0.4],
      [0.7, 0],
      [1, -0.4]
    ],
    size: 16
  }
} as const
```

Canvas, WebGL, image, SVG and PDF export draw all of them. To draw a whole edge
yourself, see [your own edges](./custom-canvas-visuals.md#your-own-edges).

## Dashed relationships and endpoint markers

Edge themes, item attributes and style rules accept bounded CSS-pixel dashes and
independent start/end markers:

```ts
const edge = {
  strokeDash: [18, 14],
  strokeDashOffset: 3,
  startMarker: { shape: 'circle' as const, size: 12 },
  endMarker: { shape: 'diamond' as const, size: 18 }
}
```

Configured markers default to a triangle of 8px and accept sizes 0..4096; zero
suppresses the marker. They use the edge stroke paint. Explicit markers work on directed and
undirected edges without changing graph direction. An absent end marker keeps
the existing directed `arrow.end`/`arrow.size` fallback; explicit `none` overrides
it. `arrow: { both: true }` puts the same arrowhead at both ends, also on an edge with
`directed: false`. The display-detail `arrows` flag suppresses all endpoint decorations. Legacy
finite arrow sizes retain their previous range, including sizes above 4096;
unrepresentable geometry errors and export allocation limits still apply.

Dash arrays contain at most 32 finite nonnegative entries. Empty means solid;
nonempty repetition cycles must be at least 0.5px and finite. Zero entries support
round-cap dots; odd arrays repeat twice as in Canvas/SVG. Finite offsets normalize
modulo the same repetition cycle. Dash length, phase and marker size remain in
screen CSS pixels across zoom and DPR changes. Node boundary clipping includes
measured HTML rectangles; marker tangents follow straight/curved/routed/loop edges.

Picking follows the continuous logical connection through dash gaps, with marker
footprints adding hits on the same edge owner. Labels/nodes keep their existing
priority. Width-zero edges suppress path strokes and legacy arrows; explicitly
configured markers can still draw and hit. Dash/offset changes retain stable
layout geometry; marker shape/size changes invalidate it. Prepared scene caches
reuse immutable marker geometry for drawing, bounds and picking. SVG and PNG use
those same styles/geometries, including selection export.

New nested style values are defensively copied/frozen and invalid configuration
rejects. Custom edge visual hooks own their drawing/picking/export, with the style
tokens available in their context. Crossing jumps are a separate feature. Try the opt-in marker/dash control in the
[export example](../../vanilla/image-export/index.html).

## Independent labels on one owner

Keep business data's ordinary `label` as the primary label. Add presentation
labels through `additionalLabels` in engine options or `engine.setAdditionalLabels`:

```ts
engine.setAdditionalLabels([
  {
    id: 'weight',
    ownerType: 'edge',
    ownerId: 'trade',
    text: 'Weight: 42',
    screenOffset: { x: 0, y: -30 }
  },
  {
    id: 'role',
    ownerType: 'edge',
    ownerId: 'trade',
    text: 'Role: supplier',
    screenOffset: { x: 0, y: 30 },
    style: { backgroundFill: '#ffffff' }
  }
])
```

Each label needs a unique nonblank string ID. `node:` and `edge:` prefixes are
reserved for primary labels. Owners retain their exact node/edge IDs. A registry
holds at most 10,000 labels; replacement validates everything before publication
and returns frozen defensive copies through `getAdditionalLabels`. Source data,
primary labels and source version remain unchanged. Applications own registry
persistence; Graph JSON v1 and saved source data do not acquire these fields.

Screen offsets are CSS pixels relative to the ordinary owner anchor, including
measured HTML node boundaries. An explicit layout-artifact center overrides the
offset. In placement mode the offset requests a fixed center: conflicting labels
are suppressed with the existing placement report. Caller-installed measurements
can name registered label IDs with exact owner identity and current source/view
provenance. Replacing the registry clears preceding geometry/artifacts and
invalidates pending geometry-dependent layouts.

### Labels at the source or target end

When two values on one edge belong to its ends, such as provider/consumer or
outgoing/incoming interface, anchor each label to the rendered path instead of
using a fixed offset:

```ts
engine.setAdditionalLabels([
  {
    id: 'uplink:out',
    ownerType: 'edge',
    ownerId: 'uplink',
    text: 'eth0',
    pathAnchor: { position: 'source' }
  },
  {
    id: 'uplink:in',
    ownerType: 'edge',
    ownerId: 'uplink',
    text: 'ge-0/0/1',
    pathAnchor: { position: 'target', distance: 12, side: 'right' }
  }
])
```

`position` is `source`, `center` or `target`. `distance` (CSS pixels, default
`8`) is measured along the current rendered path, after node clipping, from the
visible end to the near edge of the measured label block. `side` is `left`,
`right` or `auto` (default) relative to the source-to-target direction; `auto`
tries left first and on self-loops the outer side first. The anchor is computed
on each frame from the drawn line, curve, obstacle route or loop, so reversed,
reciprocal and parallel edges, rerouting, zoom and resize keep each value on its
own end.

Rules and fallbacks:

- Opt-in only and edge labels only; `pathAnchor` cannot be combined with
  `screenOffset`. An explicit layout-artifact center still wins.
- An end-anchored center never passes 40% of the path from its own end, so on
  short paths source and target labels stay on their own halves.
- In placement mode, collisions first try the other side (for `auto`), then
  slide toward the middle in 12px steps up to 45% of the path, then back toward
  the own end. As a last resort the label sits directly on its own line at the
  same positions; it may then cross edge strokes (for example inside a tight
  parallel bundle) but never nodes, arrowheads or other labels. If nothing fits
  the label reports `conflict`; it is never moved to the opposite end. Local
  repair hints are not used for anchored labels.
- Picking, PNG and SVG export use the same layout. The MapLibre adapter rejects
  anchored labels as unsupported, like layout-artifact label centers.
- React uses the same engine and renderer: call `setAdditionalLabels` on
  `ref.getEngine()` or in `onReady`.

`getAdditionalLabelReport` reports ownership availability: `visible`,
`owner-missing` or `owner-filtered`. Renderer style, zoom/LOD, collision and
viewport rules can subsequently hide an available label. Missing/filtered owners
retain configuration but render no label and produce no hit. A source label does
not implicitly attach to a synthetic group or aggregate edge.

Enable owner picking through label rectangles with
`new CanvasGraphRenderer({ labels: { pickable: true } })`. Existing `engine.pick`
results keep `type: 'node' | 'edge'` and gain optional `label` metadata with the
independent ID, full text, ownership, measured bounds and screen center. Selection,
hover and dragging still operate on the owner. Click, context-menu and tooltip
events forward the same metadata. `renderer.pickLabel(point)` explicitly inspects
labels regardless of that opt-in, returning an owner pick with required metadata
or null. Reverse actual draw order determines overlapping label hits; hidden or
suppressed labels never hit. No separate label selection state is introduced.
Shared native/React hover callbacks also refresh when the label identity, full
text or measured metadata changes on the same owner. This does not republish
canonical owner hover/selection state. React owner click/hover payloads expose
the optional metadata too.

PNG, SVG and selection exports use the same label layouts and owner filtering.
Expose full additional text outside Canvas, for example the keyboard-operable
companion buttons in the
[custom styles example](../../vanilla/custom-styles/index.html).
Registry storage scales with full input text; multiline layout retains its own
per-label work/output bounds.

## Optional native color transitions

```ts
const renderer = new CanvasGraphRenderer({
  styleTransitions: {
    enabled: true,
    durationMs: 180,
    easing: 'ease-in-out',
    channels: ['node.fill', 'node.stroke', 'edge.stroke']
  }
})
renderer.finishCurrentStyleTransitions()
```

The feature defaults off. Existing resolved styles remain authoritative, including
interaction priority; only the three native colors interpolate. A new target
retargets from the currently displayed value, without queuing obsolete states.
The first paint establishes a baseline. Geometry, opacity, picking, source data,
layout and accessible selection/focus update immediately. Custom visuals and HTML
content remain application-owned and do not interpolate.

Opaque hex, black/white and strict numeric rgb/rgba with full alpha interpolate
in encoded sRGB. Other paint strings, including CSS variables, currentColor and
nonopaque colors, snap to their canonical value with a diagnostic; no DOM color
resolver is used. Exact canonical strings return on completion. Input inspection
is capped at 128 code units.

`setStyleTransitions` replaces options atomically. Duration is 0..2000ms; motion
is `auto` or `static`. Defaults/hard ceilings are 500/2000 active owners,
1000/4000 channels and 20000/100000 inspected snapshot items. Beyond-budget
owners snap; they never wait for a later transition. Removed, hidden, offscreen,
rewired or newly visible owners snap. A changed render-view identity/version
resets continuity conservatively, including filtered views.

Color transitions use the same host frame capability as relationship flow,
with one mounted visibility/media listener scope. Hidden/Reduced Motion, static
mode, disable or explicit finish completes finite colors on the next paint;
resume never replays old transitions. Identical phase snapshots reuse scene,
metrics, crossing and flow geometry. Native painting still scales with the graph.

PNG/SVG capture one successful published paint sample without advancing live
time or changing the live report. SVG contains ordinary sampled colors, without
animated markup. If a failed live paint invalidates that sample, enabled exports
require a successful matching paint first. `getStyleTransitionReport()` returns
immutable sampled paints, active counts and aggregate diagnostics. Applications
can await `render:after` when a pending configuration must be represented.
Try the explicit color controls in the
[PNG/SVG example](../../vanilla/image-export/index.html).
