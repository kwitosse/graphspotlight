---
title: Style Graph Nodes and Edges From Data
description: Set a theme, color and size nodes and edges with ordered style rules, override single items and style hover and selection.
---

# Style a graph from data

Use a theme for graph-wide defaults, ordered engine rules for data-driven
appearance, and `GRAPHORA_STYLE_ATTRIBUTE` for explicit item overrides. Interaction styles provide consistent
feedback for hover, focus, selection, highlight, dimming, and drag.

[Open the live custom styles example](../../vanilla/custom-styles/index.html) or
[view its deployed source](../../source/examples/vanilla/custom-styles/src/main.ts.html).

Without any styles, nodes are colored by their `type`, and the best connected ones are
larger. For a first change, [color nodes by a field in your data](./common-tasks.md#color-nodes-by-data).

## Set the base theme

Pass the theme when the engine is created or through the React `Graph` prop:

```ts
import { createGraphEngine } from '@graphspotlight/engine'

const theme = {
  backgroundColor: '#f8fafc',
  node: {
    fill: '#2563eb',
    stroke: '#1e3a8a',
    strokeWidth: 2,
    radius: 20
  },
  edge: {
    stroke: '#64748b',
    strokeWidth: 2,
    arrow: { end: true, size: 8 }
  },
  label: {
    fill: '#0f172a',
    fontSize: 13,
    fontWeight: '500'
  }
}

const engine = createGraphEngine({ graph, renderer, layout, viewport, theme })
```

Without a theme, nodes get an outline in the background color, so overlapping
nodes stay apart. A node whose fill is hard to see on the background gets an
outline in the edge color instead. Edge labels are smaller and quieter than node
labels. Set `edgeLabel` in the theme to style them on their own; properties you
leave out follow `label`.

`GRAPHORA_LIGHT_THEME` and `GRAPHORA_DARK_THEME` are immutable presets exported
by `@graphspotlight/renderer`. To change the theme later, call `engine.setTheme(theme)`
or pass another `theme` prop in React or Vue. The camera and the node positions stay
as they are.

## Apply ordered rules without changing graph data

```ts
import { createGraphEngine } from '@graphspotlight/engine'

const engine = createGraphEngine<{ load: number }>({
  graph,
  renderer,
  styleRules: {
    nodes: [
      {
        id: 'load',
        appearance: (node) => ({
          node: { radius: 12 + (node.data?.load ?? 0) * 3 }
        })
      },
      {
        id: 'busy',
        when: (node) => (node.data?.load ?? 0) > 4,
        appearance: {
          node: { fill: '#dc2626' },
          label: { fontWeight: '700' }
        }
      }
    ],
    edges: [{ id: 'connections', appearance: { edge: { strokeWidth: 2 } } }]
  }
})
```

Later rule properties win, followed by explicit item attributes and the existing
interaction overlays. Each rule needs an ID unique within its node/edge array.
`appearance` may be a constant or pure synchronous callback; null/undefined means
no contribution. Node rules return `node`/`label`, edge rules `edge`/`label`.
Nested arrow settings merge per property. Rules see records from the current view.

In React, Vue, Svelte and Angular, pass the same object as the `styleRules` prop.

Use `engine.setStyleRules(nextRules)` to replace the complete configuration,
`engine.getStyleRules()` to read its frozen snapshot, and `engine.refreshStyles()`
when captured application state changes. Configuration and results are copied;
functions retain their identity. Graph data and versions remain unchanged by
rule installation or refresh. Update data through the store for automatic refresh.

Callbacks run once per graph/view snapshot and configuration, and are reused for
camera, picking and interaction-only changes. Any graph/view revision may run all
rules again. Do not mutate state, read resolved styles, return promises or capture
camera/interaction state. Finite nonnegative dimensions, opacity in [0,1], valid
built-in shapes and correctly typed tokens are required. Validate application
values or return null when data is incomplete.

A failed `setStyleRules`/`refreshStyles` throws and keeps the previous accepted
configuration. If later graph data makes a callback fail, rendering reports a
`GraphStyleEvaluationError` through `render:error` and throws; picking returns no
hit, and measurement fails. Errors identify `ruleId`, `itemType` and `itemId`.
The last bitmap may remain visible. Replace invalid rules or fix data before
rendering/exporting again. Low-level renderer bitmap export can still return its
old bitmap and does not certify fresh engine state.

Rule-derived base sizes also feed `createLayoutGeometry()`. Paint-only updates
preserve installed measurements/routes. Size, shape, stroke, visibility and font
changes conservatively invalidate geometry-dependent work. Remeasure and request
layout explicitly; transient interaction emphasis stays outside base measurements.
Caller-supplied measurements and padding remain your responsibility.

[Rule example source](../../source/examples/vanilla/custom-styles/src/main.ts.html).

## Override individual nodes and edges

`color` and `size` on a node and `color` on an edge are the short way. For
everything else, use the style attribute:

```ts
import { GRAPHORA_STYLE_ATTRIBUTE } from '@graphspotlight/renderer'

const graph = {
  nodes: [
    {
      id: 'gateway',
      label: 'Gateway',
      attributes: {
        [GRAPHORA_STYLE_ATTRIBUTE]: {
          shape: 'rounded-rect',
          fill: '#0f766e',
          radius: 26
        }
      }
    },
    { id: 'orders', label: 'Orders' }
  ],
  edges: [
    {
      id: 'gateway-orders',
      source: 'gateway',
      target: 'orders',
      directed: true,
      attributes: {
        [GRAPHORA_STYLE_ATTRIBUTE]: {
          shape: 'curve',
          stroke: '#0f766e',
          strokeWidth: 3,
          arrow: { end: true, size: 10 },
          label: { visible: true, fontWeight: '700' }
        }
      }
    }
  ]
}
```

Built-in node shapes are `circle`, `ellipse`, `square`, `rounded-rect`, `pill`,
`diamond`, `triangle`, `pentagon`, `hexagon` and `octagon`. Give a node a
`size: { width, height }` in its attributes to stretch it. `circle` and
`diamond` do not stretch and become rectangles. `ellipse` and `pill` look like a
circle until the node is wider than it is high.
Edges support `line`, `curve`, `curve-horizontal` and `curve-vertical`. Use
`curve-horizontal` for layouts that run from left to right: the edge leaves a
node on one side and enters the next one on the facing side. `curve-vertical`
does the same from top to bottom. Set the shape once in `theme.edge.shape` for
all edges.

Routed edges, for example from the hierarchical layout, ELK or the obstacle
router, have rounded bends. `theme.edge.cornerRadius` sets the radius in graph
units (default 8), and `0` gives sharp corners. A style rule or the style
attribute of one edge can set its own radius. Bends with little room get a
smaller one. Clicks, labels and image exports follow the drawn line.

Built-in node styles use `radius` for size.
For application-owned drawing and hit regions, use
[custom Canvas visuals](../concepts/custom-canvas-visuals.md);
[managed visual assets](../concepts/managed-visual-assets.md) provide image and
icon helpers for them.
[Measured HTML nodes](../concepts/measured-html-nodes.md) provide explicit
rectangular width and height. Arbitrary custom outer attachment geometry remains
outside these contracts.
The [network topology example](network-topology.md) renders router and switch
nodes from locally bundled SVG files.

## Add icons, images and badges

Icons, images and badges are node styles. Set them on one node, in the theme or
in a style rule. They are drawn on the colored node shape.

```ts
import { createGraphEngine } from '@graphspotlight/engine'
import {
  CanvasGraphRenderer,
  GRAPHORA_STYLE_ATTRIBUTE
} from '@graphspotlight/renderer'

const container = document.querySelector<HTMLElement>('#graph')!
const engine = createGraphEngine<{ alerts: number }>({
  renderer: new CanvasGraphRenderer(),
  graph: {
    nodes: [
      {
        id: 'mail',
        label: 'Mail server',
        position: { x: -60, y: 0 },
        data: { alerts: 3 },
        attributes: { [GRAPHORA_STYLE_ATTRIBUTE]: { icon: 'server' } }
      },
      {
        id: 'anna',
        label: 'Anna',
        position: { x: 60, y: 0 },
        data: { alerts: 0 },
        attributes: {
          [GRAPHORA_STYLE_ATTRIBUTE]: { image: '/photos/anna.png' }
        }
      }
    ]
  },
  styleRules: {
    nodes: [
      {
        id: 'alerts',
        when: ({ data }) => data!.alerts > 0,
        appearance: ({ data }) => ({
          node: { badges: [{ position: 'top-right', text: data!.alerts }] }
        })
      }
    ]
  }
})
engine.mount(container)
engine.render()
```

| Style       | Value                                                                                           |
| ----------- | ----------------------------------------------------------------------------------------------- |
| `icon`      | `server`, `document`, `image`, or SVG path data on a 24 × 24 grid, such as an icon of `@mdi/js` |
| `iconColor` | Icon color. By default black or white, whichever is easier to read on the node                  |
| `image`     | Image URL. The image is clipped to the node shape. While it loads or if it fails, `icon` shows  |
| `imageFit`  | `cover` (default) fills the node, `contain` shows the whole image                               |
| `badges`    | List of `{ position, text, icon, color, textColor, size }`. All fields are optional             |

A badge sits at `top-right` (default), `top-left`, `bottom-right` or
`bottom-left`. Its `text` is a number or up to 8 characters. Without `text` or
`icon` it is a plain dot. A click on a badge selects its node. In a later rule,
`icon: 'none'` removes the icon and image, and `badges: []` removes the badges.

Images from another server need CORS headers there. If you cannot change that server,
pass `imagesWithoutCors: true` to the renderer. The graph then shows the image, but a
PNG, SVG or PDF leaves it out, because browsers do not let a page save it. The export
lists it in `assetFallbacks`. Otherwise badges, icons and images are part of every
export. `WebGLGraphRenderer` draws them on the GPU, so they cost
almost nothing while the graph moves. A
[custom visual](../concepts/custom-canvas-visuals.md) replaces the icon and
image of its node. Badges still show.

<a href="/storybook/?path=/story/node-icons-and-badges--from-data" target="_self">Try icons, images and badges in Storybook</a>.

### Put badges on edges

`createEdgeBadges` draws the same badges in the middle of an edge, for example a count or
a warning. It is a [layer](../concepts/custom-layers.md), so add it to the renderer:

```ts
import { CanvasGraphRenderer, createEdgeBadges } from '@graphspotlight/renderer'

export function createRenderer() {
  const renderer = new CanvasGraphRenderer<unknown, { errors: number }>()
  renderer.addLayer(
    createEdgeBadges<unknown, { errors: number }>({
      badges: ({ data }) => (data?.errors ? [{ text: data.errors }] : null)
    })
  )
  return renderer
}
```

In React, pass the function as `rendererFactory`. Several badges sit next to each other. On an
edge with a label they move to the first quarter of the line, and `at` picks another place
from 0 (source) to 1 (target). They are part of PNG, SVG and PDF exports. A click on a
badge counts as a click on what is below it.
<a href="/storybook/?path=/story/ferry-routes--mark-and-turn-off" target="_self">Try it with ferries</a>.

### Mark events with a ring

`attachEventRings` marks an event, such as an alarm, with a ring around a node. A second
ring spreads from it:

```ts
import { CanvasGraphRenderer, attachEventRings } from '@graphspotlight/renderer'

const renderer = new CanvasGraphRenderer()
const rings = attachEventRings(renderer, {
  marks: [{ nodeId: 'pump-3' }, { nodeId: 'tank-1', color: '#b45309' }]
})

// Whenever the alarms change. An empty list removes all rings.
rings.update({ marks: [{ nodeId: 'tank-1' }] })
```

The movement does not draw the graph again, and it stands still for people who prefer less
motion. Offer a pause button with `rings.update({ motion: 'static' })`, and name the
events in your page, because the rings say nothing to a screen reader. The first ring is
part of exports. They also work [on a map](other-maps.md#mark-an-event-on-the-map).

### Mark pinned nodes

A [pinned node](./common-tasks.md#pin-nodes-so-that-they-stay-in-place) gets a badge
of its own. The theme field `pin` takes the same fields as an entry of `badges`:

```ts
engine.setTheme({ pin: { position: 'top-right', color: '#b45309' } })

// No marker.
engine.setTheme({ pin: false })
```

Without a color, it follows the label color.

### Place labels inside nodes

Set `placement: 'inside'` on a label to write it on the node. Text that does not
fit ends with an ellipsis, and a node that is too small shows no label.

```ts
const theme = {
  node: {
    shape: 'rounded-rect' as const,
    label: { placement: 'inside' as const, maxLines: 2 }
  }
}
```

Labels inside use one line unless you set `maxLines`. The text is black or white,
whichever is easier to read, unless you set the label `fill`. Give nodes a
[size](#override-individual-nodes-and-edges) that leaves room for the text, or let
the text decide:

### Size nodes to fit their text

`fitLabel` makes each node as large as its label needs and writes the label inside.
You need no guess from the number of letters, which fails for wide letters and for
Chinese or Japanese.

```ts
const theme = {
  node: { shape: 'rounded-rect' as const, fitLabel: true }
}
```

Pass an object to change how the text fits. Every field is optional:

```ts
const theme = {
  node: {
    shape: 'rounded-rect' as const,
    fitLabel: {
      // Room beside, and above and below, the text. One number sets both.
      padding: { x: 14, y: 8 },
      // Longer names continue on the next line, here at most three.
      maxWidth: 180,
      maxLines: 3,
      // Short names get boxes of the same width.
      minWidth: 100
    }
  }
}
```

Without `maxLines`, a name gets as many lines as it takes and is never cut. The sizes
are graph units, so the text grows and shrinks with its node. Letters under 4 pixels are
not drawn. Layouts, edges, clicks and PNG, SVG and PDF exports use the size of the node,
with Canvas and WebGL.

- Set it for some nodes with a [style rule](../concepts/styling.md) or in the
  style of a single node.
- A size of your own (`graphora:nodeSize`) and a size measured in the page win.
- Circles and diamonds become boxes. The other shapes stretch, and slanted sides get
  the extra room they need.
- Nodes keep their size when `label.visible` hides the text. A custom visual can
  draw the text itself and read `node.size`.
- When a web font loads after the first picture, the nodes get their new size at once,
  but stay where they are. To place them by the final size, wait for
  `document.fonts.load('14px "Your font"')` before you show the graph.
- On a server there is no font to measure, so the size is an estimate.

`engine.getNodeSizes()` lists all nodes with a size of their own.

### Mix styles in one label

A label can have a bold title, a quiet second line and a colored number. Pass a list
of parts, each with its own `fontWeight`, `color` and `size`. What you leave out
stays as in the label, and `\n` starts a new line:

```tsx
import { Graph, type GraphStyleRules } from '@graphspotlight/react'
import { createLabelParts } from '@graphspotlight/renderer'

const graph = {
  nodes: [
    { id: 'emma', label: 'Emma', data: { author: 'Jane Austen', stock: 12 } }
  ],
  edges: []
}
const styleRules: GraphStyleRules<{ author: string; stock: number }> = {
  nodes: [
    {
      id: 'book',
      appearance: ({ label, data }) => ({
        node: { shape: 'rounded-rect', fitLabel: true },
        label: {
          parts: createLabelParts([
            { text: label ?? '', fontWeight: '700', size: 1.3 },
            { text: `\n${data?.author}`, size: 0.9 },
            { text: `\n${data?.stock} left`, color: '#0b7566' }
          ])
        }
      })
    }
  ]
}

export function Books() {
  return <Graph graph={graph} styleRules={styleRules} style={{ height: 400 }} />
}
```

The parts look the same on Canvas, in WebGL, and in PNG, SVG and PDF files. Lines
wrap at `maxWidth`, and Arabic and Hebrew parts run from right to left. A part is
always plain text, so your data cannot bring markup into the page.

- `size` is a multiple of the font size of the label, from 0.25 to 4.
- The node or edge still needs its own `label`. Search, lists and screen readers use
  that one.
- Without `fitLabel`, a label inside a node has one line. Set `maxLines` for more.
- Faded labels show all parts in one color. The same holds while an interaction style
  gives the label another background.

For a link in a label, set `pickable` in the `labels` option and ask which part was
clicked:

```tsx
import { Graph, type RawGraphInput } from '@graphspotlight/react'
import { labelPartAt } from '@graphspotlight/renderer'

export function Shop({ graph }: { graph: RawGraphInput }) {
  return (
    <Graph
      graph={graph}
      labels={{ pickable: true }}
      onNodeClick={({ nodeId, label, screenPoint }) => {
        if (label && labelPartAt(label, screenPoint)?.text === 'order')
          console.log('Order', nodeId)
      }}
    />
  )
}
```

A part cannot get the keyboard focus. Offer the same action in a menu or a button
as well.
<a href="/storybook/?path=/story/book-labels--several-styles" target="_self">Try it in Storybook</a>.

### Place names around a circle

On a circle, names below the nodes hide each other. With `placement: 'outside'`, each
name follows the direction away from the middle, and never stands upside down:

```ts
import { createGraphEngine } from '@graphspotlight/engine'
import { createCircularLayout } from '@graphspotlight/layouts'

const engine = createGraphEngine({
  layout: createCircularLayout(),
  theme: { label: { placement: 'outside' } }
})
```

This works with `createCircularLayout`, `createRadialLayout`, `createConcentricLayout`
and `createDendrogramLayout`. In rings and trees, it applies to the nodes with nothing
behind them. All other names stay below. The view leaves room for the names when it
fits the graph.

A layout of your own can do the same. Add `outward` to a position, as an angle in
radians, clockwise from the right. See
<a href="/storybook/?path=/story/react-building-blocks--names-outside" target="_self">names around a circle</a>.

## Make interaction feedback visible

```ts
import { createGraphEngine } from '@graphspotlight/engine'

const interactionStyles = {
  hover: { node: { stroke: '#0284c7', strokeWidth: 4 } },
  selection: {
    node: { stroke: '#7c3aed', strokeWidth: 5 },
    edge: { stroke: '#7c3aed', strokeWidth: 4 }
  },
  highlight: {
    node: { opacity: 1 },
    edge: { stroke: '#0f766e', strokeWidth: 4 }
  },
  dimmed: {
    node: { opacity: 0.2 },
    edge: { opacity: 0.12 }
  }
}

const engine = createGraphEngine({
  graph,
  renderer,
  layout,
  viewport,
  interactionStyles
})
```

Resolution order is built-in defaults, theme overrides, item overrides, then
interaction overlays. Within interaction overlays, later active states win in
this order: dimmed, highlight, hover, focus, selection, drag. Shape and curve
geometry remain stable while overlays are active.

Your interaction styles are added to the built-in ones, so highlighted edges turn
blue unless you set another stroke. The built-in colors follow the theme's
`backgroundColor`: a dark background gets lighter ones.
Their line widths are minimums, so an edge that is wide because of its data stays
wide. A width you set yourself is used as it is. Pass `interactionStyleMode: 'replace'` to
use only your own styles. Highlighted edges then keep their color.

### Glow and fade

`haloWidth` paints a soft glow around a node or edge, in its stroke color and in
graph units. The built-in hover, focus, selection and drag styles use it. Set it
to `0` to remove the glow, or use it in your own styles:

```ts
const interactionStyles = {
  selection: {
    node: { stroke: '#be185d', haloWidth: 10 },
    edge: { stroke: '#be185d', haloWidth: 6 }
  },
  hover: { node: { haloWidth: 0 } }
}
```

The Canvas renderer fades between interaction states for 140 milliseconds. It
does not fade graphs with more than 2,000 nodes and edges, or for people who ask
their system for reduced motion. Change the duration, or turn it off with `0`:

```ts
import { CanvasGraphRenderer } from '@graphspotlight/renderer'

const renderer = new CanvasGraphRenderer({ interactionFadeMs: 0 })
```

The current model is a compact set of properties, not a selector or stylesheet
engine. See `RenderThemeInput`, `InteractionStyleInput`, and the resolved style
types in the [renderer API](../api/reference/modules/_graphspotlight_renderer.html).
