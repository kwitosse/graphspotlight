---
'@graphspotlight/core': patch
---

Single changes and `getNeighbors()` take less time, about a third to a half less for most of them. Removing an edge from a node with very many edges no longer searches all of them.
