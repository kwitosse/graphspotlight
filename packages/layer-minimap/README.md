# @graphspotlight/layer-minimap

Optional framework-independent graph overview over public engine extensions and
renderer HTML layers. It creates no second engine, never changes source data
and requests no layouts.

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
resolved node sizes and intermediate animated positions. Its Canvas simplifies
nodes to points and edges to straight segments; labels, custom edge routes and
rich-node HTML are omitted. Main Canvas exports explicitly omit this HTML layer.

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
custom UI without DOM. Model values are immutable and clone-safe. The composable
filters example offers a “Show overview” button and uses the same public plugin.
