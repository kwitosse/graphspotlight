---
'@graphspotlight/engine': patch
'@graphspotlight/renderer': patch
'@graphspotlight/renderer-webgl': patch
'@graphspotlight/react': patch
'@graphspotlight/vue': patch
'@graphspotlight/svelte': patch
'@graphspotlight/angular': patch
---

Fix five faults found with random test sequences for the framework components
and the WebGL renderer. Changing `highlightNeighbors` or `highlightNeighborsOn`
while a filter fails no longer throws inside the component, which made React
remove the whole app. A filter that fails on new graph data is now reported to
`onError`, or to the console without one, instead of only freezing the graph.
`setTheme` and `setStyleRules` keep a change made while a filter fails and draw
it once the filter works again. The WebGL renderer no longer leaves old nodes or
edges on screen when a hidden item sits next to one that changed. A theme
or a graph with a negative size, such as `radius: -1`, falls back to the default
size instead of making the frame throw.
