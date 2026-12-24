---
'@graphspotlight/vue': patch
---

In Vue, `selection`, `highlight` and `viewport` now follow a reactive object
that you change in place, for example `selection.selectedNodeIds.push(id)`.
Before, only a new object had an effect.
