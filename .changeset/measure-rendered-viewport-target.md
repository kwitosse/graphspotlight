---
'@graphspotlight/engine': minor
'@graphspotlight/renderer': minor
---

Calculate a camera target with `engine.getFitViewport()`. Mounted Canvas
remeasures the scene at candidate zooms, and callers can apply the resulting
target directly or pass it to the existing viewport animation.
