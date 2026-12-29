---
title: Custom Node and Edge Shapes on Canvas
description: Draw your own nodes and edges on Canvas with matching click areas when the built-in shapes and styles are not enough.
---

# Custom Canvas node and edge visuals

`CanvasGraphRenderer.setVisuals({ node, edge })` draws your own nodes and edges on Canvas with matching click areas. Use it when the built-in shapes and styles are not enough.
[Ready-made styles](ready-made-styles.md) already cover cards, rings, pies,
portraits, gradients and moving edges.

It accepts pure resolvers for application-owned drawings and hit regions. Return `null` to keep a built-in visual. The [node shapes example](/vanilla/node-shapes/) has a Custom visuals
toggle demonstrating a ring with a pickable body and empty center, a small
status/metric card, and a clickable edge badge away from its path.

```ts
renderer.setVisuals({
  node(node) {
    if (node.id !== 'service') return null
    return {
      bounds: () => ({ minX: -16, minY: -16, maxX: 16, maxY: 16 }),
      draw(context) {
        context.beginPath()
        context.arc(0, 0, 16, 0, Math.PI * 2)
        context.arc(0, 0, 8, 0, Math.PI * 2)
        context.fill('evenodd')
      },
      hitTest(point) {
        const distance = Math.hypot(point.x, point.y)
        return distance >= 8 && distance <= 16
      }
    }
  }
})
```

Configure the service's base body at least as large as the declared rectangle.
Node callback coordinates are world units relative to its center; the renderer
applies zoom, DPR, style opacity and initial fill/stroke. `hitTest` gets the same
local world coordinates. All drawing is clipped to declared bounds. Bounds must
be finite with positive width/height. They may reach past the node body, for
example for a badge at its corner: drawing, picking, fitting and export then
include that part. Custom drawings do not expand layout measurements, route anchors or label obstacles: those still use the base shape and size.
Use that shape for the intended outer boundary. Decorative drawings smaller than
the base body can leave a gap before edge attachments. Arbitrary custom outer attachment geometry and automatic measurement are not supported.

The engine supports [measured rectangle bodies](measured-html-nodes.md).
On those explicitly rectangular nodes, custom Canvas visuals decorate the solid
base body; rectangle picking/culling and edge attachments remain authoritative.
Unmeasured custom visuals keep the replacement and custom hit-test behavior above.

Set `measuredBody: 'replace'` on a custom visual to opt into replacement
painting and point picking on a measured rectangle. The measured rectangle
continues to define layout sizes, edge attachments and default region selection.
Canvas, bitmap export and SVG omit the built-in body for this visual. Supply
an `svg` hook for vector export or select the raster export policy.

For replacement visuals, optionally return
`selectionBounds(node)` alongside `bounds(node)` to exclude decorative padding
from rectangle or lasso selections using `nodeBounds: 'visual'`. These bounds
are also finite rectangles in node-local world units. Without the callback, selection still uses the drawing bounds. The
callback does not change rendering, export, point picking, edge attachment,
or the default `nodeBounds: 'body'` policy.

Edge callbacks receive the actual `EdgePathGeometry` after routing and parallel/
loop handling. Edge bounds, drawings and hit tests use CSS screen pixels.
`distanceToEdgePath(point, geometry)` measures the same resolved path used by
built-in picking. A custom edge replaces the complete drawing including arrows;
draw any desired markers explicitly. Declared bounds replace the edge spatial
index/culling envelope, so include every badge/marker you draw. Pixels and hits
outside the declared bounds are clipped/rejected. Node-first picking precedence
and deterministic later-edge ties are preserved.

For precise ranking, return a finite, non-negative distance in CSS pixels from
`CanvasEdgeVisual.hitTest`. Return `false` wherever the visual should miss.
The renderer compares this distance with other custom and built-in edge hits
and picks the nearest. Ties go to the last painted edge. A legacy `true` result
counts as distance zero.

```ts
import { distanceToEdgePath } from '@graphspotlight/renderer'

hitTest(point, { geometry }) {
  const distance = distanceToEdgePath(point, geometry)
  return distance <= 10 ? distance : false
}
```

Under reduced detail, a definition's optional `simplified` variant supplies its
own bounds/draw/hit behavior. Without it the renderer falls back to built-in
geometry for both painting and picking. The existing important-item policy keeps
selected/focused/hovered nodes and edges at full detail; structure-only always
simplifies. Call `setVisuals({})` to restore all built-ins.

Resolvers and definitions are cached for immutable snapshots. After captured
application state changes, call `renderer.invalidateVisuals()` to rebuild visual
bounds and the spatial index, even if the graph snapshot is unchanged. Async
asset completion can call it after callbacks return. Configuration changes or
synchronous invalidation inside callbacks throw to prevent render feedback
loops. Callbacks must be synchronous and must not manipulate Canvas save/restore
ownership; the renderer scopes its own save/restore and clip on failures.

In graphs with 1,000 nodes and edges or more, keep each drawing to its own node: read
`context.node`, the theme and the viewport. Then hovering or changing one node
repaints only that part of the page. If a node callback reads
`snapshot.nodes`, `edges`, `labels`, `interaction` or `version`, the renderer
notices and runs every drawing again after each change. To mark a hovered or
selected node, set its style in the graph instead of reading
`snapshot.interaction`. A drawing that uses state from outside the graph changes
only after `renderer.invalidateVisuals()`.

From 1,000 drawings of your own in view, panning and zooming move the last
picture, and the drawings run again once the camera has rested for a moment or
has moved far. Until then, text and lines scale with the picture and the margin
that comes into view is empty. This does not apply while a visual with
`animated: true` is in view, or with canvas layers, edge flow, style transitions
or crossing jumps.

Custom Canvas drawings are included in viewport bitmap export. Normal browser
image-origin restrictions still apply: external image content may taint a
Canvas. [Managed image assets](managed-visual-assets.md) provide shared loading,
cleanup and export-readiness checks. [Measured HTML cards](measured-html-nodes.md)
provide the explicit rectangle basis and thin React adapter; arbitrary custom outer attachment geometry is not supported.

## Waterpipe edges

Set a Waterpipe resolver once for the graph. It takes a percentage from edge
data and draws a solid turquoise fill along the full path. At 0% the dark
channel is empty. The fill grows from the centerline toward both sides until
it reaches the inner walls at 100%. Missing or non-finite values render as
an empty pipe.

Set `trackColor` and `fillColor` to plain colors or accessors receiving the
edge and its clamped percentage. The track accessor receives `null` for a
missing or non-finite value, so it can distinguish an unknown reading from
0%. Set `fillDirection: 'source-to-target'` or `'target-to-source'` to fill
along the length of the path. Both exporters use the same partial path for
directional fills. The default `'center'` fills across the pipe's width.

```ts
import {
  CanvasGraphRenderer,
  createWaterpipeEdgeVisual
} from '@graphspotlight/renderer'

type LinkData = { utilization: number; width?: number }

const visuals = {
  edge: createWaterpipeEdgeVisual<unknown, LinkData>({
    utilization: 'utilization',
    width: 18,
    getWidth: (edge) => edge.data?.width,
    trackColor: (_edge, percent) => (percent === null ? '#64748b' : '#0d2638'),
    fillColor: (_edge, percent) => (percent >= 90 ? '#fb923c' : '#22d3ee'),
    fillDirection: 'source-to-target',
    override: (edge) => (edge.id === 'maintenance' ? null : undefined)
  })
}

// Vanilla: pass renderer to createGraphEngine({ graph, renderer }).
const renderer = new CanvasGraphRenderer({ visuals })
```

In React, pass `visuals={visuals}` to `<Graph graph={graph} />`. A custom
`rendererFactory` configures its own renderer. Set `utilization` to an accessor
such as `(edge) => edge.data?.utilization` to derive the percentage.
`override` can also return a different `CanvasEdgeVisual` for any edge.

The outer width controls picking and viewport culling. The resolver measures
widths in CSS pixels by default. Set `widthUnit: 'world'` to scale both
`width` and per-edge `getWidth` values with zoom. In world mode picking
follows the outer stroke, including its rounded caps. Canvas and bitmap exports
paint the contour, track and centered utilization band. SVG exports draw the
same strokes as vector paths. With zero utilization, the contour and track
remain visible.

```ts
const visuals = {
  edge: createWaterpipeEdgeVisual({
    utilization: 'utilization',
    width: 18,
    widthUnit: 'world'
  })
}
```

Open the Waterpipe demo with `?width-unit=world` to try the world-width recipe.

## Repeat a drawing along an edge

`createCanvasEdgePatternVisual({ length, width, draw })` repeats a small drawing
along the edge, for example beads, chevrons or rail ties. `length` and `width`
are CSS pixels. In `draw`, the edge runs along x from 0 to `length`, and y is 0
on it. Arrows and the glow of the style stay. SVG exports need the raster policy
for these edges.

The [WebGL renderer](../guides/gpu.md#your-own-drawings-with-webgl) draws this
kind of edge on the graphics card, and also the ready-made edge styles and your
own node drawings. Give a node
visual a `pictureKey` there, so that equal nodes share a picture.

## Your own edges

`GraphEdgeLine` lets your own component draw a line as SVG, like the custom edges of
React Flow. Put it inside `Graph`:

```tsx
import { Graph, GraphEdgeContent, GraphEdgeLine } from '@graphspotlight/react'

const view = (
  <Graph graph={graph} style={{ height: 480 }}>
    <GraphEdgeLine>
      {(edge) => (
        <path
          d={edge.path}
          fill="none"
          stroke={edge.selected ? 'crimson' : 'teal'}
          strokeWidth={5}
          strokeDasharray="10 5"
        />
      )}
    </GraphEdgeLine>
    <GraphEdgeContent>
      {(edge) => <button type="button">{edge.label}</button>}
    </GraphEdgeContent>
  </Graph>
)
```

Your function gets everything that is listed [below](#buttons-and-other-content-on-edges),
and the course of the line:

| Value                        | What it is                                                                           |
| ---------------------------- | ------------------------------------------------------------------------------------ |
| `path`                       | The line for the `d` of a `<path>`, with its curve, its bends and its parallel lines |
| `sourcePoint`, `targetPoint` | Where the line meets the two nodes, as `{ x, y }`, for a course of your own          |
| `middlePoint`                | Halfway along the line                                                               |

All are in the coordinates of the graph, so your drawing grows with the nodes. It lies
below the nodes. Hovering, clicking and the keyboard work as with a drawn line, along
`path`. An active line gets a soft glow. Your lines have no arrowhead unless you draw
one, for example with an SVG `<marker>`. The graph still draws the name.

HTML goes into `GraphEdgeContent`, because the lines lie below the nodes, where no
click reaches a button.

- `when` chooses the edges that you draw. The graph draws the others, for example
  `when={(edge) => edge.data?.kind === 'pipe'}`.
- Below the zoom in `minZoom`, `0.3` by default, the graph draws ordinary lines. That
  keeps very large graphs fast.

In Vue, the slot gets the edge: `<GraphEdgeLine v-slot="{ edge }">`. In Svelte, it is
the argument of the snippet. Angular needs the prefix `svg:`, and the imports
`GraphEdgeLineComponent` and `GraphEdgeLineDirective`:

```html
<graphspotlight-edge-line>
  <ng-template graphspotlightEdgeLine let-edge>
    <svg:path [attr.d]="edge.path" fill="none" stroke="teal" />
  </ng-template>
</graphspotlight-edge-line>
```

Without a framework, `attachGraphEdgeLine` gives you an SVG group to fill:

```ts
import { attachGraphEdgeLine } from '@graphspotlight/engine'

const lines = attachGraphEdgeLine(engine, {
  render(group, edge) {
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'path')
    line.setAttribute('d', edge.path)
    line.setAttribute('stroke', 'teal')
    line.setAttribute('fill', 'none')
    group.replaceChildren(line)
  }
})
// Later: let the graph draw them again.
lines()
```

Exported images show ordinary lines. To have your drawing in them too, draw on the
canvas with `visuals.edge`, as for the [Waterpipe edges](#waterpipe-edges).
<a href="../../storybook/?path=/story/react-building-blocks--edge-line" target="_self">Try
railways and ferries in Storybook</a>.

## Buttons and other content on edges

`GraphEdgeContent` puts your own components on the lines, for example a button, a
badge or a field. Put it inside `Graph`:

```tsx
import { Graph, GraphEdgeContent } from '@graphspotlight/react'

const view = (
  <Graph graph={graph} style={{ height: 480 }}>
    <GraphEdgeContent>
      {(edge) => (
        <button type="button" onClick={() => removeEdge(edge.id)}>
          Remove {edge.label}
        </button>
      )}
    </GraphEdgeContent>
  </Graph>
)
```

Your function gets `id`, `sourceId`, `targetId`, `label`, `data`, `selected` and
`hovered`. The content follows the line when the camera or a node moves. A click on
it is a click on the edge, except on its buttons, links and fields. It works with
Canvas and WebGL.

| Option      | What it does                                                           |
| ----------- | ---------------------------------------------------------------------- |
| `when`      | Chooses the edges with content. The others keep their name             |
| `at`        | The place on the line, from `0` at the source to `1` at the target     |
| `fixedSize` | Keeps the size of the content while people zoom                        |
| `keepLabel` | Draws the name of the edge as well                                     |
| `minZoom`   | No content below this zoom. `0.3` by default, and `0` with `fixedSize` |

To show a button only while people look at a line, use
`when={(edge) => edge.selected || edge.hovered}`. This is also the fastest way for
large graphs. For content at several places of a line, use the component more than
once with a different `at`.

Vue passes the edge to the slot, Svelte to the snippet and Angular to a template:

```vue
<Graph :graph="graph">
  <GraphEdgeContent v-slot="{ edge }">
    <button type="button" @click="removeEdge(edge.id)">Remove</button>
  </GraphEdgeContent>
</Graph>
```

```svelte
<Graph {graph}>
  <GraphEdgeContent>
    {#snippet children(edge)}
      <button type="button" onclick={() => removeEdge(edge.id)}>Remove</button>
    {/snippet}
  </GraphEdgeContent>
</Graph>
```

```html
<graphspotlight-graph [graph]="graph">
  <graphspotlight-edge-content>
    <ng-template graphspotlightEdge let-edge>
      <button type="button" (click)="removeEdge(edge.id)">Remove</button>
    </ng-template>
  </graphspotlight-edge-content>
</graphspotlight-graph>
```

In Angular, import `GraphEdgeContentComponent` and `GraphEdgeDirective`.

Without a framework, call `attachGraphEdgeContent` once the graph is on the page:

```ts
import { attachGraphEdgeContent } from '@graphspotlight/engine'

const content = attachGraphEdgeContent(engine, {
  when: (edge) => edge.selected,
  render(element, edge) {
    element.textContent = `From ${edge.sourceId} to ${edge.targetId}`
  }
})
// Later: remove it again.
content()
```

`render` runs again when the edge changes, and may return a function that cleans up.

Exported images leave this content out. Screen readers reach its buttons and fields in the
order of the page, and the graph keeps its own list of edges.
<a href="../../storybook/?path=/story/react-building-blocks--edge-content" target="_self">Try
it in Storybook</a>.

## SVG and HTML edge overlays

For most apps, [your own edges](#your-own-edges) need less code and work with WebGL
as well. These layers belong to the Canvas renderer alone.

Register a layer on the Canvas renderer to render live DOM at resolved edges.
The layer supplies the original edge ID and data, the screen-space geometry,
an SVG path string, and an anchor at a fraction of the path length. The
default anchor is the halfway point. Pan, zoom, drag, and routing update the
path and reposition overlays. An HTML overlay keeps its size in CSS pixels.

### Vanilla overlay

```ts
import { createEdgeOverlayLayer } from '@graphspotlight/renderer'

renderer.addLayer(
  createEdgeOverlayLayer({
    overlay: {
      kind: 'html',
      anchor: 0.6,
      mount(host, context) {
        const button = host.ownerDocument.createElement('button')
        button.type = 'button'
        button.textContent = `Inspect ${context.edge.id}`
        button.addEventListener('click', () => inspectEdge(context.edge.id), {
          signal: context.signal
        })
        host.append(button)
      }
    },
    override: (edge) => (edge.id === 'maintenance' ? null : undefined)
  })
)
```

For SVG use `kind: 'svg'`. The mount receives an SVG `<g>` inside a shared
SVG viewport. Append an SVG `<path>`, set its `d` to `context.path` or to your
own path, and update it in the returned `update(next)` callback. Use unique
layer IDs to add both SVG and HTML overlays to the same edge.

### React overlay

```tsx
import { createRoot } from 'react-dom/client'
import { Graph, createReactEdgeOverlayLayer } from '@graphspotlight/react'
import {
  CanvasGraphRenderer,
  type EdgeOverlayContext
} from '@graphspotlight/renderer'

function EdgeStroke({ path }: EdgeOverlayContext) {
  return (
    <path
      d={path}
      fill="none"
      stroke="#0891b2"
      strokeWidth={4}
      strokeDasharray="8 4"
    />
  )
}

const rendererFactory = () => {
  const renderer = new CanvasGraphRenderer()
  renderer.addLayer(
    createReactEdgeOverlayLayer({
      createRoot,
      overlay: { kind: 'svg', component: EdgeStroke }
    })
  )
  return renderer
}

// Use the same factory with `kind: 'html'` and a component returning a button.
const view = (
  <Graph
    graph={graph}
    role="group"
    ariaLabel="Network relationships"
    rendererFactory={rendererFactory}
    style={{ height: 400 }}
  />
)
```

An interactive HTML overlay owns pointer and keyboard input inside its
content. The Canvas still picks its edges through gaps and decorative SVG
paths. Application-drawn SVG can opt into its own pointer handling with CSS
`pointer-events`. The graph's Canvas picking follows its resolved path. Use
`visuals.edge` for a custom Canvas hit region. For an SVG-only appearance
with the standard centerline hit region, return
`createCanvasEdgeStrokeVisual(hitWidth, () => {})` for that edge.
Use native buttons for actions and `interactive: false` for passive labels.
Keep mount functions or React component types stable to preserve local state.
The layer removes entries as their edges disappear or move outside the viewport.
When a focused overlay is removed, focus goes to the graph host by default.
Make the Vanilla host focusable with `tabindex="0"` or provide a
`focusFallback` that returns an appropriate element.

### Action on the selected edge

The Waterpipe example (`examples/vanilla/waterpipe`) shows one action,
**Details**, on the selected pipe and keeps it on the right relationship when
two pipes connect the same devices:

- The layer's `override` returns `undefined` only for
  `snapshot.interaction.selectedEdgeIds[0]` and `null` for every other edge,
  so at most one overlay exists. Changing the selection or unmounting the
  renderer removes it.
- The overlay reads `context.edge.id`, the original edge ID, not the
  position of the pipe. Pan, zoom, node moves and routed paths reposition it
  through `update(next)`.
- The action sits beside the pipe, on the outer side of the curve, so the
  selected path and the parallel pipe stay visible. Offset the overlay
  **host** (for example with CSS `translate`), not only the button inside it.
  The host is the input target of the exclusive layer and would otherwise stay
  on the pipe as an invisible box that swallows edge picks.
- The layer stops pointer, wheel and keyboard events at its root. Pressing
  the button or starting a drag on it never selects an edge again and never
  pans the graph. A plain `pass-through` HTML layer gives no such guarantee:
  its root ignores pointer input and lets events continue to the graph host.
- Pointer and Tab/Enter trigger the same native button. Closing the details
  dialog returns focus to the button. If the edge was filtered or removed in
  the meantime, focus goes to the link list (`focusFallback` and the dialog's
  own fallback use the same element).
- The same details stay reachable from the link list's **Link details**
  button when the pipe is hidden by a view filter or outside the viewport.

For a button without the path of the line,
[`GraphEdgeContent`](#buttons-and-other-content-on-edges) needs less code.

PNG and SVG exports contain the Canvas scene and omit live DOM overlays,
including SVG elements mounted in the overlay. For an exportable fallback,
draw the visual on Canvas and use the Canvas visual's `svg` callback for
vector export. The SDK reports omitted DOM layer IDs in export metadata.

## Path-bound edge strokes

Use `createCanvasEdgeStrokeVisual(width, draw)` when your paint follows the
resolved centerline. The callback receives `edge.data`, the resolved
`edge.style` (including interaction styles), and `geometry`. Its Canvas
context starts with the declared width, resolved stroke color and opacity.
`traceEdgePath` appends the full path from source to target, with support for
straight, quadratic, parallel, loop and explicitly routed polyline edges.

Declare the widest stroke in CSS pixels and keep caps and joins inside that
stroke envelope. The helper uses that width for culling, clipping and picking.
The entire centerline is pickable within `max(6, width / 2)` CSS pixels even if
the painted stroke is thinner, dashed or only partially filled. Use
`CanvasEdgeVisual` directly when you need a different hit region. The
renderer restores Canvas state and clears the current path after custom edge
drawing. Return `null` from the resolver to keep the standard edge, or omit
`simplified` to use the standard edge at reduced detail. Callback errors
propagate after Canvas state is restored.

### Vanilla

```ts
import {
  CanvasGraphRenderer,
  createCanvasEdgeStrokeVisual,
  traceEdgePath
} from '@graphspotlight/renderer'

type LinkData = { monitored: boolean }

const monitoredLink = createCanvasEdgeStrokeVisual<unknown, LinkData>(
  10,
  (context, { geometry }) => {
    context.lineCap = 'round'
    context.lineJoin = 'round'
    context.beginPath()
    traceEdgePath(context, geometry)
    context.stroke()
  }
)

const rendererFactory = () =>
  new CanvasGraphRenderer<unknown, LinkData>({
    visuals: {
      edge: (edge) => (edge.data?.monitored ? monitoredLink : null)
    }
  })

const renderer = rendererFactory()
// Pass renderer to createGraphEngine({ graph, renderer }).
```

### React

Keep the factory from the Vanilla snippet at module scope and pass it to
`Graph`. The same typed edge data selects the visual when the graph updates.

```tsx
import { Graph } from '@graphspotlight/react'

export function MonitoredNetwork() {
  return (
    <Graph<unknown, LinkData>
      graph={{
        nodes: [
          { id: 'core', position: { x: -80, y: 0 } },
          { id: 'access', position: { x: 80, y: 0 } }
        ],
        edges: [
          {
            id: 'uplink',
            source: 'core',
            target: 'access',
            data: { monitored: true }
          }
        ]
      }}
      rendererFactory={rendererFactory}
      style={{ height: 360 }}
    />
  )
}
```

### Waterpipe example

The [Waterpipe demo](/vanilla/waterpipe/) reads utilization as a percentage
from `edge.data.utilization`. Each pipe uses a fixed channel width for capacity
and a centered stroke whose width represents the fraction used. Arrowheads
follow the path at the target, including on curves and loops. A dashed outer
contour and the Details button identify the selected link.

A pass-through [HTML layer](custom-layers.md) positions the badges at
`geometry.label` for each render snapshot, so the badges follow camera and
node changes. The PNG contains the pipe and its liquid fill. It omits HTML
badges and reports their layer ID, `utilization-badges`, in
`GraphImageExport.omittedLayerIds`. SVG export requires its own visual
primitives.

Try the <a href="../../storybook/?path=/story/waterpipe-capacity--move-the-bottleneck" target="_self">live Waterpipe capacity story</a>
to change a link's capacity and see the maximum flow and minimum cut update
in place. The story includes a copyable React example.

### Two actions on one card

Open the <a href="../../storybook/?path=/story/node-badge-actions--inspect-status" target="_self">status badge recipe</a> to copy the TypeScript and CSS. Each measured Canvas card has an Alerts button and a Checks button. The host receives the original node ID and action ID and looks up current status details when activated.

Save the two sources as `node-badge-actions.ts` and `node-badge-actions.css`. Mount them in a sized, focusable graph region and send both callbacks to your host UI:

```html
<div
  id="services"
  role="region"
  aria-label="Service graph"
  tabindex="-1"
  style="position: relative; height: 360px"
></div>
<p id="detail" role="status"></p>
```

```ts
import { mountNodeBadgeActions } from './node-badge-actions'

const graph = document.querySelector<HTMLElement>('#services')!
const detail = document.querySelector<HTMLElement>('#detail')!
const announce = (message: string) => {
  detail.textContent = message
}
const badges = mountNodeBadgeActions(graph, announce, announce)
// On host unmount, call badges.destroy().
```

The HTML layer positions native buttons with `worldToScreen` in CSS pixels, so its targets keep their size across zoom levels and display densities. Only the controls accept pointer input. The card center still selects and drags the node. Tab moves between actions, Enter or Space activates one, and Escape dismisses its tooltip. Updating a visible node preserves its buttons and focus. Filtering out a focused button returns focus to the named graph region.

When the projected card is narrower than 155 CSS pixels, the buttons move outside the card and show a symbol and count. Their accessible names still include the node, count and status. The fixed-size controls need space between neighboring cards. Dense layouts may need a host detail panel for the actions.

PNG and SVG retain the graph geometry. Both exports report the HTML controls in `omittedLayerIds`. Include a status summary or provide static drawing primitives if status must travel with the image.
