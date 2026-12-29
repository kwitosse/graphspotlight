---
'@graphspotlight/engine': patch
---

`GraphHistory` no longer joins two groupings into one step when the browser draws slowly. Going back then undid both of them. It also adds no step `Moved the view` when an app loads saved steps while the camera still moves.
