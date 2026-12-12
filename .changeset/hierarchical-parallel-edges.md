---
'@graphspotlight/layouts': patch
---

Hierarchical layout now positions graphs with parallel edges and isolated
nodes. Parallel edges contribute their combined weight to node placement
while keeping their original graph records. Node positions can change in
graphs that contain parallel edges.
