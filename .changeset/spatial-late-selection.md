---
'@graphspotlight/spatial': patch
---

`SpatialGraphView` selects the node in `selectedId` once it is part of the
graph. Before, the selection stayed empty when the data arrived after the first
render.
