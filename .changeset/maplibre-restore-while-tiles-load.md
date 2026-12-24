---
'@graphspotlight/adapter-maplibre': patch
---

Restoring a saved map view works while map tiles are still loading. Before, it
failed with `style-not-loaded`, although only a replaced style has to load first.
