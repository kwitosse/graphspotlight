---
'@graphspotlight/engine': minor
'@graphspotlight/react': minor
'@graphspotlight/vue': minor
'@graphspotlight/svelte': minor
'@graphspotlight/angular': minor
---

`onViewportChange` is now also called when a layout fits the graph into the view,
with `'layout'` as the source. In Vue, Svelte and Angular the event for viewport
changes does the same. Before, an app that kept the viewport in its own state
did not notice this move. Code that takes every call as a move by a person now
checks for `source === 'user'`.
