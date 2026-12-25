---
'@graphspotlight/engine': patch
'@graphspotlight/renderer': patch
---

Fitting with `extent: 'rendered'` leaves room for loops, which are edges from a node
to itself. Before, the loop of the topmost node was cut off.
