---
'@graphspotlight/engine': minor
'@graphspotlight/react': minor
'@graphspotlight/vue': minor
'@graphspotlight/svelte': minor
'@graphspotlight/angular': minor
---

`GraphLayoutPicker` lets people arrange a graph in another way: top to bottom, left to right, in rings around the selected node, in a circle, organic, or with a layout of your own. The nodes move to their new places, and `Original` brings back the graph as it was, with everything that someone moved by hand. Each layout loads only when someone chooses it. `GraphHistory` has the new part `layout`, and `GraphSavedViews` stores the choice. Without a framework, use `attachGraphLayoutPicker`.

`getDownloadMenuItems` has a third entry, `Download as PDF`. The code for it loads with the first PDF.
