---
'@graphspotlight/layouts': patch
---

Give each node a place of its own in `createForceLayout()` with more than 5,000 nodes.
Nodes with exactly the same neighbors, such as the ends of a star, all lay on one point.
