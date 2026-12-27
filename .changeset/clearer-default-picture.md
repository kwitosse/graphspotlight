---
'@graphspotlight/renderer': minor
'@graphspotlight/renderer-webgl': minor
'@graphspotlight/engine': minor
'@graphspotlight/interactions': minor
'@graphspotlight/react': minor
'@graphspotlight/vue': minor
'@graphspotlight/svelte': minor
'@graphspotlight/angular': minor
'@graphspotlight/layer-minimap': minor
'@graphspotlight/editing': minor
---

Clearer default picture.

- Above 150 edges, edges without a style of their own become translucent and their arrows smaller. The theme option `denseEdge` sets or turns off the effect.
- Hovering a node shows the names of its neighbors only where there is room. Edge labels stay clear of nodes. A label without room is hidden.
- After a layout the camera frames whole nodes and stops at zoom 1.25, or at zoom 2 when you pass fit options. `maxZoom` sets another limit.
- Group boxes have rounded corners and a plate behind their name, and fade with their nodes.
- A mouse press no longer draws the browser's focus frame. The keyboard still does.
- Labels that start with a Hebrew or Arabic letter run from right to left.
- `setTheme` with another theme of the same light or dark scheme restyles what is already drawn.
