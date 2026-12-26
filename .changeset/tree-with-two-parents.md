---
'@graphspotlight/layouts': patch
'@graphspotlight/engine': patch
'@graphspotlight/react': patch
'@graphspotlight/vue': patch
'@graphspotlight/svelte': patch
'@graphspotlight/angular': patch
---

A strict tree that rejects a graph now names `mode: 'spanning'`, which draws it.
When the first layout fails, the components use the automatic layout instead of
leaving all nodes on one point.
