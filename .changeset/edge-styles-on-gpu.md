---
'@graphspotlight/renderer-webgl': minor
'@graphspotlight/renderer': patch
---

`WebGLGraphRenderer` draws all ready-made edge styles on the GPU: gradient, flow, comet,
tapered, double, road, rail, chevron, wave, progress and neon. Until now, one such edge
moved the whole frame to Canvas. Styles that move now also move with this renderer.

Tapered and double lines follow a curve more smoothly on Canvas and in exports.
