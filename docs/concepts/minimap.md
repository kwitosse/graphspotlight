# Minimap overview

The optional `@graphspotlight/layer-minimap` package adds an overview using public
engine extensions and renderer HTML layers. The filtered/grouped render snapshot
remains its only graph source. No layouts or extra engine run.

```ts
const overview = installGraphExtension(
  engine,
  createMinimapPlugin({
    renderer,
    label: 'Dependency overview'
  })
)
```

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

Disable, dispose and engine destruction release DOM/listeners/pointer capture.
HTML-layer lifecycle also cleans up across unmount/remount. The widget is
excluded from main Canvas image export through the existing omitted-layer list.
The overview defaults to points and straight edges. Set the plugin's
`appearance` at creation or call `setAppearance` to change colors, show
resolved graph shapes, or use custom node Canvas visuals above a pixel threshold.
See the [React appearance example](../../react/minimap-appearance/index.html)
and the [package reference](../api/reference/modules/_graphspotlight_layer-minimap.html).
The pure coordinate model includes projected size, shape and fill and can power
application-owned overview rendering. Labels, HTML visuals, and custom edge
routes are omitted. No viewport resizing, lasso or graph editing occurs inside
this minimap.
