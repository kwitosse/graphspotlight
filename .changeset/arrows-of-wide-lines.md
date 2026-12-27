---
'@graphspotlight/renderer': patch
---

Arrowheads on wide edges are now wider than the line. Without an `arrow.size` of
your own, they are three times as long as the stroke width, from 8 to 24 pixels.
A style rule that highlights an edge with a wider line therefore also makes its
arrow larger. Return `arrow: { size: 8 }` with the width to keep the size.
Hovering and selecting do not change it.
