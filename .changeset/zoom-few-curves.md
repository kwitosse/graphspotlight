---
'@graphspotlight/renderer-webgl': patch
---

Zooming a large WebGL graph with a few loops or parallel edges writes only those
edges again, not all of them. With 100,000 nodes and 200,000 edges, a frame
needs about a third of the script time.
