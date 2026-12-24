---
'@graphspotlight/react': patch
---

A slow `layout`, for example one in a Web Worker, no longer ends with a "Layout
run was superseded" error when a person drags a node or the app starts its own
layout meanwhile. When HTML cards are measured or data changes while it runs,
it starts again instead of leaving the nodes on top of each other.
