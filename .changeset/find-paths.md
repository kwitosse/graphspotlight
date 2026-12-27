---
'@graphspotlight/analytics': minor
---

Find paths whose edges fit together. `findPaths` takes a condition for each edge and
the one before it, such as payments in time order with a similar amount. The result
names the exact edges, also between parallel ones. The same node as start and end
finds round trips. `maxSteps`, `maxPaths` and `maxEdgeVisits` limit the search.
