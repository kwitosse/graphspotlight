# @graphspotlight/renderer-webgl

Optional WebGL2 backend for the existing `GraphRenderer` contract.
`CanvasGraphRenderer` stays the default; this package is an explicit opt-in.

**Stability:** experimental. The API can change in any release.

```ts
import { createGraphEngine } from '@graphspotlight/engine'
import { createGraphRenderer } from '@graphspotlight/renderer-webgl'

// 'canvas' (default), 'webgl' (opt in) or 'auto' (WebGL2 when available)
const renderer = createGraphRenderer({ renderer: 'webgl' })
const engine = createGraphEngine({ graph, renderer })
engine.mount(container)
```

What runs where:

- **GPU:** nodes (all built-in shapes and measured rectangles)
  as SDF instances with fill, stroke and opacity; edges (lines, curves,
  parallel edges, self-loops, routed polylines) and all endpoint markers,
  drawn as instances of the shared `@graphspotlight/renderer` geometry. Pans and zooms reuse
  the uploaded buffers.
- **Canvas pass:** labels use the shared label layout and collision policy and
  are painted on a Canvas 2D overlay. From 1,000 visible labels on, each one is
  painted once into a texture, which WebGL then moves. Call `renderer.invalidateLabels()`
  after fonts load, as with the default renderer. Picking, PNG and SVG export use the internal
  `CanvasGraphRenderer`. Export renders the snapshot on Canvas rather than
  copying pixels from the WebGL framebuffer.
- **Canvas fallback:** without WebGL2, after initialization failure or context
  loss, or for a frame with drawings that WebGL cannot show, Canvas paints the whole frame.
  `renderer.getFrameReport()` and `onBackendChange` say which backend painted
  and why. After successful WebGL context recovery, a frame with an
  unsupported feature still uses Canvas. WebGL resumes on a supported frame.

Icons, images and badges from node styles are drawn on the GPU with their nodes.
With reduced display detail, very close up, or with more than 16,000 different
pictures, they are drawn on the label overlay, above all nodes.

Dashes, your own node drawings, the ready-made edge styles such as
`createFlowEdgeVisual` and edges with `createCanvasEdgePatternVisual` are drawn on the GPU as well. Pass `visuals` as for `CanvasGraphRenderer`, and
see [your own drawings with WebGL](../../docs/guides/gpu.md#your-own-drawings-with-webgl)
for the limits. Other edge drawings and moving nodes need Canvas for the whole
frame.

Use `CanvasGraphRenderer` for renderer layers, edge flow, style transitions and crossing jumps. The WebGL
wrapper has no options for these features, even in a Canvas fallback frame.
Neither renderer offers built-in temporal label fading. Static label alpha and
detail-driven label visibility are supported on both paths.

`WEBGL_RENDERER_CAPABILITIES` lists what the GPU draws. Its grouped
`canvas-fallback` row also covers unavailable options. The
[renderer feature matrix](../../docs/guides/gpu.md#renderer-feature-matrix)
distinguishes in-frame Canvas delegation, whole-frame fallback and unavailable options.

The GPU removes per-item raster work only. Snapshot creation, layout, label
layout and DOM work are unchanged, so measure before switching:
`pnpm renderer:benchmark` compares both backends on the deterministic
performance fixture. After `pnpm build && pnpm examples:build:renderer-comparison`,
serve `dist/examples` and open `/performance/renderer-comparison/?renderer=webgl`
to run the same workload on your own GPU. Browser checks:
`pnpm test:e2e:renderer-webgl`.

Depends on:

- @graphspotlight/core
- @graphspotlight/renderer
