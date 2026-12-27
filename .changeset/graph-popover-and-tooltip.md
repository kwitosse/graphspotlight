---
'@graphspotlight/engine': minor
'@graphspotlight/interactions': minor
'@graphspotlight/renderer': minor
'@graphspotlight/renderer-webgl': minor
'@graphspotlight/react': minor
'@graphspotlight/vue': minor
'@graphspotlight/svelte': minor
'@graphspotlight/angular': minor
---

`GraphPopover` keeps your own content at the selected node or edge, or at the one
in `nodeId` or `edgeId`. It follows the camera and stays inside the graph.
`GraphLoading` shows a sign while the first layout of a large graph runs. Angular
has `graphspotlight-popover` and `graphspotlight-loading`. Without a framework, use
`attachGraphPopover`, `attachGraphLoading` and `engine.getItemPlace()`.

The built-in tooltip of a node now appears beside the node instead of over its name.
With `tooltip: true`, a node whose whole name is already visible gets no tooltip.
Pass a function to always show one.
