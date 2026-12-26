---
'@graphspotlight/engine': minor
'@graphspotlight/react': minor
'@graphspotlight/vue': minor
'@graphspotlight/svelte': minor
'@graphspotlight/angular': minor
---

`GraphNeighborhood` shows only what is within a number of steps of a node:
upstream, downstream or both. It hides or fades the rest, moves the camera there
and brings it back at the end. It works together with groups, `GraphFilter`, `GraphLegend`
and the timeline. Angular has `graphspotlight-neighborhood`, and without a framework use
`attachGraphNeighborhood`. Nothing is added to a graph that does not use it.
