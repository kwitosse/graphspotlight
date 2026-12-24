---
'@graphspotlight/angular': minor
'@graphspotlight/svelte': minor
---

The Svelte and Angular `Graph` components now take `theme`, `highlight`,
`selection`, `defaultSelection`, `viewport`, `defaultViewport`,
`interactionStyles`, `interactionStyleMode`, `rendererFactory` and `layout`, as in
React and Vue. Bind the selection with `bind:selection` in Svelte or
`[(selection)]` in Angular. They also report clicks on nodes, edges and the
background, hover, node drags and menu requests, for example with `onnodeClick`
or `(nodeClick)`.

Set `graphUpdatePolicy` to `preserve` to keep positions, selection and camera
when live data arrives. `interactive` set to `false` turns all input off. All
defaults stay the same.
