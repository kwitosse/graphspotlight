---
'@graphspotlight/core': patch
'@graphspotlight/engine': patch
'@graphspotlight/layouts': patch
'@graphspotlight/react': patch
---

Preserve explicit edge identity when reloading a saved graph during camera
motion or a React preserve-mode update. Keep ResizeObserver callbacks scoped to
their mount and retire custom Worker setup that is cancelled or superseded.
