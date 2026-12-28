---
'@graphspotlight/layouts': patch
---

`createObstacleRouter()` finds a way for long edges in pictures with more than
about 100 nodes. The default limit for one search was too small to look through
the whole picture, so such an edge was drawn straight through nodes.
`maxGridPoints` still sets your own limit.
