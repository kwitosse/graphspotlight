---
'@graphspotlight/renderer': patch
'@graphspotlight/renderer-webgl': patch
---

Draw many labels faster, in Canvas and in WebGL. With 10,000 visible labels, the
script time per WebGL frame fell from about 69 to about 34 ms.
