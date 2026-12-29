---
'@graphspotlight/renderer': minor
'@graphspotlight/renderer-webgl': minor
'@graphspotlight/engine': minor
'@graphspotlight/adapter-diagram': minor
---

More arrowheads for `startMarker` and `endMarker`: open arrows, hollow triangles,
diamonds and circles for UML, crow's feet for data models, and shapes of your own
from a few corners. Canvas, WebGL, images, SVG and PDF draw them, and the Graphviz
import uses them.

If you draw markers yourself from `resolveEdgeMarkerGeometries`, handle the new
`kind: 'path'`, which holds the lines of these shapes.
