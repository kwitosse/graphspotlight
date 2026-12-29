---
'@graphspotlight/renderer': minor
---

Large graphs on Canvas move and react faster. From 10,000 nodes and edges or 2,000
visible labels on, panning and zooming move a finished picture, which gets sharp again
at rest. In graphs with 1,000 nodes and edges or more, hovering and changing a node repaint only
its surroundings, now also with node drawings of your own.

A node drawing that uses state from outside the graph now needs
`renderer.invalidateVisuals()` after that state changes. Until now, the next hover
often updated it by chance.
