---
'@graphspotlight/engine': patch
'@graphspotlight/renderer': patch
'@graphspotlight/react': patch
'@graphspotlight/vue': patch
'@graphspotlight/svelte': patch
'@graphspotlight/angular': patch
---

Move the camera over many components as nodes with less than half the main-thread work.
Built-in edges between the cards are SVG while the camera moves, so nothing paints them
again in each frame, or after the move. Hovering or selecting a card no longer paints the Canvas, and the
soft change of an edge under the pointer only repaints its surroundings in graphs with
1,000 items or more. A video of a graph with cards shows the edges in the right place
while the camera moves.
