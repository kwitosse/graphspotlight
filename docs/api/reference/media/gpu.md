---
title: WebGL Graph Rendering and GPU Layout
description: Optional, experimental packages that draw a graph with WebGL2, run a force layout on the GPU and show a density overview.
---

# GPU rendering and layout

Three experimental opt-in packages move work to the GPU. None of them is
imported by the core packages, and each falls back to the Canvas or CPU path
when WebGL2 is not available.

::: warning Measure first
Keep Canvas and CPU layouts as the default. The benchmark measurements come from specific Chromium runs. The candidate A/B run failed
qualification. Measure the opt-in backend with your own workload and devices.
:::

## WebGL renderer

`@graphspotlight/renderer-webgl` implements the same `GraphRenderer` contract as the
default `CanvasGraphRenderer`.

```ts
import { createGraphEngine } from '@graphspotlight/engine'
import { createGraphRenderer } from '@graphspotlight/renderer-webgl'

// 'canvas' (default), 'webgl' (opt in) or 'auto' (WebGL2 when available)
const renderer = createGraphRenderer({ renderer: 'webgl' })
const engine = createGraphEngine({ graph, renderer })
engine.mount(container)
```

Use `getFrameReport()` and `onBackendChange` on `WebGLGraphRenderer` to see
which backend painted a frame and why. Open the
<a href="../../storybook/?path=/story/webgl-inspection--inspect-surface" target="_self">renderer inspection story</a>
to compare selection, dashes, and the Canvas-backed export.

### Renderer feature matrix

**Native** means the named backend implements the feature. **Defined fallback**
means a Canvas path with a specific scope, such as a label overlay, an export
pass, or a whole-frame fallback. **Not offered** means that renderer gives
the application no option to enable the feature.

| Feature                                                          | Canvas renderer | WebGL renderer   | Rendering and export behavior                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ---------------------------------------------------------------- | --------------- | ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Your own node drawings, edge patterns and ready-made edge styles | Native          | Native           | WebGL paints each different look once into a texture, see [your own drawings](#your-own-drawings-with-webgl). Canvas paints the entire frame (`custom-visual`) if there are other edge drawings or moving node drawings, close up, with reduced display detail, or if they do not fit. PNG includes the ready image or the current asset fallback. SVG uses a declared vector companion if supplied, or the configured raster, omit or error policy. |
| Icon, image and badge node styles                                | Native          | Native           | WebGL paints each different look once into a texture and draws it with its node, so a node in front covers it. If a picture is wider than about 1,000 pixels on screen, there are more than 16,000 different ones, or the display detail is reduced, they are on the Canvas 2D label overlay above all nodes instead. PNG/SVG export draw them with their nodes.                                                                                     |
| Static labels, including paint alpha and visibility              | Native          | Defined fallback | WebGL uses a Canvas 2D label overlay on successful WebGL frames. From 1,000 visible labels on, it draws each label once into a texture and only moves the texture after that. Label layout and visibility are shared. PNG/SVG export use the corresponding Canvas label layout.                                                                                                                                                                      |
| Time-based label fading                                          | Not offered     | Not offered      | There is no built-in interpolation of label opacity or visibility. Static label paint alpha and detail-driven visibility are available.                                                                                                                                                                                                                                                                                                              |
| Resolved selection styles on nodes and edges                     | Native          | Native           | Supported fill, stroke and opacity reach the WebGL draw from the resolved snapshot. Selected label paint uses the label overlay. Canvas-backed export uses the selection styles in the snapshot.                                                                                                                                                                                                                                                     |
| Opt-in native color transitions                                  | Native          | Not offered      | Canvas interpolates eligible `node.fill`, `node.stroke` and `edge.stroke` colors. PNG/SVG capture a successful paint sample. WebGL uses canonical snapshot colors, including during whole-frame fallback and in export.                                                                                                                                                                                                                              |
| Visible dashed edges                                             | Native          | Native           | WebGL paints one piece of each different dash pattern into a texture and repeats it along the edge. Canvas paints the entire frame (`edge-dash`) with `worldEdgeStroke`, and until the code for dashes has loaded.                                                                                                                                                                                                                                   |
| Picking and label picking                                        | Native          | Defined fallback | The internal Canvas renderer handles picking using shared geometry and the configured label policy.                                                                                                                                                                                                                                                                                                                                                  |
| PNG and SVG export                                               | Native          | Defined fallback | WebGL delegates export to its internal Canvas renderer. These outputs are Canvas renderings of the configured snapshot, independently of the displayed WebGL frame.                                                                                                                                                                                                                                                                                  |

The public `WEBGL_RENDERER_CAPABILITIES` values `gpu`, `canvas-pass` and
`canvas-fallback` remain compatible. Its grouped `canvas-fallback` entry for
layers, edge flow, style transitions and crossings identifies
options unavailable on `WebGLGraphRenderer`. To use them, create a
`CanvasGraphRenderer` directly. See [managed images](../concepts/managed-visual-assets.md)
and [Canvas color transitions](../concepts/styling.md#optional-native-color-transitions)
for setup and export details.

### Your own drawings with WebGL

`WebGLGraphRenderer` takes the same `visuals` as `CanvasGraphRenderer`. It
paints a drawing once and then only moves the picture, so thousands of nodes
with a shape of your own pan and zoom like built-in shapes:

```ts
import {
  createCanvasEdgePatternVisual,
  type CanvasNodeVisual
} from '@graphspotlight/renderer'
import { WebGLGraphRenderer } from '@graphspotlight/renderer-webgl'

const kite: CanvasNodeVisual = {
  bounds: () => ({ minX: -13, minY: -17, maxX: 13, maxY: 17 }),
  // Equal text: these nodes share one picture for each style.
  pictureKey: () => 'kite',
  draw(context) {
    context.moveTo(0, -16)
    context.lineTo(12, -4)
    context.lineTo(0, 16)
    context.lineTo(-12, -4)
    context.closePath()
    context.fill()
    context.stroke()
  },
  hitTest: ({ x, y }) => Math.abs(x) < 12 && Math.abs(y) < 16
}

const beads = createCanvasEdgePatternVisual({
  length: 10,
  width: 6,
  draw(context) {
    context.arc(5, 0, 2.5, 0, 2 * Math.PI)
    context.fill()
  }
})

const renderer = new WebGLGraphRenderer({
  visuals: { node: () => kite, edge: () => beads }
})
```

- All [ready-made edge styles](../concepts/ready-made-styles.md#edge-styles) are drawn on the
  graphics card as well, also those that move. With more than 300 of them, their
  waves, ties and dashes stretch while the camera zooms, and get their exact size
  when it rests.
- Without `pictureKey`, every node gets a picture of its own. There is room for
  16,000 of them. With more, Canvas paints the frame.
- A drawing may depend only on its node or edge. If it uses anything else, call
  `renderer.invalidateVisuals()` after that has changed.
- Edges need `createCanvasEdgePatternVisual`, which repeats a small drawing
  along the edge. With any other edge drawing, or with `animated: true`, Canvas
  paints the whole frame, and `getFrameReport()` gives `custom-visual`.
- Exported images use the same drawings, painted by Canvas.

The story <a href="../../storybook/?path=/story/own-shapes-on-gpu--draw-own-shapes" target="_self">Draw your own shapes with WebGL</a>
shows both.

WebGL2 unavailability, shader/program initialization failure and context loss
use whole-frame Canvas fallback. The corresponding report reasons are
`webgl-unavailable`, `initialization-failed` and `context-lost`. Treat WebGL2
availability as a capability probe. Measure cold shader initialization and
first paint separately from warm frames when evaluating devices.

### Very large graphs

With more than 100,000 painted shapes, the renderer keeps the camera moving and
completes the picture when it rests:

- **All nodes are always drawn.** While the camera moves, each frame shows the
  last image at its new place and paints a part of the next one.
- **Long edges are thinned out in motion.** A line costs as much as it is long on
  screen. If all lines together take too long, short ones stay and only a share of the
  long ones is drawn, always the same ones. See-through lines get stronger, so
  that the picture keeps its overall shade. About 0.1 seconds after the last
  movement, all edges are painted in small steps, and the page stays responsive.
- **Curves keep their shape while you zoom** by up to a factor of two, and
  get their exact shape at rest.
- **Nodes get smaller in a crowd.** The default smallest size of 4 pixels, and
  a `minSize` of your own, shrink where nodes would cover everything with one color.
  Nodes with a glow, such as selected and hovered ones, keep their size.

Data, picking and export always contain every edge.

The GPU removes per-item raster work only. Snapshot creation, layout, label
layout and DOM work stay the same.

## GPU force layout

`@graphspotlight/layout-webgl` takes the same options and forces as
`createForceLayout` from `@graphspotlight/layouts`.

```ts
import { createWebGLForceLayout } from '@graphspotlight/layout-webgl'

const layout = createWebGLForceLayout({ iterations: 120, seed: 82 })
engine.applyLayoutResult(await layout.run(engine.snapshot()))
layout.getLastReport() // { backend: 'webgl' | 'cpu', fallbackReason?, timings }
```

Results match the CPU layout within a tolerance and repeat exactly on the same
device. Without WebGL2 or float render targets, above `maxNodes`, after context
loss or for non-finite output, the run falls back to `createForceLayout` unless
you pass `fallback: 'error'`. Accessor profiles are not supported. On software
GL the exact many-body pass is slower than the CPU solver.

## Density overview

`@graphspotlight/layer-density` paints a density grid below the nodes when you zoom
out on a very dense graph. Nodes stay drawn and pickable, and each cell exposes
its member ids for drill-down.

```ts
import { CanvasGraphRenderer } from '@graphspotlight/renderer'
import { createDensityOverview } from '@graphspotlight/layer-density'

const renderer = new CanvasGraphRenderer()
const overview = createDensityOverview({
  maxZoom: 0.75,
  minNodes: 500,
  onChange: (state) => (liveRegion.textContent = state.description)
})
renderer.addLayer(overview.layer)

// Later, on a click that missed every node:
const cell = overview.cellAt(point)
if (cell) engine.setInteractionState({ selectedNodeIds: cell.nodeIds })
```

## Measure on your hardware

From a source checkout:

```sh
pnpm renderer:benchmark          # Canvas vs WebGL renderer
pnpm layout:gpu:benchmark -- --gpu  # CPU vs GPU force layout
pnpm test:e2e:renderer-webgl     # browser checks for all three packages
```

The feature matrix was checked with synthetic Canvas and
Chromium/SwiftShader WebGL2 fixtures. Software WebGL proves which code path
ran. It supplies no hardware timing or production budget. Compare Canvas with WebGL and CPU with GPU layouts separately on representative
devices, recording the GPU, browser, workload and warm-up. Keep long-session memory, worker transfer and
interaction performance as separate measurements.

API reference:
[renderer-webgl](../api/reference/modules/_graphspotlight_renderer-webgl.html),
[layout-webgl](../api/reference/modules/_graphspotlight_layout-webgl.html),
[layer-density](../api/reference/modules/_graphspotlight_layer-density.html).
