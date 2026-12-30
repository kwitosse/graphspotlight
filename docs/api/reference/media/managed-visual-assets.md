---
title: Images and Icons on Graph Nodes
description: Load images and icons for graph nodes with shared caching, cancellation and support for image export.
---

# Images and icons on nodes

Load images and icons on nodes with shared caching, cancellation and export
support. Use it for image nodes and reusable Canvas visuals.

[Try the router and switch SVG example](../guides/network-topology.md): two local SVG files, five image nodes, automatic loading and PNG export.

For a plain icon, image or badge on a node, use the
[node styles](../guides/styling.md#add-icons-images-and-badges). The renderer
then loads the images itself. To share loaded images between several graphs, give
each renderer the same cache: `new CanvasGraphRenderer({ images: cache })`.
Dispose the cache yourself when the last graph is gone.

Use `createCanvasImageCache` for image nodes with shared loading, explicit
ownership, cancellation and export readiness. The cache is independent of the
engine and framework. The [node shapes example](/vanilla/node-shapes/) includes
Load image, Cancel image and Retry image controls alongside reusable vector
icons, a ring and a badged metric visual.

```ts
import {
  createCanvasImageCache,
  createCanvasImageVisual
} from '@graphspotlight/renderer'

const cache = createCanvasImageCache({
  maxEntries: 32,
  maxImagePixels: 4_000_000,
  maxTotalPixels: 8_000_000
})
const asset = cache.acquire('/images/service.png')
const visual = createCanvasImageVisual(asset, {
  width: 40,
  height: 40,
  fit: 'cover'
})
// The node must be at least as large as the image, or drawing it fails.
engine.setStyleRules({
  nodes: [
    {
      id: 'image-size',
      appearance: (node) => ({
        node: node.id === 'service' ? { shape: 'square', radius: 20 } : {}
      })
    }
  ]
})
const stop = asset.subscribe(() => renderer.invalidateVisuals())
renderer.setVisuals({ node: (node) => (node.id === 'service' ? visual : null) })

// When this consumer no longer needs the image:
stop()
asset.dispose()
// When the owning application/component is removed:
cache.dispose()
```

Images, icons, badges and meters retain the existing bounded node-visual
contract; they do not expand layout measurements or change edge attachments.
Their coordinates are world-local, and they use the same clipping, zoom and
picking as other [custom Canvas visuals](custom-canvas-visuals.md).

## Reuse static SVG icons

For many Canvas nodes that share the same static SVGs, enable bitmap decoding
on the managed cache and reuse one image visual per icon.

```ts
const cache = createCanvasImageCache({ rasterize: true, maxEntries: 32 })
const asset = cache.acquire('/icons/service.svg')
const service = createCanvasImageVisual(asset, { width: 32, height: 32 })
const stop = asset.subscribe(() => renderer.invalidateVisuals())
renderer.setVisuals({ node: () => service })

function dispose() {
  stop()
  asset.dispose()
  cache.dispose()
}
```

The default loader creates one bitmap per shared URL at the asset's intrinsic
pixel dimensions. Give SVG icons explicit dimensions that cover their largest
expected on-screen size in device pixels. Rasterized images use a single frame,
and some antialiasing can change when the Canvas scales them. For animated images
or vector detail at arbitrary zoom, use the default cache configuration.

The option uses the same anonymous CORS check and retained-pixel budgets as
other managed images. If conversion is unavailable or rejected, the verified
native image remains usable. The cache closes owned bitmaps on eviction and
disposal. Custom loaders continue to control their own image source.

## Resource ownership

Exact trimmed URL strings are cache keys. Two consumers acquiring the same URL
share a load and decoded source. Each handle independently subscribes, cancels
and disposes; releasing one leaves the other usable. Releasing the last pending
consumer aborts and removes that entry. A loader completing after cancellation
has its result disposed and cannot resurrect the entry.

`asset.getState()` exposes immutable loading/ready/error/cancelled/disposed
states. Only ready states contain a drawing source and dimensions. `retry()`
restarts a failed shared entry; concurrent retries coalesce. Terminal handles
cannot retry or subscribe again. Cache disposal is terminal, releases all owned
sources and listener references, and leaves existing handles in disposed state.
Call it before destroying the renderer, after unsubscribing invalidation hooks.
The default loader releases ready HTML image ownership by dropping library
references, without mutating the ready element's src. Abort/error paths still
clear src; custom loaders' explicit disposal hooks still run. A saved ready
state.source held by application code is an additional application-owned image
reference. Browser decoder caches may outlive the library's references; zero
cache counters do not guarantee synchronous native/decoded-memory release.
Release consumers when nodes disappear or application ownership ends; the cache
does not infer data ownership from engine visibility or LOD.

Entry count is bounded. Per-image and total retained-pixel limits reject oversized
resources; idle entries are evicted in least-recently-used order to make room.
Pinned resources are never silently evicted. If every candidate remains owned,
entry acquisition throws or the new load enters an explicit budget error.
These limits describe retained decoded pixels, not network bytes or a strict
memory sandbox: a browser decoder can allocate before dimensions are checked.
Application-provided loaders must honor the abort signal and release resources
through their returned `dispose` callback. Observer/cleanup exceptions are isolated;
`onObserverError` can report them without interrupting the other consumers.

## CORS and export

The default browser loader sets `crossOrigin = 'anonymous'` before `src` and
verifies origin-clean drawing with a one-pixel Canvas probe. A failed CORS request,
decode or export-readiness probe becomes an error. Use application-approved image
URLs and configure the image server's allow-origin response for cross-origin sources.

With `withoutCors: true` the cache loads such an image again without CORS. Its ready
state then has `exportReady: false`. The `image` of a node style shows it on the page
and leaves it out of exports. The image visual, avatars and your own drawings keep
their fallback, because one such image would block every export. A renderer without
its own `images` takes the same setting as `imagesWithoutCors`.

A custom `load(url, signal)` may supply another `CanvasImageSource`, but must
return positive integer dimensions, `exportReady: true` and optional resource
cleanup. Only a cache with `withoutCors` accepts `exportReady: false`. The flag is a trusted-loader attestation; unapproved sources are rejected
and disposed. It does not make arbitrary application-owned `drawImage` calls safe.

The image visual paints a deterministic gray icon while loading and a red icon
on errors/cancellation/disposal. Ready origin-clean images replace it and use
contain or cover fitting. Bitmap exports include exactly the ready image or the
current fallback. Exporting a fallback is not evidence that image loading
succeeded: inspect the asset status when your application requires all images.

### Transparent image nodes

The image preset fills its rectangle with `#e2e8f0` by default. Pass
`background: 'transparent'` to preserve transparent pixels and empty space
around a contained image. The node's outline and the loading/error icon
still follow their usual styles. SVG and bitmap exports can also set their
own `backgroundColor: 'transparent'` to leave the graph background clear.

On an explicitly measured node, the built-in body still shows underneath the
image by default. Return `{ ...visual, measuredBody: 'replace' }` from the
renderer resolver to show just the image visual and keep the measured geometry.
This also opts into [custom point picking](custom-canvas-visuals.md).

### Vector symbols in SVG exports

Supply `svgPrimitives` when you have an app-authored vector representation
of the image. Coordinates are centered on the node and use the final
world size of the visual. Include any contain or cover positioning in these
coordinates. For example, this adds a circle companion to a 32 × 32 icon.

```ts
const visual = createCanvasImageVisual(asset, {
  width: 32,
  height: 32,
  background: 'transparent',
  svgPrimitives: [{ type: 'circle', cx: 0, cy: 0, r: 8, fill: '#0f766e' }]
})
```

SVG uses the supplied primitives even while the bitmap is loading. Canvas
and bitmap export continue to use the managed image and its usual fallback.
The SVG writer accepts bounded declarative shapes and text with plain paints.
Raw SVG markup, embedded images, external resources and CSS references are
outside this option. Keep the companion in sync with the artwork yourself.
The preset snapshots the allowed fields at creation, including Vue reactive
and readonly options. The background, composited artwork and outline each
receive the node opacity, matching the separate Canvas paint operations.
Without a companion, `unsupportedVisuals: 'raster'` exports the Canvas visual
as a PNG. The `omit` and `error` policies continue to apply to that case.

## Reusable presets

- `createCanvasRingVisual({ radius, innerRadius })` paints an annulus with a
  matching empty hit region, inheriting resolved fill/stroke.
- `createCanvasIconVisual({ size, icon })` offers deterministic server, document
  and image vector icons without network or font dependencies.
- `createCanvasMeterVisual({ width, height, value, min, max })` paints a bounded
  metric bar. Finite values are clamped; invalid values/ranges fail explicitly.
- `withCanvasNodeBadge(base, { x, y, radius, text })` adds a badge and unions its
  bounds/hit region with the base. The union must still fit the node envelope.

Presets use the existing LOD fallback policy. Resource-owning subscriptions remain
application-owned; the presets never secretly install engine listeners.
[Measured HTML nodes](measured-html-nodes.md) provide expanded rectangle bodies
and the thin React card binding. Arbitrary custom outer attachment geometry
remains separate work.
