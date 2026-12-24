---
'@graphspotlight/renderer': patch
'@graphspotlight/renderer-webgl': patch
---

The graph no longer disappears while its container changes size. Before, dragging
a window edge, a split pane or an animated sidebar showed an empty graph until
the resizing stopped. This affected the Canvas and the WebGL renderer.
