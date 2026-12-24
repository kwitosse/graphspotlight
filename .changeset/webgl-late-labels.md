---
'@graphspotlight/renderer-webgl': patch
---

With `labels: { mode: 'placement' }`, the WebGL renderer now adds labels that a
slow first frame left out, like the Canvas renderer. Before, they stayed missing
until the graph changed. `getLabelPlacements()` also reports WebGL frames now
instead of returning `null`.
