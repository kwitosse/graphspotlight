---
'@graphspotlight/engine': patch
---

Fitting the camera after a layout with `extent: 'rendered'` now includes edges
that the layout leads around the outer nodes. They could be cut off before.
