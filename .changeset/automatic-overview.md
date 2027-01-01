---
'@graphspotlight/engine': minor
'@graphspotlight/react': minor
'@graphspotlight/vue': minor
'@graphspotlight/svelte': minor
'@graphspotlight/angular': minor
---

A graph with more than 2,000 nodes now opens as an overview of closed groups that
people can open, instead of a picture of every node. This applies when the graph
arranges itself and has no groups, positions or pinned nodes. The largest groups
have a color each. New nodes join the group of their neighbors. `overview={false}`
always draws every node, `overview` makes groups from 200 nodes on, and
`overview={{ groupBy }}` says by what to group. With an engine, use the option of
the same name or `engine.setOverview()`.
