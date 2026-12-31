---
title: Network Topology Diagram With SVG Icons
description: Draw routers, switches and servers as graph nodes from your own SVG files instead of plain shapes.
---

# Network topology with SVG nodes

Draw graph nodes as images from your own SVG files. Use this when a node needs
a device or product icon instead of a plain shape.

[Open the live router and switch example](/vanilla/network-topology/).
Two routers and three switches load immediately from two local SVG files.
Select or drag a device, pan and zoom, fit the network, or export a PNG.
The device buttons also let you select nodes using the keyboard.

## Render actual SVG files

The example uses `createCanvasImageCache` and `createCanvasImageVisual` from
`@graphspotlight/renderer`. SVGs are decoded as images and drawn onto the graph Canvas.
All switch nodes share one loaded asset; routers share the other.

```ts
import {
  createCanvasImageCache,
  createCanvasImageVisual
} from '@graphspotlight/renderer'

const cache = createCanvasImageCache({ maxEntries: 2 })
const asset = cache.acquire(
  new URL('./icons/router.svg', document.baseURI).href
)
const routerVisual = createCanvasImageVisual(asset, {
  width: 60,
  height: 60,
  fit: 'contain',
  background: '#f8fafc'
})
// The nodes must be at least as large as the image, or drawing it fails.
engine.setTheme({ node: { shape: 'square', radius: 36 } })
renderer.setVisuals({ node: () => routerVisual })
const unsubscribe = asset.subscribe(() => renderer.invalidateVisuals())
```

Subscribe to asset changes so the graph redraws when loading completes. On
teardown, unsubscribe, destroy the engine and dispose the cache. Keep the visual
inside the node's measured envelope. The example enables PNG export only after
both assets report `ready`, so loading placeholders are not mistaken for icons.

See [managed visual assets](../concepts/managed-visual-assets.md) for loading,
fallbacks, CORS and ownership details. The same visual API accepts PNG files.

## Source and icon credits

[Read the example source](../../source/examples/vanilla/network-topology/src/main.ts.html).
The repository folder `examples/vanilla/network-topology/` includes HTML, styles
and the two SVG files; run `pnpm examples:build:network-topology` after `pnpm build`.

The [router](https://pictogrammers.com/library/mdi/icon/router/) and
[switch](https://pictogrammers.com/library/mdi/icon/switch/) icons come from
Material Design Icons by Pictogrammers under Apache 2.0. We added explicit
dimensions and blue/teal fills. [Attribution](/vanilla/network-topology/icons/NOTICE.txt)
and the [license](/vanilla/network-topology/icons/LICENSE.txt) ship with the example.
