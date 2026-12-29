---
'@graphspotlight/engine': patch
'@graphspotlight/renderer': patch
'@graphspotlight/core': patch
---

Read the size of an image before a server unpacks it, so that a small file in the graph data cannot take gigabytes of memory. Images with more than 16 million pixels, and those that bring one picture over 64 million, are listed in `missingImages`. Very long node ids no longer slow down loading a graph.
