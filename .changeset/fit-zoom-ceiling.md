---
'@graphspotlight/renderer': minor
'@graphspotlight/engine': minor
---

Pass `maxZoom` to `fitToView` and the other fit helpers to keep a graph with
few nodes from filling the view. It does not limit how far users can zoom in.
`runLayout` and the `layoutOptions` of the React and Vue components now accept
`measureNodes` in their types, so that layouts can reserve room for large nodes.
