---
'@graphspotlight/renderer': patch
'@graphspotlight/engine': patch
---

Large graphs with style rules update faster when the data of a few items changes.
From 1,000 custom drawings in view, panning and zooming move the last picture and
draw again at rest, so the graph stays fluid.
