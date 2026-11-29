# GPU rendering and layout

Three experimental opt-in packages move work to the GPU. None of them is
imported by the core packages, and each falls back to the Canvas or CPU path
when WebGL2 is not available.

::: warning Measure first
These packages have only been measured on software GL so far. A measurement on
real GPU hardware is still open. Until then, keep the Canvas renderer and
the CPU layouts as the default and switch only when your own measurement shows
a gain.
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

Nodes, edges and markers are drawn on the GPU. Labels, picking, image export
and SVG export use the shared Canvas code, so their results match the default
backend. Without WebGL2, after a lost context, or for a frame with dashed
strokes, the whole frame is painted by Canvas. `renderer.getFrameReport()` and
`onBackendChange` tell you which backend painted and why.

Custom Canvas visuals, renderer layers, edge flow, style transitions and
crossing jumps are not supported. `WEBGL_RENDERER_CAPABILITIES` lists the
matrix in code.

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

API reference:
[renderer-webgl](../api/reference/modules/_graphspotlight_renderer-webgl.html),
[layout-webgl](../api/reference/modules/_graphspotlight_layout-webgl.html),
[layer-density](../api/reference/modules/_graphspotlight_layer-density.html).
