---
'@graphspotlight/interactions': patch
'@graphspotlight/react': patch
'@graphspotlight/vue': patch
'@graphspotlight/svelte': patch
'@graphspotlight/angular': patch
---

The first drag with a finger selects a region, also when the app turned on
`regionSelection` just before. The code for it loaded only when the pointer
first reached the graph, so that drag was lost.
