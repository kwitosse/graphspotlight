---
'@graphspotlight/core': patch
'@graphspotlight/engine': patch
'@graphspotlight/editing': patch
---

Fix four faults found with long random test sequences. `setTheme` now restyles
nodes and edges that were already drawn, also when the color scheme stays the
same. A filter that throws no longer makes the next animation frame throw; the
last frame stays until `refreshView()` succeeds. Undo, redo and rollback restore
an ID that changed between a number and the same text. `addNode`, `addEdge` and
`applyBatch` refuse a label that is not a string, attributes that are not an
object and a `directed` that is not a boolean, as `loadGraph` already did.
