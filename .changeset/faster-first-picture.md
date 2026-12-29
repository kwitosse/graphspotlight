---
'@graphspotlight/core': patch
'@graphspotlight/engine': patch
'@graphspotlight/renderer': patch
'@graphspotlight/renderer-webgl': patch
---

Show large graphs sooner. With 100,000 and a million nodes, the first WebGL
picture takes about a quarter to a third less time if the node ids are numbered, such
as `n1` and `n2` or 1 and 2, and somewhat less time with other ids.
