---
'@graphspotlight/renderer': minor
'@graphspotlight/renderer-webgl': minor
'@graphspotlight/engine': minor
'@graphspotlight/editing': minor
'@graphspotlight/layer-minimap': minor
---

Draw nodes as `ellipse`, `pill`, `triangle`, `pentagon`, `hexagon` or `octagon`,
on Canvas, WebGL, in SVG exports and in the minimap. Edges end on the outline,
and pointer input follows it. Polygons stretch when a node has its own size.

Custom drawing code can use `nodeBodyExtent`, `nodeBodyBoundary`,
`paintedNodeShape` and `NODE_SHAPE_OUTLINES`.
