---
'@graphspotlight/engine': minor
'@graphspotlight/react': minor
'@graphspotlight/vue': minor
'@graphspotlight/svelte': minor
'@graphspotlight/angular': minor
---

New `overview` option: a graph with more than 200 nodes opens as closed groups that
people can open, instead of a picture of every node. `overview` groups linked nodes,
and `overview={{ groupBy }}` says by what to group. The largest groups have a color
each, and new nodes join the group of their neighbors. It applies when the graph
arranges itself and has no groups or positions. Without the option, every node is
drawn, however large the graph is. With an engine, use the option of the same name or
`engine.setOverview()`.
