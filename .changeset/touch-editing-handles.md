---
'@graphspotlight/editing': minor
---

Add the opt-in `touchHitRadius` to `createEdgeEditing` and `createDiagramTools`.
It widens port, reconnect, resize and bend handles for touch pointers only.
Node bodies, closer handles and taps on an edge keep their action. The default
stays at `hitRadius`.
