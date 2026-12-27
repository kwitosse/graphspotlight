---
'@graphspotlight/renderer': patch
'@graphspotlight/engine': patch
---

Hovering and zooming with HTML node cards is faster in large graphs. A newly
measured card updates its node only, and all cards are written before the first
one is measured.
