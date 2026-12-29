---
'@graphspotlight/layouts': minor
---

With `sharedLines`, edges to or from the same node run along one line and split at the end, in `createHierarchicalLayout()` and `createObstacleRouter()`. Every edge keeps a part of its own for hover and click. `createObstacleRouter({ lines: 'curved' })` leads edges in soft curves around nodes.
