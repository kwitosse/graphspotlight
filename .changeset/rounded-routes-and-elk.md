---
'@graphspotlight/renderer': minor
'@graphspotlight/renderer-webgl': minor
'@graphspotlight/layouts': minor
'@graphspotlight/layout-elk': minor
'@graphspotlight/engine': minor
---

Routed edges have rounded bends. The edge style `cornerRadius` sets the radius, 0 draws sharp bends.

- The ELK adapter draws its orthogonal routes by default, ends them at the node side, places open groups, and accepts `ports`, `layoutOptions`, `nodeLayoutOptions` and `edgeLayoutOptions`.
- `createObstacleRouter()` works directly as `layout`.
- Hierarchies from top to bottom draw self-loops beside their node.
