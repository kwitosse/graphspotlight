---
'@graphspotlight/core': minor
'@graphspotlight/engine': minor
'@graphspotlight/react': minor
'@graphspotlight/vue': minor
'@graphspotlight/svelte': minor
'@graphspotlight/angular': minor
---

`connectSharedValues` returns a graph with a node for each value that several nodes share, such as an address or a phone number. `mergeNeighbors` goes the other way and puts nodes of one kind into the data of their neighbors. Your own graph stays as it is.

`viewProjection={bridgeHiddenNodes()}` connects visible nodes that are linked through hidden ones, without lists of IDs. The lists of `viewProjection` are now optional, `Graph` accepts it in all frameworks, and paths can go through undirected edges, which used to be an error.
