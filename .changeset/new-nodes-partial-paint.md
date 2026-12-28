---
'@graphspotlight/renderer': patch
'@graphspotlight/engine': patch
---

Add nodes and edges to a large graph without painting everything again. With 5,000 nodes, five new nodes took about 170 ms of script time and now take about 14 in the engine and in Vue and 16 in React. The other nodes keep their picture and their names are not chosen anew. The new guide "Show live data" explains the fastest way for each framework.
