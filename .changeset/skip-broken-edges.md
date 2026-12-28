---
'@graphspotlight/core': minor
'@graphspotlight/engine': patch
'@graphspotlight/react': minor
'@graphspotlight/vue': minor
'@graphspotlight/svelte': minor
'@graphspotlight/angular': minor
---

Draw the rest of a graph when an edge is broken. With `invalidEdges: 'skip'`, the
components leave out edges to missing nodes and with repeated ids, and
`onEdgesSkipped` lists them with id, source and target. Without a framework, call
`skipInvalidEdges(graph)`. The default is still an error.
