---
'@graphspotlight/spatial': patch
---

`createSpatialRenderer` accepts a scene source made from a store with typed
node data. Before, TypeScript rejected it unless the source was cast.
