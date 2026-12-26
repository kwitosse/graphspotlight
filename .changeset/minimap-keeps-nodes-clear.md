---
'@graphspotlight/layer-minimap': patch
'@graphspotlight/engine': patch
'@graphspotlight/react': patch
'@graphspotlight/vue': patch
'@graphspotlight/svelte': patch
'@graphspotlight/angular': patch
---

When the graph is fitted, the camera keeps its nodes out from under the minimap.
Before, you had to reserve room with `padding`. If you still do, the graph keeps
that room and the nodes stay clear of the minimap as well.
