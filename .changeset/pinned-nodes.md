---
'@graphspotlight/engine': minor
'@graphspotlight/renderer': minor
'@graphspotlight/layouts': minor
'@graphspotlight/interactions': minor
'@graphspotlight/react': minor
'@graphspotlight/vue': minor
'@graphspotlight/svelte': minor
'@graphspotlight/angular': minor
---

Pin nodes so that they keep their place in every layout, simulation and data update.
Use `pinnedNodeIds` and `pinOnDrag` in all four frameworks, or `pinNodes` and
`unpinNodes` on the engine. The theme field `pin` changes the marker or turns it off,
saved views keep the pins, and custom layouts can read `context.fixedNodes`.
