---
'@graphspotlight/renderer': minor
---

**Breaking for TypeScript:** the published types of `CanvasGraphRenderer` and
`SlimCanvasGraphRenderer` no longer list protected members. Override public
methods such as `render` instead. The code at runtime is unchanged.
