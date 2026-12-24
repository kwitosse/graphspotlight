---
'@graphspotlight/adapter-maplibre': patch
---

The graph stays visible and pickable on a MapLibre map while tiles are
loading. Before, it disappeared as soon as the map moved and came back only
when every tile had arrived, or not at all if the last tiles of a new style
were missing.
