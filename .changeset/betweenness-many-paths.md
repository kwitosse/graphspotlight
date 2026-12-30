---
'@graphspotlight/analytics': patch
---

`estimateBetweenness` and `estimateEdgeBetweenness` no longer return `NaN` when there are more shortest paths between two nodes than a number can hold.
