---
'@graphspotlight/spatial': patch
---

`SpatialGraphView` applies a changed `theme`, `label`, `nodeRadius`,
`nodeColor` and `wheel` prop. Before, it kept the values from the first render,
so a switch to dark mode did not reach the 3D view.
