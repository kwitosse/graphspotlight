---
'@graphspotlight/vue': minor
'@graphspotlight/svelte': minor
'@graphspotlight/angular': minor
'@graphspotlight/engine': minor
---

Vue, Svelte and Angular: add zoom buttons, a minimap and your own panels inside
the graph, draw nested `groups` that open and close, and collapse the branches of
a tree with `collapsible`. The names match the React package. In Angular the
parts are `graphspotlight-controls`, `graphspotlight-minimap` and
`graphspotlight-panel`.

Svelte and Angular also accept `fitToViewOnLayout`.

Engine: `attachGraphControls` adds the zoom buttons to any element, and
`createGraphStructure` keeps track of closed groups and branches for apps and
bindings without React.
