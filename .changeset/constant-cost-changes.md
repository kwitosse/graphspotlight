---
'@graphspotlight/core': patch
---

Single changes to a large graph no longer copy the whole graph. With 100,000
nodes and 200,000 edges, moving a node takes about 2 microseconds instead of
320, and removing an edge about 4 microseconds instead of 105 milliseconds.
