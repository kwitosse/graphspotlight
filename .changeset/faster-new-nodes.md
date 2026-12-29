---
'@graphspotlight/engine': patch
'@graphspotlight/interactions': patch
'@graphspotlight/renderer': patch
---

Add nodes to a large graph faster. With 5,000 nodes, five new ones take about a third
less script time per frame, and about half if the graph has to find their places. New
nodes in graphs with 256 or more nodes no longer make the graph read, sort and measure
all others again.
