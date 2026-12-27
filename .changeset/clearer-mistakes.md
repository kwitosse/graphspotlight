---
'@graphspotlight/core': minor
'@graphspotlight/engine': minor
'@graphspotlight/renderer': patch
'@graphspotlight/react': patch
'@graphspotlight/vue': patch
'@graphspotlight/svelte': patch
'@graphspotlight/angular': patch
---

A `graph` that is `undefined` or `null` while data loads no longer fails with a
`TypeError`. The graph stays empty and draws the data once it arrives. Messages
about wrong data name the fields an item has, the node with a wrong position and
what to pass as a layout. The console names `links`, `name` and `title` fields and a
`theme` given as text, which have no effect.
