---
'@graphspotlight/renderer': minor
'@graphspotlight/renderer-webgl': minor
'@graphspotlight/engine': minor
'@graphspotlight/editing': patch
---

Pull crowded nodes apart by zooming in. With the new `maxSize` in a node style or style rule, a node stops growing at that many CSS pixels, and zooming in further only adds space around it. Edges, names, icons, badges, picking and exports follow the drawn size, on Canvas and WebGL. Nodes with a size of their own, such as cards, keep growing. Without `maxSize`, nothing changes.
