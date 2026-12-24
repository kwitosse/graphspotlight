---
'@graphspotlight/engine': patch
---

`captureSavedView` now accepts a selection that names the same item twice. Before,
it failed with "Invalid saved view selectedNodeIds".
