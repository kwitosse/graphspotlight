---
'@graphspotlight/adapter-maplibre': patch
---

The MapLibre adapter draws the graph on map styles that declare no
`projection`. MapLibre draws those styles in Mercator, but the adapter
treated them as unsupported and kept the graph hidden with the reason
`projection`.
