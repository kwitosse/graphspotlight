---
'@graphspotlight/engine': minor
'@graphspotlight/react': minor
'@graphspotlight/vue': minor
'@graphspotlight/svelte': minor
'@graphspotlight/angular': minor
---

Panels in the same corner stand below each other instead of on top of each other, in
the order in which you write them. The first picture and every fit keep nodes out from
under all panels, not only the minimap. When that would make the graph much smaller,
it stays as it was.

`fitToView()` without options shows whole nodes with their names, like the automatic
layout. Until now, it only looked at the centers of the nodes and cut off those at the
border. Pass options such as `{ padding: 0 }` to keep the old fit.

Lists of changes, notes and answers name both ends of an edge that has a name:
`Orders → Ledger (HTTP)` instead of `HTTP`.

React, Vue, Svelte and Angular export the type `GraphEngine`. In Vue, the slots for own
nodes and edges have types that fit the guide, so `vue-tsc` accepts its examples.
