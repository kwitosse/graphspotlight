---
'@graphspotlight/interactions': patch
'@graphspotlight/react': patch
---

### Breaking Changes

The shared DOM input adapter now focuses the graph surface without scrolling after accepted pointer input. Set `focusOnPointerDown: false` to preserve application-managed focus, and set a tab index when the surface should be keyboard focusable. React uses the same focus handling and keeps its existing defaults.
