---
'@graphspotlight/vue': patch
---

In Vue, a new graph with `graph-update-policy="preserve"` no longer ends a drag
or a pan that is in progress, unless the dragged node itself changed.
`interactive.dragGraphUpdate: 'defer'` now works in Vue too.
