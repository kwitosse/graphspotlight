---
'@graphspotlight/renderer-webgl': patch
---

Draw labels on the GPU when 1,000 or more are visible in WebGL. With 10,000
visible labels, the script time per frame fell from about 34 to about 10 ms.
Text keeps every script, font and halo, and stays sharp while the camera moves.
