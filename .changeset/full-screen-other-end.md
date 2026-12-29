---
'@graphspotlight/engine': minor
'@graphspotlight/renderer': minor
'@graphspotlight/react': minor
'@graphspotlight/vue': minor
'@graphspotlight/svelte': minor
'@graphspotlight/angular': minor
'@graphspotlight/interactions': patch
---

Six small features for large graphs and their pictures. `showFullScreen` in `GraphControls` adds a button
that shows the graph with its panels in full screen. In Angular, use
`[showFullScreen]="true"`, and without a framework `showFullScreen: true` in
`attachGraphControls`. `showOtherEnd(engine, edgeId, { from })` moves the camera along
an edge to the end that is out of view. Call it when someone clicks an edge.
`attachGraphLens(engine)` adds a lens that follows the mouse and shows the graph below it
larger. `addWatermark(exported, { text })` writes a text over an exported SVG or bitmap,
across the middle or in a corner. `createEdgeBadges` is a layer
with badges on edges, also in exports. `attachDisabledItems(engine, { node, edge })` fades
items and takes them out of clicks and the order of the keyboard.
