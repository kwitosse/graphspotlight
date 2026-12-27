---
'@graphspotlight/engine': minor
'@graphspotlight/renderer': minor
---

Notes on a graph can draw a box or an arrow and have their own color. Pass the
notes as `annotations` to `captureSavedView()` and `restoreSavedView()` to save
them with the view. `createGraphAnnotationLayer()` no longer needs `measureText`,
and `makeRoom` includes the notes when the camera or a picture fits the graph.
