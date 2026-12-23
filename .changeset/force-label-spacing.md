---
'@graphspotlight/layouts': minor
'@graphspotlight/layout-webgl': minor
---

`createForceLayout({ spacing: 'labels' })` keeps the nodes of a small graph far
enough apart to read their labels. The Web Worker, live simulation and WebGL
force layouts accept the same option. Existing layouts do not change: the
default stays `'compact'`, and distances you set yourself win.
