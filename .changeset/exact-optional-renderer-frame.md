---
'@graphspotlight/renderer': patch
---

Allow `CanvasGraphRenderer` and custom renderers to satisfy `GraphRenderer` with
TypeScript's `exactOptionalPropertyTypes` enabled when their `frame` getter can
return `undefined`. Renderers can omit `frame` or expose it as `undefined` when
no frame capability is available.
