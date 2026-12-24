---
'@graphspotlight/renderer-webgl': patch
---

The WebGL renderer now draws colors such as `oklch()`, `lab()`, `color()` and
`color-mix()` like the Canvas renderer. Before, it painted them black.
