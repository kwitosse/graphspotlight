---
'@graphspotlight/engine': minor
'@graphspotlight/interactions': minor
'@graphspotlight/react': minor
'@graphspotlight/vue': minor
'@graphspotlight/svelte': minor
'@graphspotlight/angular': minor
---

Style, filter and connect a graph directly through the components. React, Vue,
Svelte and Angular now accept `styleRules`, `viewFilters` and `edgeAnchors`, and
changes apply without a new engine. When a filter reveals nodes that have no
position, the layout runs again.

A double click on a node calls `onNodeDoubleClick` (`node-double-click` in Vue,
`onnodeDoubleClick` in Svelte, `nodeDoubleClick` in Angular). It runs in
addition to the click callbacks.

Set `interactionStyleMode="replace"` in React or Vue, or
`interactionStyleMode: 'replace'` in `createGraphEngine`, to use only your own
interaction styles. Highlighted edges then keep their color.

The React `GraphRef` and the Vue template ref have two new functions.
`centerOnNode(id)` moves the camera to a node and `exportImage()` returns the
graph as an image.
