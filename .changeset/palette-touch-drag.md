---
'@graphspotlight/editing': patch
---

Dragging a palette item onto the graph now works with a finger. Before, the
browser started to scroll and cancelled the drag unless the app set
`touch-action: none` on the items.
