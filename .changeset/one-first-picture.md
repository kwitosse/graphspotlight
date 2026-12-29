---
'@graphspotlight/engine': patch
'@graphspotlight/renderer': patch
'@graphspotlight/layer-minimap': patch
'@graphspotlight/react': patch
'@graphspotlight/vue': patch
'@graphspotlight/svelte': patch
'@graphspotlight/angular': patch
---

Draw a graph with a minimap once instead of twice at the start. The place of the
minimap is free from the beginning, so the graph no longer moves right after it
appears. With 10,000 nodes, the first picture is there about half a second
sooner.

With more than 1,000 nodes, the shapes are computed one frame before they are
drawn, so the page is blocked for shorter times.
