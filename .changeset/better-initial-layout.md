---
'@graphspotlight/layouts': minor
'@graphspotlight/engine': minor
'@graphspotlight/react': minor
'@graphspotlight/vue': minor
'@graphspotlight/svelte': minor
'@graphspotlight/angular': minor
---

Graphs without positions get a clearer first layout with fewer folds and
crossings. It places nodes by their distance in the graph before it applies
forces, reserves the size of cards and other sized nodes, and no longer blocks
the page while it arranges a large graph. The layout is also available as
`createInitialLayout()`. Automatically arranged graphs look different than
before. Saved positions and explicit layouts do not change.
