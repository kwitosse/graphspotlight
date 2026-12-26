---
'@graphspotlight/renderer-webgl': patch
---

Hover, select and drag in very large graphs with more frames per second in the WebGL renderer. With more than 100,000 painted shapes, only the affected nodes and edges are painted over the last complete image. While the pointer moves they lie on top of all others, and the exact image appears when it rests. Changes that affect most of the graph, such as dimming everything but the neighbors, still paint it completely.
