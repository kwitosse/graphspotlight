---
'@graphspotlight/renderer': minor
'@graphspotlight/renderer-webgl': minor
---

Node labels stay visible down to a zoom of 0.35 instead of 0.65 when no label
mode is set. Labels that would overlap are still hidden. Set
`labels: { minZoom: 0.65 }` to keep the previous threshold.
