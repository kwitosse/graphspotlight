---
'@graphspotlight/angular': patch
'@graphspotlight/engine': patch
---

Closing a graph in Vue no longer throws an error while a field of the path finder has the focus or while the button that moves nodes is active. Own components as nodes no longer throw when the app removes a node in the moment its size changes. In Angular, `nodeDragEnd` now also arrives when the graph closes during a drag.
