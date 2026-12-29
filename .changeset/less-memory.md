---
'@graphspotlight/core': patch
'@graphspotlight/engine': patch
'@graphspotlight/renderer': patch
'@graphspotlight/renderer-webgl': patch
---

Use about half the memory for large graphs on Canvas. The shapes, arrows and
rectangles of edges are now numbers instead of objects, and the graph keeps one list
of its nodes and edges instead of two. WebGL gives back buffer space that it does not
need. The data that apps read stays the same.
