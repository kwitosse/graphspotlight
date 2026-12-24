---
'@graphspotlight/engine': minor
'@graphspotlight/react': minor
'@graphspotlight/vue': minor
---

Pass `nodeIds` to `fitToView`, `getFitViewport` or the `fitToView` option of a
layout to frame only these nodes, with their whole bodies and labels. The zoom
stays at 1.25 or below unless you set `maxZoom`. Unknown and hidden nodes are
ignored, and a closed group stands for its members.
