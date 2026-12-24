---
'@graphspotlight/engine': patch
'@graphspotlight/react': patch
'@graphspotlight/vue': patch
'@graphspotlight/svelte': patch
'@graphspotlight/angular': patch
---

An animated camera move, for example `centerOnNode(id, { durationMs: 300 })`,
now arrives when the styles, the theme or extra labels change at the same time.
Before, making the target node larger in the same click stopped the move without
a message.
