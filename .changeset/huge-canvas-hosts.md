---
'@graphspotlight/renderer': patch
'@graphspotlight/renderer-webgl': patch
---

A very large graph host, for example 9000 by 9000 CSS pixels on a high-density
screen, is drawn at a lower resolution instead of staying blank. Browsers draw
nothing on a canvas above their size limit.
