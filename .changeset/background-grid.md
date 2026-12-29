---
'@graphspotlight/engine': minor
'@graphspotlight/renderer': minor
'@graphspotlight/renderer-webgl': minor
'@graphspotlight/react': minor
'@graphspotlight/vue': minor
'@graphspotlight/svelte': minor
'@graphspotlight/angular': minor
---

`GraphGrid` shows a grid of dots or lines behind the graph, with Canvas and WebGL. It
moves and scales with the camera and thins out when people zoom out. Its `size` is the
distance of `snapDrag: { grid }`. In Angular, use `graphspotlight-grid`, and without a
framework `attachGraphGrid(engine, options)`. Exports leave it out unless they get
`backdrop: true`. A renderer of your own can support it with `setBackdrop`.
