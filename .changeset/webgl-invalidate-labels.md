---
'@graphspotlight/renderer-webgl': patch
---

`WebGLGraphRenderer` now has `invalidateLabels()`, like the default renderer.
Call it after fonts load, so labels are measured again.
