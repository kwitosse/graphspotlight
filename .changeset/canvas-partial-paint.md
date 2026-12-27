---
'@graphspotlight/renderer': patch
---

Hovering, selecting and dragging in Canvas graphs with more than 2,000 nodes and
edges repaint only the part of the page that changes. With 10,000 nodes and
20,000 edges, a hover frame needs about a third of the time.
