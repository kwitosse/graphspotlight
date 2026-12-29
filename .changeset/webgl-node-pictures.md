---
'@graphspotlight/renderer-webgl': minor
'@graphspotlight/renderer': patch
---

`WebGLGraphRenderer` draws icons, images and badges on the GPU. A large graph with icons
moves as smoothly as one without, and a node in front now covers the icon and badges of
a node behind it. With many visible labels, those stay on the GPU too. Close up, with
reduced display detail, or with more than 16,000 different pictures, Canvas 2D draws them
as before.

`CanvasGraphRenderer` now enlarges icons and badges together with a node that has a
`minSize`. They were too small when zoomed out.
