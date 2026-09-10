# Rendering And Layouts

Rendering and layout are separate package responsibilities. Layouts compute
world positions from graph snapshots. Renderers draw resolved snapshots and
perform hit testing.

## Canvas Renderer

`CanvasGraphRenderer` is the first concrete renderer. It owns one `<canvas>`
inside the container passed to `mount` and implements the public
`GraphRenderer` contract.

```ts
import { CanvasGraphRenderer, createViewport } from '@graphora/renderer'

const renderer = new CanvasGraphRenderer()
const viewport = createViewport({ width: 640, height: 360 })
```

The current Canvas renderer draws:

- background
- straight or simple curved edges
- directed end arrowheads
- nodes
- node and edge labels
- hover, focus, selection, and drag interaction overlays

Renderer snapshots are already resolved by the engine. Renderers should not
parse raw graph data directly.

## Viewport Model

The viewport is pure state:

- `center`: world coordinate shown at the center of the viewport
- `zoom`: pixels per world unit
- `width` and `height`: screen size in pixels
- `minZoom` and `maxZoom`: clamping range

Use `worldToScreen`, `screenToWorld`, `panBy`, `zoomAt`, and `fitBounds` for
coordinate and camera math.

## Picking

`renderer.pick(point, snapshot?)` returns a typed node, edge, canvas, miss, or
null result. The Canvas renderer picks nodes first, then visible straight and
quadratic edges along their drawn, arrow-clipped paths. Edge tolerance is at
least six CSS pixels, independent of zoom, or half the visible stroke width.
Hidden, transparent, and zero-width edges are excluded. Edge pick distance uses
world units. Self-loop geometry remains outside this implementation.

Interactions such as hover, clicks, and context menus consume pick results
instead of duplicating renderer hit testing.

## Layouts

Layouts consume immutable core graph snapshots and return plain result objects.
They do not mutate the store, mount DOM nodes, or depend on renderer or React
packages.

```ts
import { createCircularLayout, createForceLayout } from '@graphora/layouts'

const circular = createCircularLayout({ radius: 160 })
const force = createForceLayout({ iterations: 120, seed: 1 })
```

The current built-in layouts are:

- circular layout for deterministic snapshot-order placement
- bounded force layout backed by `d3-force`

The engine applies layout results when callers use `runLayout()` or
`applyLayoutResult()`.

## Examples

- `examples/vanilla/basic/`
- `examples/vanilla/force-layout/`
- `examples/performance/medium-graph/`
