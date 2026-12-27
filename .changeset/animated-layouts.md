---
'@graphspotlight/engine': minor
'@graphspotlight/react': minor
'@graphspotlight/vue': minor
'@graphspotlight/svelte': minor
'@graphspotlight/angular': minor
---

Move smoothly from one layout to the next with `animate: true` in the layout options. Nodes, bent edges and the camera move together, trees that change their direction turn or change in a wave instead of shrinking to a line, and new nodes grow out of their group or neighbor. The layout is applied at once, so any interruption leaves the finished layout. Reduced motion and graphs with more than 20,000 nodes and edges in view change without movement. Animations also accept `easing: 'ease-out'`, and `animateLayoutResult` keeps nodes in view while the camera zooms.
