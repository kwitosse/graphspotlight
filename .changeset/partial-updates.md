---
'@graphspotlight/engine': patch
'@graphspotlight/renderer': patch
'@graphspotlight/renderer-webgl': patch
---

Hover, select, drag and pick faster in large graphs. The engine and the renderers now update only the items that changed, instead of every node, edge and label. Finding the item under the pointer no longer resolves every edge shape after each pan or zoom.
