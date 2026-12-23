---
'@graphspotlight/engine': minor
'@graphspotlight/react': minor
'@graphspotlight/vue': minor
'@graphspotlight/svelte': minor
'@graphspotlight/angular': minor
---

Graphs without node positions no longer appear as a single node. When you pass
no layout and no node has a position, the React, Vue, Svelte and Angular
components arrange the graph once with a force layout and frame it. Pass
`layout={null}` (`createLayout` set to `null` in Svelte and Angular) to place
the nodes yourself. In plain TypeScript, call the new
`startInitialLayout(engine)` after mounting.
