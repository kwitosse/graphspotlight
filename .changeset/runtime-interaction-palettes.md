---
'@graphspotlight/engine': minor
'@graphspotlight/renderer': minor
---

Add validated runtime interaction palettes with an SDK-default merge mode,
explicit replacement and reset to the engine's startup palette. Existing
graphs and camera and interaction state are preserved when switching palettes.
Reapplying the same resolved palette preserves active region selection.

Empty label overlays also preserve active region selection when the effective palette is unchanged.
