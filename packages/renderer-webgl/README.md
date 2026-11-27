# @graphora/renderer-webgl

Optional WebGL2 backend for the existing `GraphRenderer` contract (GAP-R13,
[ADR 0074](../../../product/decisions/0074-optional-webgl-renderer.md)).
`CanvasGraphRenderer` stays the default; this package is an explicit opt-in.

```ts
import { createGraphEngine } from '@graphora/engine'
import { createGraphRenderer } from '@graphora/renderer-webgl'

// 'canvas' (default), 'webgl' (opt in) or 'auto' (WebGL2 when available)
const renderer = createGraphRenderer({ renderer: 'webgl' })
const engine = createGraphEngine({ graph, renderer })
engine.mount(container)
```

What runs where:

- **GPU:** nodes (circle, square, diamond, rounded-rect, measured rectangles)
  as SDF instances with fill, stroke and opacity; edges (lines, curves,
  parallel edges, self-loops, routed polylines) and all endpoint markers,
  tessellated from the shared `@graphora/renderer` geometry. Pure pans reuse
  the uploaded buffers.
- **Canvas pass:** labels use the shared label layout and collision policy and
  are painted on a Canvas 2D overlay. Picking, image export and SVG export are
  delegated to an internal `CanvasGraphRenderer`, so results are identical to
  the default backend.
- **Canvas fallback:** without WebGL2, after a lost context, or for a frame with
  dashed strokes, the whole frame is painted by Canvas.
  `renderer.getFrameReport()` and `onBackendChange` say which backend painted
  and why. A restored context switches back to WebGL.

Not offered: custom Canvas visuals, renderer layers, edge flow, style
transitions and crossing jumps. Use `CanvasGraphRenderer` for those.
`WEBGL_RENDERER_CAPABILITIES` lists the matrix in code.

The GPU removes per-item raster work only. Snapshot creation, layout, label
layout and DOM work are unchanged, so measure before switching:
`pnpm renderer:benchmark` compares both backends on the deterministic
performance fixture. After `pnpm build && pnpm examples:build:renderer-comparison`,
serve `dist/examples` and open `/performance/renderer-comparison/?renderer=webgl`
to run the same workload on your own GPU. Browser checks:
`pnpm test:e2e:renderer-webgl`.

Depends on:

- @graphora/core
- @graphora/renderer
