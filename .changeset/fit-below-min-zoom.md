---
'@graphspotlight/renderer': patch
'@graphspotlight/engine': patch
---

Fit to view no longer leaves the view empty when the scene needs a zoom below
`minZoom`: the fit lowers `minZoom` to the fitting zoom. Pass
`belowMinZoom: 'clamp'` to keep the old clamping (#383).
