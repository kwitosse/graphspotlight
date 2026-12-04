---
'@graphspotlight/engine': minor
'@graphspotlight/renderer': minor
---

Calculate a camera target with `engine.getFitViewport()`. Mounted Canvas
measures against pan constraints and solves narrow zoom intervals for affine
native scene bounds. The same engine's viewport animation adopts the fitted
zoom range. Use `useTargetZoomLimits: true` to adopt the range of a copied
target. Ordinary camera animations keep the existing zoom limits.
