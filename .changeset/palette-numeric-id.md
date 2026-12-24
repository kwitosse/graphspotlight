---
'@graphspotlight/editing': patch
---

A node added from the palette keeps a numeric id from `createNode` when it is
free. Before, the graph and `onAdd` received it as text.
