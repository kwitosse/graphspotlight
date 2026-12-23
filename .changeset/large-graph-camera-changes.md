---
'@graphspotlight/renderer': minor
'@graphspotlight/renderer-webgl': minor
'@graphspotlight/core': patch
---

Pan and zoom large graphs with less work per frame. `CanvasGraphRenderer` moves
the edges it already resolved with the camera once a graph has 1,000 edges, and
the WebGL renderer keeps its uploaded buffers while zooming.
`WebGLFrameReport.reusedBuffers` is therefore also true for a zoom, and
`edgeVertices` counts six vertices per edge instance. Measured labels are kept
between frames for up to 16,384 text entries instead of 2,048. Loading a graph
validates attributes and merges styles with fewer temporary objects.
