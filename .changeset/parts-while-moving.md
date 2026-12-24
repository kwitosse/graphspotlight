---
'@graphspotlight/renderer-webgl': patch
---

Pan and zoom very large graphs with more frames per second in the WebGL renderer. With more than 100,000 painted shapes, a moving camera shows the last complete image at its new place while the next one is painted in parts. Newly visible areas and fine details follow a moment later, and the exact image appears when the camera rests. Smaller graphs are painted completely in every frame, as before.
