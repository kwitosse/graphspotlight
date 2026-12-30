---
'@graphspotlight/interactions': patch
'@graphspotlight/engine': patch
'@graphspotlight/renderer': patch
---

A node no longer stays highlighted when the pointer jumps from it straight onto a panel inside the graph, such as the details, the minimap or your own `GraphPanel`. Cards and tooltips of a node still keep its hover.
