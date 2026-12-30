---
title: Export a Graph as SVG
description: Export the current graph as a standalone SVG file when you need vector output for print or design tools.
---

# Standalone SVG export

Export the current graph as a standalone SVG file. Use it when you need vector
output; exporting does not change the live view.

For a PDF from the same drawing, see [PDF export](pdf-export.md).

`CanvasGraphRenderer.exportSvg()` exports vector geometry from the current
snapshot without changing the live camera, Canvas bitmap, picking, label report
or source positions. In React, Vue, Svelte and Angular, call `exportSvg()` on the
graph handle with the same options. The standalone document declares its namespace, dimensions,
viewBox and viewport clip. Reopen `image.dataUrl` or save `image.svg` as an SVG
file. `exportGraphSvg(renderer, options)` rejects unsupported renderers clearly.

```ts
const image = renderer.exportSvg({
  scope: 'graph',
  scale: 'fit',
  padding: 24,
  unsupportedVisuals: 'raster',
  layers: 'all'
})
```

Scopes, explicit selection IDs, padding, background, layer selection and crop
limits match [bitmap export](bitmap-export.md). Graph means the current visible
filtered/grouped view; no layout runs and hidden source records stay excluded.
Built-in node shapes, resolved routes/parallel curves/self-loops, arrow triangles
and labels are vectors. Collapsed groups use their visible node bodies;
`createGroupBackgroundLayer` provides a vector hook for expanded group hulls.
Group/layer painting can extend beyond known graph crop bounds and is reported
in `unboundedLayerIds`.

For a graph or selection export that does not depend on the camera, pass
`scale: 'fit'`. It uses scale 1, or the largest smaller scale that stays within
`maxDimension` and `maxPixels`. Or pass a positive finite `scale` in SVG units per
world unit. For example, `{ scope: 'graph', scale: 0.3 }`
draws 1,000 world units across 300 SVG units before strokes, labels and padding.
The result reports the effective `scale`. Omitting the option uses the live zoom.
Viewport scope always crops the live view and rejects an explicit scale. The
same defaults for dimension and pixels apply, so reduce the requested scale if the
export exceeds them, or raise `maxDimension` up to 1,000,000 and `maxPixels` up to
its square: a drawing takes no memory for its pixels. With
`includeOmittedLabelCount: true`, `omittedLabelCount` in the result says how many visible labels are not in the file, most of them because
they would overlap. A larger `scale` makes room for them. With auto [display detail](display-detail.md), graph and
selection exports show every label and icon that the live view leaves out. If that
exceeds a limit, they show what the live view does. The arrow setting and manual
display-detail modes still apply. Label visibility rules still apply at the export scale. Graph scope
continues to use the current visible snapshot, including any grouping already
applied.

SVG consumes the same measured multiline label layout and placement as Canvas.
Rendered labels retain repeated spaces. If a label has a backplate, its text
halo uses that backplate color. This preserves legibility when the export
background differs from the area behind the text. Font family stacks are
escaped and reported in `fontFamilies`. Font weight is emitted in the SVG text
attributes.
Fonts remain system/browser resources: this exporter does not fetch or embed
font files, and another computer may substitute a font with different metrics.
When exact appearance across hosts matters, inspect a reopened SVG on those
hosts or choose PNG for fixed glyph pixels. A label's declared fallback stack
may still lack glyphs for a particular script.

Custom Canvas visuals can implement a pure synchronous `svg(visual)` hook,
returning `GraphSvgPrimitive[]` in the same coordinates as their Canvas drawing.
Canvas layers can implement `svg(context)` in their declared coordinates. Hooks
run under registry mutation guards and retain the same bounds/viewport clipping.
The AST supports rectangles, circles, ellipses, lines, polygons, polylines,
numeric-command paths, text and embedded images. It accepts no raw XML or path
strings, scripts, event attributes, external links, stylesheets or URL paints.
Text and attribute values are escaped; paint values must be plain CSS colors.
The exporter writes colors such as `oklch()` or `color-mix()` unchanged. Current
browsers draw them, but some desktop SVG editors do not.

Without a hook, `unsupportedVisuals: 'omit'` reports the omitted custom owner in
`omittedVisuals`; `'error'` rejects. `'raster'` paints that individual custom visual
into a bounded detached PNG and embeds it, preserving the rest of the document
as vectors. The picture has 3 pixels per CSS pixel, or fewer if many pictures would
exceed a limit. `rasterVisualIds` and `containsRasterImages` identify raster content.
Ring, meter, icon and badge presets provide vector hooks. Images can use this
explicit raster policy. Unsafe origin-unclean drawing rejects encoding.

Icons and badges from [node styles](../guides/styling.md#add-icons-images-and-badges)
are exported as vectors. Node style images are embedded as PNG, up to 512 pixels
wide or high, and listed in `rasterVisualIds`. An image that cannot be embedded is listed in `omittedVisuals`.

The grid of [`GraphGrid`](../guides/editing.md#show-a-grid-behind-the-graph) is left out
unless you pass `backdrop: true`. It is then part of the file as vectors.

Image primitives accept only embedded base64 PNG/JPEG/WebP/GIF with validated
header dimensions. Repeated payloads share one definition within the SVG and
count once toward the embedded raster pixel limit. Each placement still counts
toward the element limit. Image primitives never fetch URLs. HTML layers are
always omitted with metadata; Canvas-only layers are also reported as omitted. Export does not mount
layers or serialize application DOM. Layer hooks must not mutate captured app
state.

Default limits are 100,000 elements, 8 MB UTF-8 document bytes and 4 million
embedded raster pixels. Options `maxElements`, `maxBytes`, `maxRasterPixels` may
tighten these or raise them to hard ceilings of 250,000, 16 MB and 16 million.
Input work is bounded to 250,000 records; paths/point arrays have 10,000 entries
and coordinates are finite with magnitude at most one billion. Bitmap dimension
limits also apply to the document and each detached raster fallback. Referenced
image headers have their own 8192-dimension ceiling. These limits do not sandbox
application callback execution or browser image decoders.

[Try the export example](../../vanilla/image-export/index.html).

## Add a watermark

`addWatermark` writes a text over a finished picture, large across the middle or small
in a corner. An SVG keeps it as text. A PNG has to be painted again, so it comes as a
promise. In a PDF, add it to the SVG that the file is made from:

```ts
import {
  addWatermark,
  type CanvasGraphRenderer
} from '@graphspotlight/renderer'
import { exportGraphPdf } from '@graphspotlight/renderer/pdf'

export async function exportDraft(renderer: CanvasGraphRenderer) {
  const draft = { text: 'DRAFT' }
  const source = {
    text: 'Source: city archive',
    position: 'bottom-right'
  } as const
  return {
    svg: addWatermark(renderer.exportSvg({ scope: 'graph' }), draft),
    png: await addWatermark(renderer.exportImage({ scope: 'graph' }), source),
    pdf: await exportGraphPdf(
      {
        exportSvg: (options) => addWatermark(renderer.exportSvg(options), draft)
      },
      { scope: 'graph' }
    )
  }
}
```

`color`, `opacity`, `fontSize` and `fontFamily` change its look. A watermark is a note
for readers, not a protection: anyone can remove it from an SVG.
<a href="../../storybook/?path=/story/mark-picture--add-watermark" target="_self">Try it in Storybook</a>.

## Without a browser

The same picture can come from Node.js, see [pictures on a server](../guides/server-images.md).
