---
'@graphspotlight/renderer': patch
'@graphspotlight/renderer-webgl': patch
'@graphspotlight/interactions': patch
'@graphspotlight/engine': patch
'@graphspotlight/react': patch
'@graphspotlight/vue': patch
'@graphspotlight/svelte': patch
'@graphspotlight/angular': patch
'@graphspotlight/layer-minimap': patch
---

Make the first download of `Graph` about 16 KB smaller. Edge flow, style
transitions, crossing jumps, tooltips, neighbor highlights, node images and the
shortcuts for large graphs load when a graph first needs them.

`Graph` and the other framework components now draw with the new
`OnDemandCanvasGraphRenderer`. It has the methods of `CanvasGraphRenderer` and
passes an `instanceof` check against it. Edge flow, style transitions and
crossing jumps appear a moment after you first set options for them, and invalid
options are reported as an uncaught error. Pass
`rendererFactory={() => new CanvasGraphRenderer()}` if you need them at once, for
example to export an image right away.
