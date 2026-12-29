---
'@graphspotlight/engine': patch
'@graphspotlight/renderer': patch
---

Show the first picture of a graph sooner. With 10,000 nodes and 20,000 edges it takes about a fifth less time, with names and arrows as well. Straight edges of one opaque color are painted together, and the work for the first picture starts while the browser waits for its next frame.
