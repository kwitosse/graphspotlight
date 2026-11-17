# Bitmap export

`CanvasGraphRenderer.exportImage()` copies the current viewport bitmap. Use a
detached repaint to export the whole current visible graph or a selection:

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

Export preserves live camera, picking, source positions, HTML sessions and the
mounted Canvas. Pixel ratio changes backing resolution while retaining the
current zoom and style sizes. Graph bounds include current node shapes, custom
visual bounds, edge routes, arrows and measured labels. Curves and automatic
label placement use conservative envelopes, so crops can contain extra space.
This exports the current filtered/grouped view, including synthetic groups;
it does not reveal filtered source records or run a layout.

For `scope: 'selection'`, omit `nodeIds`/`edgeIds` to use the current selection.
Explicit IDs must exist and be visible. Selected nodes include their connecting
edges; selected edges include endpoint nodes. Empty selection rejects. An empty
graph returns a blank image with `empty: true`. Unknown/disabled layer IDs reject.

`layers` accepts `all`, `none` or Canvas layer IDs. HTML is always omitted and
reported in `omittedLayerIds`. Canvas layers draw using their existing mounted
session; export does not remount them. Their arbitrary painted extents cannot be
inferred: graph crops use known graph geometry, and `unboundedLayerIds` reports
included Canvas layers whose content may be clipped. Layer callbacks must remain
pure apart from painting, and must not mutate captured engine/application state.
There is no automatic HTML rasterization.

Managed image presets report actually painted fallback resources in
`assetFallbacks`. The default `assets: 'fallback'` includes their current icons;
`assets: 'error'` rejects instead. Custom visuals may implement a pure
`exportStatus()` hook. Managed images require origin-clean loading; unsafe custom
Canvas/layer drawing can still cause encoding to fail with a CORS error.

Allocation defaults are 4096 pixels per dimension and 16 million pixels total.
`maxDimension`/`maxPixels` can lower these or raise them up to hard ceilings of
8192 and 32 million pixels. Pixel ratio is finite and at most 8. Allocation checks
run before setting the detached Canvas backing dimensions. Output metadata
includes bitmap and display dimensions, background, scope and layer omissions.

[Try the image export example](https://graphora.194.164.194.141.sslip.io/vanilla/image-export/).
