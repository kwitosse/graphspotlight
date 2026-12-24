---
'@graphspotlight/adapter-maplibre': patch
---

The graph returns after MapLibre reports an error that does not redraw the
map, such as `queryRenderedFeatures` with an unknown layer. Before, it stayed
hidden until the next map movement.
