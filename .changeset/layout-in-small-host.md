---
'@graphspotlight/engine': patch
---

A layout with `fitToView` now also finishes when the graph element is smaller than
the padding, for example while a panel opens. The camera fits the graph as soon as
there is room. Before, the layout failed and the nodes stayed unplaced.
