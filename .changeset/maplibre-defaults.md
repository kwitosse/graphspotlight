---
'@graphspotlight/adapter-maplibre': minor
---

The graph also shows on a map that repeats the world, which is the default of MapLibre.
Until now, it stayed invisible without `worldPolicy: 'nearest'` or
`renderWorldCopies: false`. `worldPolicy` now follows the map. When a map cannot show
the graph, for example because it is tilted, the console says why.
