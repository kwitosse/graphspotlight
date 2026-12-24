---
'@graphspotlight/core': patch
---

Adding an edge without an ID after reloading a saved graph no longer fails with
`GENERATED_EDGE_ID_COLLISION`. New generated edge IDs continue after the
highest generated ID already in the graph.
