---
'@graphspotlight/renderer': patch
---

When little changes in a large graph on Canvas, only the parts of long edges near the change are painted again. On a computer without a graphics card, adding a few nodes takes about half the work.
