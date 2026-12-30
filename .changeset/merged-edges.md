---
'@graphspotlight/engine': minor
'@graphspotlight/react': minor
'@graphspotlight/vue': minor
'@graphspotlight/svelte': minor
'@graphspotlight/angular': minor
---

`GraphMergedEdges` draws all edges in one direction between the same two nodes as one line
that gets wider with their number or with an amount of your own, such as a sum. A double
click shows each edge, and `GraphDetails` lists them. Your graph stays as it is: search,
filters, selection and hiding still know each edge. `getMergeMenuItems` adds entries to a
context menu. In Angular, use `graphspotlight-merged-edges`, and without a framework
`attachGraphMergedEdges(engine, options)`.

`getSelectMenuItems` adds entries to a context menu or a toolbar that select everything
with the same value, a node with its neighbors, all nodes or the other ones.

`getDownloadMenuItems` adds entries to a context menu that save the whole graph as PNG or
SVG.
