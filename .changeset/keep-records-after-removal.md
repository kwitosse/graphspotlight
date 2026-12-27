---
'@graphspotlight/engine': patch
'@graphspotlight/renderer': patch
---

Removing or adding a few items in a graph with more than 1,000 nodes and edges
no longer prepares all other items again. With 10,000 nodes and 20,000 edges,
the next frame needs about a third of the time.
