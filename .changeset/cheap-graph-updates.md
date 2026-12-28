---
'@graphspotlight/core': patch
'@graphspotlight/engine': patch
'@graphspotlight/interactions': patch
'@graphspotlight/renderer': patch
'@graphspotlight/react': patch
'@graphspotlight/vue': patch
'@graphspotlight/svelte': patch
'@graphspotlight/angular': patch
---

Change a few items of a large graph through the `graph` prop at almost the cost of a change in the engine. With `graphUpdatePolicy="preserve"` and 5,000 nodes, one changed node took 54 ms of script time and now takes 8. Pass the `data` of unchanged items as the same object, because a new object counts as a change.
