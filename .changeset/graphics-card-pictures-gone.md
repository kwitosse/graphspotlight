---
'@graphspotlight/renderer-webgl': patch
---

The WebGL renderer no longer uses deleted textures after the last icon, image, badge or own drawing has gone. Browsers warned about it in every frame.
