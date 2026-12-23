---
'@graphspotlight/react': minor
'@graphspotlight/engine': minor
'@graphspotlight/layer-minimap': minor
---

React: put `GraphControls`, `GraphMinimap` and `GraphPanel` inside `Graph` for
zoom buttons, an overview and your own content. `useGraphView` returns the view
to components inside `Graph`. The minimap needs the Canvas renderer.

The minimap plugin accepts `compact` for a plain overview in the colors of the
graph theme, and `onViewportChange`. `GraphEngine.getTheme()` returns the
resolved theme.
