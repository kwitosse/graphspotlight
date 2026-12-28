---
'@graphspotlight/layouts': minor
'@graphspotlight/engine': minor
'@graphspotlight/analytics': minor
'@graphspotlight/renderer': patch
---

Large graphs stop the page for a much shorter time. The hierarchical layout
works in short slices when the engine runs it, and `layout.runInSlices()` does so
for your own calls. Your own layouts can offer `runInSlices`, too.
`createOverviewGroupsInSlices` finds the groups of a large graph without stopping
the page. Opening, closing and moving groups reads only what has changed. A graph
that is hidden until its layout is ready is no longer drawn in the meantime. The
warnings about colors that cannot be drawn and about themes given by name now
appear a moment later, because their texts load on demand.
