---
'@graphspotlight/renderer': minor
---

Zooming and panning a large graph on Canvas no longer stops for a moment each time the picture has to be painted again. The next picture is painted in small parts, ahead of the camera, while the last one keeps moving.
