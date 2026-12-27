---
'@graphspotlight/renderer': minor
'@graphspotlight/renderer-webgl': minor
'@graphspotlight/engine': minor
'@graphspotlight/react': minor
'@graphspotlight/vue': minor
'@graphspotlight/svelte': minor
'@graphspotlight/angular': minor
---

Add the node style `fitLabel`, which makes a node as large as its label needs, with padding, a largest width and several lines. Layouts, edges, clicks and exports use that size, and the text scales with its node. `engine.getNodeSizes()` lists the nodes that have a size of their own.
