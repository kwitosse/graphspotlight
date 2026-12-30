---
title: Add a Minimap to a Network Graph
description: Add an overview map that shows the current viewport and supports pan and zoom by pointer, buttons and keyboard.
---

# Minimap overview

Add a small overview of the graph that shows the current viewport and lets users
pan and zoom. It does not replace accessible node and edge lists.

In React, put
[`<GraphMinimap />` inside `Graph`](react.md#zoom-buttons-minimap-and-your-own-content).
[Vue](vue.md#zoom-buttons-minimap-groups-and-trees) and
[Svelte and Angular](svelte-angular.md#zoom-buttons-minimap-groups-and-trees)
have the same component. Everywhere else, install the plugin described here.

The optional `@graphspotlight/layer-minimap` package builds the overview using public
engine extensions and renderer HTML layers. The filtered/grouped render snapshot
remains its only graph source. No layouts or extra engine run.

```ts
import { installGraphExtension } from '@graphspotlight/engine'
import { createMinimapPlugin } from '@graphspotlight/layer-minimap'

const overview = installGraphExtension(
  engine,
  createMinimapPlugin({
    renderer,
    label: 'Dependency overview'
  })
)
```

Without `width` and `height`, the overview is 200 by 140 pixels, or 180 by 120 with
`compact`. On a phone, it takes at most about a third of the width of the graph.
Choose a corner, dimensions and margin, or supply an application-owned external
`container`. Keep its label meaningful in your application. Arrow keys pan,
Shift pans farther, +/- zoom and Home centers the graph. Clicking outside the
viewport indicator recenters; dragging preserves its grab offset. Zoom buttons
provide another keyboard path. The minimap does not replace accessible node/edge
lists or other main-graph navigation controls.

Pan, zoom, filters, groups and resize update the viewport rectangle. Empty views
disable navigation. When the main viewport lies completely outside graph extent,
an edge indicator and status describe the off-overview state. The overview fits
graph bounds, not the moving camera bounds, so the mapping stays stable during
drag. Graph-bound or minimap-size changes end the current drag safely.

When the main graph is fitted, for example with `fitToView()` or after a layout, the
camera keeps its nodes out from under a minimap in a corner. If the minimap appears
after the graph was fitted, that fit is repeated once, unless someone has moved the
camera since. An overview in your own `container` outside the graph changes nothing.

Disable, dispose and engine destruction release DOM/listeners/pointer capture.
HTML-layer lifecycle also cleans up across unmount/remount. The widget is
excluded from main Canvas image export through the existing omitted-layer list.

Set `compact: true` for a plain overview without zoom buttons and visible
status text, in the colors of the graph theme. `onViewportChange` reports every
camera move that starts in the minimap.

The minimap needs a renderer with HTML layers, such as `CanvasGraphRenderer`.
The WebGL renderer has none.

### Share one container across graph views

Keep the overview container owned by the application. Dispose the previous
extension handle before creating a fresh plugin with the next renderer and
installing it on the next engine. An installation binds its callbacks to that
engine. Both engines can stay alive when the app switches between views.

```ts
import { installGraphExtension } from '@graphspotlight/engine'
import { createMinimapPlugin } from '@graphspotlight/layer-minimap'

const returnFocus = overviewElement.contains(
  overviewElement.ownerDocument.activeElement
)
previousOverview.dispose()
const nextOverview = installGraphExtension(
  nextEngine,
  createMinimapPlugin({ renderer: nextRenderer, container: overviewElement })
)
if (returnFocus) viewSwitchButton.focus()
```

The application chooses a stable focus target when it removes a focused
overview. A fresh overview leaves external focus where the application put it.
Dispose `nextOverview` when leaving that view.

The overview defaults to points and straight edges. Set the plugin's
`appearance` at creation or call `setAppearance` to change colors, show
resolved graph shapes, or use custom node Canvas visuals above a pixel threshold.
See the [React appearance example](../../react/minimap-appearance/index.html)
and the [package reference](../api/reference/modules/_graphspotlight_layer-minimap.html).
The pure coordinate model includes projected size, shape and fill and can power
application-owned overview rendering. Labels, HTML visuals, and custom edge
routes are omitted. No viewport resizing, lasso or graph editing occurs inside
this minimap.
