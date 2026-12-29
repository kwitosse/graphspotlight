---
'@graphspotlight/engine': patch
'@graphspotlight/layer-minimap': patch
---

Opening a group in a very large graph stops the page for a shorter time. Groups
that stay closed are no longer read again, the layout starts after the page could
react, and the camera and the new places are worked out one after the other. The
minimap draws a new graph with more than 2,000 nodes and edges one frame later.
