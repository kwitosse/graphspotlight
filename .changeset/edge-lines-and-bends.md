---
'@graphspotlight/layouts': minor
'@graphspotlight/engine': patch
---

`createObstacleRouter()` finds a way around nodes for nearly every edge in large graphs too, crosses other edges less often, and routes faster after a drag. With `ends: 'separate'`, each edge has its own line and its own place at a node, so that a reader can follow it from end to end. `fixedBends` keeps the bends that a person has set.
