---
'@graphspotlight/layer-density': patch
---

Disabling the density layer turns the overview off: `getState()`, `cellAt()` and
`onChange` report it. Before, clicks still found the invisible cells.
