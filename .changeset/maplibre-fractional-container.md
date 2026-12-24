---
'@graphspotlight/adapter-maplibre': patch
---

The MapLibre adapter draws the graph when the map container has a fractional
size, as percentage, flex and grid layouts or browser zoom often produce.
Before, the graph stayed hidden with the reason `surface-alignment`.
