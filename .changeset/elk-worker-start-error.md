---
'@graphspotlight/layout-elk': patch
---

Layouts through `createElkWorkerEngine` now reject with the worker's error when
its script cannot load. Before, the layout stayed pending forever.
