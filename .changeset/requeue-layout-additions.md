---
'@graphspotlight/engine': patch
---

`createLayoutUpdateController` in an automatic mode now places a new node even
when another node is removed, an edge is added or an attribute changes right
after it was added. Before, the node stayed without a position. It also places
nodes that arrive in the same batch as a removal.
