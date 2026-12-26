---
'@graphspotlight/renderer': minor
'@graphspotlight/renderer-webgl': minor
'@graphspotlight/engine': minor
'@graphspotlight/layouts': minor
---

Make the first picture of a graph easier to read.

- Edge labels: in graphs of up to 100 nodes, the automatic layout and the hierarchical layout from top to bottom or bottom to top leave room for the labels of the edges. The automatic layout also turns such a picture so that it is wide. Below zoom 1, a graph of up to 200 edges now shows the label of every edge that is long enough for it. `labels.edgeMinZoom` still sets an exact limit.
- Names: when names compete for the same place, the larger node wins, then the node with more edges. The new `label.priority` in a style or style rule goes before both. Zoomed far out, large nodes and a few important small ones keep their names. `labels.minZoom` still sets an exact limit.
- Small nodes: no node gets smaller than 4 CSS pixels when the graph is zoomed out, and its outline gets thinner with it. The new `minSize` in a node style changes this, and `minSize: 0` turns it off. A small node reacts to a pointer up to 6 pixels from its center, before the edges around it.
