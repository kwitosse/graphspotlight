---
title: Export a Graph as PNG in the Browser
description: Save the viewport, the visible graph or a selection as a PNG, JPEG or WebP image, with size limits and what is left out.
---

# Bitmap export

`CanvasGraphRenderer.exportImage()` exports the viewport, the visible graph or a selection as an image, PNG by default. HTML layers are not included.

The default copies the current viewport bitmap. Use a detached repaint to export the whole current visible graph or a selection:

```ts
const image = renderer.exportImage({
  scope: 'graph',
  pixelRatio: 3,
  padding: 24,
  backgroundColor: '#ffffff',
  layers: 'none',
  assets: 'error'
})
```

In React, capture the mounted Canvas renderer created by
`Graph`'s `rendererFactory` and export from that instance after the first render.
Create a fresh renderer on each factory call and drop your reference when the
graph unmounts. Vanilla and React use the same Canvas export methods.

Export preserves live camera, picking, source positions, HTML sessions and the
mounted Canvas. Pixel ratio changes backing resolution while retaining the
current zoom and style sizes. Graph bounds include current node shapes, custom
visual bounds, edge routes, arrows and measured labels. Curves and automatic
label placement use conservative envelopes, so crops can contain extra space.
This exports the current filtered/grouped view, including synthetic groups;
it does not reveal filtered source records or run a layout. With auto
[display detail](display-detail.md), these exports show every label and icon that the
live view leaves out while it is zoomed out.

For `scope: 'selection'`, omit `nodeIds`/`edgeIds` to use the current selection.
Explicit IDs must exist and be visible. Selected nodes include their connecting
edges; selected edges include endpoint nodes. Empty selection rejects. An empty
graph returns a blank image with `empty: true`. Unknown/disabled layer IDs reject.

`layers` accepts `all`, `none` or Canvas layer IDs. HTML is always omitted and
reported in `omittedLayerIds`. Canvas layers draw using their existing mounted
session; export does not remount them. Their arbitrary painted extents cannot be
inferred: graph crops use known graph geometry and the rectangles that a layer
returns from [`bounds`](custom-layers.md#make-room-for-a-layer), as the boxes around
groups do. `unboundedLayerIds` reports included Canvas layers without `bounds`,
whose content may be clipped. Layer callbacks must remain
pure apart from painting, and must not mutate captured engine/application state.
There is no automatic HTML rasterization.

Managed image presets report actually painted fallback resources in
`assetFallbacks`. The default `assets: 'fallback'` includes their current icons;
`assets: 'error'` rejects instead. Custom visuals may implement a pure
`exportStatus()` hook. Managed images require origin-clean loading; unsafe custom
Canvas/layer drawing can still cause encoding to fail with a CORS error.

For a reproducible capture, request application fonts with `document.fonts.load()`
and wait for `document.fonts.ready`. The next
frame then uses them. After other font changes, call
`renderer.invalidateLabels()` and render before taking a viewport copy.
Font readiness does not guarantee coverage for every glyph. Supply a fallback
stack and inspect the exported text on the target host. Use `assets: 'error'`
for a capture that requires ready managed images, and handle export errors
without replacing an existing successful download.

Use an explicit `pixelRatio` to choose a detached PNG backing resolution and
`backgroundColor: 'transparent'` for alpha. A detached bitmap rounds its backing
dimensions up to complete pixels. The default viewport copy uses the existing
mounted bitmap. Export padding applies uniformly to all sides; configure
asymmetric framing on the camera before exporting a viewport if needed.

Allocation defaults are 4096 pixels per dimension and 16 million pixels total.
They do not apply to the default viewport copy, which allocates no new bitmap.
`maxDimension`/`maxPixels` can lower these or raise them up to hard ceilings of
8192 and 32 million pixels. Pixel ratio is finite and at most 8. Allocation checks
run before setting the detached Canvas backing dimensions. Output metadata
includes bitmap and display dimensions, background, scope and layer omissions.

A graph that is too large for these limits fails with an error. Pass
`scale: 'fit'` with `scope: 'graph'` or `scope: 'selection'` to shrink it
instead: the export uses scale 1, or the largest smaller scale that fits.
Labels and strokes keep their size, so raise the limits when a large graph
needs more room between its nodes.

```ts
const wholeGraph = renderer.exportImage({ scope: 'graph', scale: 'fit' })
```

[Try the image export example](../../vanilla/image-export/index.html).

## Without a browser

The same picture can come from Node.js, see [pictures on a server](../guides/server-images.md).
