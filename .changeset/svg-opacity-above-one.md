---
'@graphspotlight/renderer': patch
---

SVG export treats an opacity above 1 as 1, like the canvas does. Before, the
export failed.
