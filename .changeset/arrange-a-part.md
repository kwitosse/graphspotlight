---
'@graphspotlight/engine': minor
---

Arrange only some nodes: `runLayout`, `startLayout`, `startLayoutPreview` and
`startInitialLayout` take `nodeIds`. The other nodes stay in place, the part keeps
its center or moves to free room next to it, its edges get new routes, and one undo
brings everything back.
