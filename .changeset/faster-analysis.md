---
'@graphspotlight/analytics': patch
---

Several questions about the same snapshot now read its topology once. With
100,000 nodes, a repeated shortest path takes under 1 ms instead of 90 ms when
the nodes are close, and PageRank takes 290 ms instead of 730 ms. The results
are the same as before.
