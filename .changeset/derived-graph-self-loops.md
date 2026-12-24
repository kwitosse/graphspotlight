---
'@graphspotlight/engine': patch
---

`createCollapsedGraph` and `createClusteredGraph` now keep the self-loops of
nodes outside every group. Before, these edges disappeared from the result.
