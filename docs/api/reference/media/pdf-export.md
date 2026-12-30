---
title: Export a Graph as PDF in the Browser
description: Download the current graph as a PDF with sharp lines and searchable text. Runs in the browser, needs no server and loads only when used.
---

# Export a PDF in the browser

Turn the current graph into a PDF with vector lines and real text. No server is
involved, and exporting does not change the live view.

```ts
import type { GraphPdfSource } from '@graphspotlight/renderer/pdf'

export async function downloadPdf(graph: GraphPdfSource) {
  // Loads the code for PDF files with the first download.
  const { exportGraphPdf } = await import('@graphspotlight/renderer/pdf')
  const pdf = await exportGraphPdf(graph, {
    scope: 'graph',
    scale: 'fit',
    padding: 24
  })

  const link = document.createElement('a')
  link.href = URL.createObjectURL(pdf.blob)
  link.download = 'graph.pdf'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
}
```

For an entry in the context menu, use [`getDownloadMenuItems`](../guides/explore.md#context-menu)
instead of your own code.

Pass the renderer, or the graph handle: `ref` in React and Vue, `bind:this` in
Svelte and the component from `viewChild(GraphComponent)` in Angular. `SlimGraph`
has no export.

<a href="/storybook/?path=/story/tour-pdf--download-as-pdf" target="_self">Try the PDF download</a>.

Without `pages`, the file has one page of the size of the drawing. One CSS pixel is 0.75 points.
`scope`, `padding`, `backgroundColor`, `scale`, `layers` and the limits work as in
the [SVG export](svg-export.md). With `scale: 'fit'`, the file is the same at every zoom of
the live view. On a dark page, pass a `backgroundColor` that
fits the label color. `title` is the name that PDF viewers show.

## Print on several pages

Pass `pages` to get paper sizes that a printer takes. A large graph continues on
the next page:

```ts
import {
  exportGraphPdf,
  type GraphPdfSource
} from '@graphspotlight/renderer/pdf'

export async function printablePdfs(graph: GraphPdfSource) {
  const options = {
    scope: 'graph',
    scale: 1,
    backgroundColor: 'white'
  } as const
  return {
    // As many A4 pages as the graph needs, to glue together.
    poster: await exportGraphPdf(graph, {
      ...options,
      pages: { format: 'a4' }
    }),
    // The whole graph on one page.
    sheet: await exportGraphPdf(graph, {
      ...options,
      pages: { format: 'a4', maxPages: 1 }
    })
  }
}
```

| `pages`       | Meaning                                                                          | Default |
| ------------- | -------------------------------------------------------------------------------- | ------- |
| `format`      | `a3`, `a4`, `a5`, `letter`, `legal`, `tabloid`, or `{ width, height }` in points | `a4`    |
| `orientation` | `portrait`, `landscape` or `auto`, which takes the one with fewer pages          | `auto`  |
| `margin`      | Empty border of every page in points                                             | 28      |
| `overlap`     | What two neighbors both show, in points, so that you can glue them together      | 14      |
| `maxPages`    | Makes the drawing smaller until so many pages are enough. It never gets larger   | none    |
| `marks`       | Prints the place of the page into the border: B2 is the second column and row    | on      |

Pages follow each other row by row. `columns` and `rows` in the result say how many there are.
More than 100 pages are an error. A larger `scale` moves the nodes further apart,
and names and lines keep their size. The drawing itself stays within
`maxDimension`, 4,096 CSS pixels per side unless you raise it. Print with 100 % size, not
"fit to page", so that the pages match.

## Fonts

Without font files, Western European text uses Helvetica, Times or Courier,
whichever is closest to your font. Every PDF viewer has them. Each line keeps the
width that it has on screen. Other letters, such as Polish ł or Czech č, need a
font file.

To use your own font, or to write other scripts, pass the files:

```ts
import {
  exportGraphPdf,
  type GraphPdfSource
} from '@graphspotlight/renderer/pdf'

export async function brandedPdf(graph: GraphPdfSource) {
  const load = async (url: string) => (await fetch(url)).arrayBuffer()
  return exportGraphPdf(graph, {
    scope: 'graph',
    scale: 'fit',
    fonts: [
      { data: await load('/fonts/Inter-Medium.ttf'), family: 'Inter' },
      { data: await load('/fonts/NotoSansJP-Regular.ttf') }
    ]
  })
}
```

- TTF, OTF and WOFF files work. WOFF2 and variable OTF files do not. A variable
  TTF file is used in its default weight.
- Text uses the first font that has all its characters. A font with the font
  family of the text comes first.
- Only the glyphs in use are part of the PDF. Check that the license of the font
  allows embedding.

## Text that no font can write

Such a line becomes a picture of what the browser shows, with 384 pixels per inch
and hidden text on top, so people can still search and copy it. This happens when

- no font has all characters, such as Japanese, Greek or Polish names without a font
  file, or emoji
- the script joins or reorders its letters, such as Arabic, Hebrew, Hindi or Thai

`textPictures` in the result lists these lines with the reason and the missing
characters. Pass `textFallback: 'error'` to reject the export instead. The error
names the characters that need a font.

## What else becomes a picture

Images stay images. [Custom Canvas visuals](custom-canvas-visuals.md) without an
`svg` hook become pictures too. Pass `unsupportedVisuals: 'omit'` or `'error'` to
change that. HTML layers are left out and listed in `omittedLayerIds`.

## Limits

- A graph with 1,500 nodes and 5,000 edges took under a second to export in our
  test and about three seconds to open. Many text pictures make it slower and the
  file larger, so pass a font for large graphs in other scripts.
- Outlined labels are drawn twice. Firefox finds and copies them twice.
- The file is not tagged for screen readers and is not PDF/A. Without font files,
  it relies on the fonts of the viewer, which some print shops refuse.
- A name on the border between two pages is cut there. The overlap repeats only a
  narrow strip. Pages without any part of the graph are still in the file.
- To cut a graph at a place that you choose and refer to the other sheet, see
  [printing on two sheets](../guides/two-sheet-print.md). To make files on a
  server, see [export from Node.js](../guides/headless-export.md).
