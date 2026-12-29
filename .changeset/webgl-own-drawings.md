---
'@graphspotlight/renderer-webgl': minor
'@graphspotlight/renderer': minor
---

`WebGLGraphRenderer` takes `visuals` and draws your own node shapes on the GPU. Give a
visual a `pictureKey`, and nodes with the same key and style share one picture. Dashed
edges stay on the GPU too. Until now, one dashed edge moved the whole frame to Canvas.

`createCanvasEdgePatternVisual` is new. It repeats a small drawing along an edge, such as
beads or chevrons, and looks the same with WebGL, Canvas and in exported PNG images.
