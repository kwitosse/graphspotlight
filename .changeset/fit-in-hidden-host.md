---
'@graphspotlight/engine': patch
'@graphspotlight/react': patch
'@graphspotlight/vue': patch
'@graphspotlight/svelte': patch
'@graphspotlight/angular': patch
---

A graph that is laid out in a hidden tab, a closed dialog or an element without
a height is framed as soon as the element gets a size. Before, a layout with
`fitToView` padding failed with "Viewport padding must leave positive width and
height", and otherwise the graph was far too small or partly out of view.
