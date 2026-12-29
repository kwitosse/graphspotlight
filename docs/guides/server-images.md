---
title: Make Graph Pictures on a Server in Node.js
description: Draw a graph as SVG or PNG in Node.js without a browser, for e-mails, reports, chat messages and pull requests.
---

# Make pictures on a server

Turn graph data into an SVG or PNG file in Node.js. No browser is involved. The
picture comes from the same code that draws the graph on a page.

## SVG

SVG needs no other package:

```sh
npm install @graphspotlight/engine
```

```ts
import { writeFile } from 'node:fs/promises'
import { renderGraphToSvg } from '@graphspotlight/engine/server'

const picture = await renderGraphToSvg({
  graph: {
    nodes: [
      { id: 'web', label: 'Web shop' },
      { id: 'api', label: 'Orders API' },
      { id: 'db', label: 'Database' }
    ],
    edges: [
      { source: 'web', target: 'api' },
      { source: 'api', target: 'db' }
    ]
  },
  theme: { node: { shape: 'rounded-rect', fitLabel: true } },
  trim: true
})

await writeFile('graph.svg', picture.svg)
```

Nodes without a position get one from the automatic layout. Pass `layout` to use
another one, or `layout: null` to keep the positions as they are. The picture is 800
by 600 pixels. `width` and `height` change that, and `trim: true` cuts it to the size
of the graph.

`theme`, `styleRules`, `groups`, `collapsedGroupIds`, `labels` and `visuals` work as
in the browser. `layers` gets the engine and returns the layers to draw:

```ts
import { createOutlineLayer } from '@graphspotlight/engine'
import { renderGraphToSvg } from '@graphspotlight/engine/server'

const marked = await renderGraphToSvg({
  graph,
  layers: () => [
    createOutlineLayer({
      outlines: [{ id: 'risk', nodeIds: ['db'], label: 'No backup' }]
    })
  ]
})
```

## PNG

PNG, JPEG and WebP need a program that paints pixels. Install
[`@napi-rs/canvas`](https://www.npmjs.com/package/@napi-rs/canvas) and pass it on. It
comes ready built for Linux, macOS and Windows and takes about 35 MB, much less than
a browser.

```sh
npm install @napi-rs/canvas
```

```ts
import { readFile, writeFile } from 'node:fs/promises'
import * as canvas from '@napi-rs/canvas'
import { renderGraphToImage } from '@graphspotlight/engine/server'

const image = await renderGraphToImage({
  graph,
  canvas,
  fonts: [{ data: await readFile('fonts/Inter-Regular.ttf') }],
  trim: true
})

await writeFile('graph.png', image.data)
```

The picture has two pixels for each CSS pixel, so it is sharp on every screen.
`pixelRatio` changes that. `type: 'image/jpeg'` or `'image/webp'` selects another
format.

If your build tool bundles the server code, leave `@napi-rs/canvas` out of the
bundle. It contains a compiled file for each system.

## Fonts

Servers often have no fonts, or others than your computer. Pass the font files that
the picture should use, as TTF, OTF or WOFF. WOFF2 does not work. The first font
becomes the font of all labels, unless the theme names one. Pass one file for each
weight you use.

- **PNG:** the text is painted with your font. Without `fonts`, a font of the machine
  is used. If there is none, you get an error instead of a picture without text.
- **SVG:** the file gives the width of the text, so that nodes and lines leave the
  right room. The font itself is not part of the SVG. Whoever opens the file needs it
  too, otherwise another font appears. `picture.fontFamilies` lists the names.

Without `fonts`, SVG uses built-in widths that fit Arial and Helvetica. If you know
the widths from somewhere else, pass `measureText`:

```ts
import { renderGraphToSvg } from '@graphspotlight/engine/server'

const measured = await renderGraphToSvg({
  graph,
  measureText: (text, { fontSize }) => text.length * fontSize * 0.6
})
```

Widths from a font file leave out kerning, the small shifts between two letters. Text
is therefore mostly up to 3 % narrower than its room, never cut off.

## Images inside nodes

Icons always work. For images, pass `canvas`, also for SVG. Only `data:` URLs load by
themselves. For all others, you decide what your server may load:

```ts
import { readFile } from 'node:fs/promises'
import * as canvas from '@napi-rs/canvas'
import { renderGraphToImage } from '@graphspotlight/engine/server'

const logos = new Set(['postgres.png', 'redis.png'])

const withLogos = await renderGraphToImage({
  graph,
  canvas,
  loadImage: async (url) => {
    if (!logos.has(url)) throw new Error('Unknown image')
    return readFile(`logos/${url}`)
  }
})
```

If graph data comes from other people, never fetch every URL in it. Such a request
runs inside your network and can reach services that are closed to the outside.

PNG, JPEG, WebP, GIF, AVIF, BMP and SVG work. A small file can unpack to gigabytes, so
the size is read first: an image with more than 16 million pixels, or all images of a
picture with more than 64 million, are left out and listed in `missingImages`.

## What the picture cannot show

The result says what is missing, so check it before you send the picture:

| Field               | Meaning                                                                                                              |
| ------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `omittedLayerIds`   | Layers made of HTML, such as cards with React components. They need a browser.                                       |
| `omittedVisuals`    | SVG only: own drawings without an SVG version. With `canvas` and `unsupportedVisuals: 'raster'`, they become images. |
| `missingImages`     | Images that did not load                                                                                             |
| `missingCharacters` | Characters that none of your `fonts` has                                                                             |

For HTML cards and PDF files, use the
[export with Chromium](headless-export.md) or the [PDF export](../concepts/pdf-export.md)
in the browser.

## Send it by e-mail

Use PNG. Many mail programs do not show SVG. Attach the picture and refer to it in the
HTML, then nothing has to load from the internet. With Nodemailer:

```js
await mailer.sendMail({
  to: 'team@example.com',
  subject: 'Failed jobs',
  html: `<img src="cid:graph" width="${image.displayWidth}" alt="Load payments failed">`,
  attachments: [
    {
      filename: 'graph.png',
      content: Buffer.from(image.data),
      cid: 'graph'
    }
  ]
})
```

Describe the picture in `alt`. Many people see that text first, because their mail
program hides images.

The [example](https://github.com/kwitosse/graphspotlight/tree/main/examples/server)
draws a graph of failed jobs and writes such an e-mail as a file that you can open.

## Answer a request

```ts
import * as canvas from '@napi-rs/canvas'
import { renderGraphToImage } from '@graphspotlight/engine/server'

export async function GET(request: Request) {
  const image = await renderGraphToImage({
    graph,
    canvas,
    signal: request.signal
  })
  return new Response(new Uint8Array(image.data), {
    headers: { 'content-type': image.type }
  })
}
```

This also gives you a picture for a pull request comment or a chat message. Both show
pictures from an address, so put the URL of the route or of a saved file into the
Markdown: `![Services that this change touches](https://…/graph.png)`.

## Speed and large graphs

A picture takes computing time, and a Node.js process makes one picture after the
other. A small graph is ready in well under a second, 1,000 nodes took about one to
one and a half seconds in our test on a cloud computer. If many people ask at the same
time, keep finished pictures or use a [worker thread](https://nodejs.org/api/worker_threads.html).
`signal` stops the work, for example after a time limit. It is checked between two
steps, not inside one.
