# @graphspotlight/layer-minimap

Optional framework-independent graph overview over public engine extensions and
renderer HTML layers. It creates no second engine, never changes source data
and requests no layouts.

**Stability:** optional package outside the six core packages. The API can still
change during the public alpha.

```ts
import { installGraphExtension } from '@graphspotlight/engine'
import { createMinimapPlugin } from '@graphspotlight/layer-minimap'

const overview = installGraphExtension(
  engine,
  createMinimapPlugin({
    renderer,
    label: 'Dependency overview',
    width: 200,
    height: 140,
    corner: 'bottom-right'
  })
)
overview.disable()
overview.enable()
overview.dispose()
```

`renderer` needs only the public `addLayer` registration API. Alternatively,
supply an application-owned `container` for page placement; the plugin removes
only its own panel. Engine destruction also disposes installed overviews.
Disabled/unmounted periods own no DOM, event listeners or pointer captures.

The overview uses current render snapshots, including filter/group membership,
resolved node sizes and intermediate animated positions. It draws straight edge
segments. Main Canvas exports explicitly omit this HTML layer.

Click outside the viewport indicator to center the main graph there. Drag the
indicator with its grab offset preserved, or drag after click-to-center. Arrows
pan, Shift increases the step, +/- zoom and Home centers the visible graph.
The focusable surface has a supplied accessible name, instructions and status;
it is an alternative navigation control, not an accessible semantic graph view.
Pointer and keyboard events never bubble into primary graph gestures.

Empty graphs keep controls discoverable but inactive. Single-point graphs use a
minimum finite extent. The real viewport rectangle may extend beyond the widget;
it is clipped for display, and a completely off-overview viewport gets an edge
indicator and explicit status. Extremely large, unrepresentable coordinates fail
clearly. Diagram edits, viewport resize handles, selection and minimap lasso are
outside this package.

Pure `createMinimapModel`, `worldToMinimap` and `minimapToWorld` exports support
custom UI without DOM. Model values are immutable and clone-safe. Each projected
node exposes its scaled width and height, shape, fill and opacity. The composable
filters example offers a “Show overview” button and uses the same public plugin.

Set `compact: true` for a plain overview: no zoom buttons, hidden status text and
the colors of the graph theme. `onViewportChange` reports camera moves that start
in the minimap. The React, Vue, Svelte and Angular packages have a ready
component for it.

## Appearance

Without options the minimap draws 5 CSS pixel points and straight edges with the
original palette. The React comparison example in `examples/react/minimap-appearance` switches between points, graph shapes and custom Canvas visuals in either theme.

**Colors.** Pass an appearance at creation or call the plugin's
`setAppearance` method on an existing installation. A call replaces the full
appearance, so omitted fields use their defaults. Supply literal CSS colors for
Canvas and panel colors. Buttons use their normal browser styling unless
overridden.

```ts
const plugin = createMinimapPlugin({ renderer })
const handle = installGraphExtension(engine, plugin)

plugin.setAppearance({
  palette: {
    panelBackground: '#111c30',
    panelText: '#e2e8f0',
    panelBorder: '#536781',
    buttonBackground: '#223758',
    buttonText: '#f8fafc',
    buttonBorder: '#627fa6',
    background: '#19283d',
    nodeFill: '#5eead4',
    edgeStroke: '#7e93b0',
    viewportFill: '#7dd3fc12',
    viewportStroke: '#7dd3fc'
  }
})
```

**Graph shapes.** `nodeMode: 'graph'` scales each resolved body into the overview.
It uses the resolved shape, fill and opacity. The minimum size applies to each
axis in CSS pixels after scaling. `nodeStyle` can override fill and shape based
on the current rendered node. `nodeFill` in the palette applies to points mode.

```ts
import type { MinimapAppearance } from '@graphspotlight/layer-minimap'

const shapes = {
  nodeMode: 'graph',
  minNodeSize: 3,
  nodeStyle: (node) =>
    node.data?.degraded ? { fill: '#f59e0b', shape: 'diamond' } : null
} satisfies MinimapAppearance<Service>

plugin.setAppearance(shapes)
```

**Custom visuals.** Return a Canvas visual or its `simplified` variant from
`nodeVisual`. The minimap calls its `bounds` and `draw` in node-local world
units and clips to the measured body. The visual receives an overview viewport
scale and center. The main renderer's display-detail policy is independent.
Below `minCustomNodeSize` on the shorter measured side, graph shapes remain
visible. The minimum fallback body size never triggers a custom draw.

```ts
import { createCanvasImageVisual } from '@graphspotlight/renderer'

const image = imageCache.acquire('/icons/service.png')
const visual = createCanvasImageVisual<Service>(image, {
  width: 40,
  height: 40
})

plugin.setAppearance({
  ...shapes,
  minCustomNodeSize: 12,
  imageAssets: [image],
  nodeVisual: (node) =>
    node.id === 'service' ? (visual.simplified ?? visual) : null
})
```

Import `createCanvasImageCache` and `createCanvasImageVisual` from
`@graphspotlight/renderer`, and `MinimapAppearance` from this package.
Image assets are application-owned. The minimap subscribes while mounted and
redraws when an image loads or fails. The existing image visual draws a fallback
for unavailable images. For other asynchronously changing data, call
`plugin.invalidate()` outside drawing callbacks. Keep callbacks synchronous.
The graph and custom modes cache the painted graph; camera-only movement redraws
the indicator over the cached content. Visibility, positions and resolved style
changes update the graph illustration. Canvas labels, badges, HTML and custom
edge routes remain outside minimap rendering.
