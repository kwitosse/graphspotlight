---
'@graphspotlight/renderer': patch
'@graphspotlight/renderer-webgl': patch
---

Draw many labels faster, in Canvas and in WebGL. With 10,000 visible labels, the
script time per WebGL frame fell from about 67 to about 30 ms.
