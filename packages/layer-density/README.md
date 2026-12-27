# @graphspotlight/layer-density

Optional, derived density overview for very dense graphs.
It bins every visible node into a deterministic world-aligned grid and paints
the cells as a Canvas underlay below the nodes when zoomed out. Nodes stay
drawn and pickable; cells expose their member ids for explicit drill-down.

**Stability:** experimental. The API can change in any release.

```ts
import { CanvasGraphRenderer, fitBounds } from '@graphspotlight/renderer'
import { createDensityOverview } from '@graphspotlight/layer-density'

const renderer = new CanvasGraphRenderer()
const overview = createDensityOverview({
  maxZoom: 0.75,
  minNodes: 500,
  onChange: (state) => (liveRegion.textContent = state.description)
})
renderer.addLayer(overview.layer)

host.addEventListener('click', (event) => {
  const point = { x: event.offsetX, y: event.offsetY }
  if (engine.pick(point)) return
  const cell = overview.cellAt(point)
  if (!cell) return
  engine.setInteractionState({ selectedNodeIds: cell.nodeIds })
  const { minX, minY, maxX, maxY } = cell.bounds
  engine.setViewport(
    fitBounds(engine.getViewport(), {
      minX,
      minY,
      maxX,
      maxY,
      width: maxX - minX,
      height: maxY - minY
    })
  )
})
```

`computeDensityGrid`, `densityCellAt` and `paintDensityGrid` are exported for
custom layers. Canvas renderer only; the WebGL renderer has no layer support
yet. Try it on `/performance/renderer-comparison/?overview=density`.

## Heat map

`createHeatLayer` shades the areas where a value is high, for example delays,
errors or cost. Without `value`, it shows where nodes are close together.

```ts
import { CanvasGraphRenderer } from '@graphspotlight/renderer'
import { createHeatLayer } from '@graphspotlight/layer-density'

const renderer = new CanvasGraphRenderer<{ minutes: number }>()
renderer.addLayer(
  createHeatLayer({ value: ({ data }) => data?.minutes, radius: 90, max: 16 })
)
```

The heat of nearby nodes adds up, so an area with many small values can be as
red as one large value. Name the exact numbers in your app when they matter.
Without `max`, the hottest spot gets the last color; set it to compare several
graphs or times. `colors`, `opacity` and `levels` change the look. The layer
follows nodes that move and is part of PNG, SVG and PDF files.
