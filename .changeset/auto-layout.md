---
'@graphspotlight/layouts': minor
'@graphspotlight/engine': minor
---

`createAutoLayout()` arranges a small graph in layers when its edges have a clear
direction and the layers hide no names. Any other graph gets the usual automatic
picture. `report` and `onReport` say what it chose and why. Layouts now get the size of
the view as `context.viewSize`.
