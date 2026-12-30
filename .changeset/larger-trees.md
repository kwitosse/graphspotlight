---
'@graphspotlight/layouts': minor
---

The tree, radial, concentric, circle pack and constrained DAG layouts no longer stop at 20,000 nodes. `maxNodes` and `maxEdges` take any number, and the defaults stay as they were. The error for a larger graph now says how many nodes and edges there are, what the limit is and what to pass.
