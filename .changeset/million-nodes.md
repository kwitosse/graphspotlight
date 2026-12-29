---
'@graphspotlight/core': patch
'@graphspotlight/engine': patch
'@graphspotlight/renderer': patch
'@graphspotlight/renderer-webgl': minor
---

Very large graphs appear sooner, need less memory and keep moving in WebGL.

- Loading and preparing a graph no longer looks up the ends of each edge several times,
  and items with the same look share one style object.
- Edges whose ids count up, such as `e1`, `e2` and `e3`, load without a second index of all ids.
- With more than 100,000 painted shapes, `WebGLGraphRenderer` leaves out a share of the
  long edges while the camera moves. All edges are painted in small steps once it
  rests, so the page no longer stops for a moment.
- Zooming no longer uploads all curved and parallel edges again in every frame.
- Dragging a node or changing a few items no longer compares all items of the graph.
- Where so many nodes would cover everything with one color, they get smaller.
  Hovered and selected nodes keep their size.
