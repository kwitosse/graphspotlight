---
'@graphspotlight/react': patch
---

Applying a `viewport` that was stored before the graph changed its size, for
example `setViewport((now) => ({ ...now, zoom: 2 }))` after a window resize, no
longer draws the graph at the old size.
