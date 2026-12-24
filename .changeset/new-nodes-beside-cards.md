---
'@graphspotlight/engine': patch
'@graphspotlight/react': patch
'@graphspotlight/vue': patch
'@graphspotlight/svelte': patch
'@graphspotlight/angular': patch
---

With `graphUpdatePolicy="preserve"`, new nodes no longer cover cards and other
nodes with their own size. `createGraphPositionMemory` places them on the nearest
free spot beside their neighbors. This also holds when thousands of nodes arrive
at one neighbor.
