---
'@graphspotlight/svelte': patch
'@graphspotlight/angular': patch
---

In Svelte and Angular, a changed `interactive.touchOwnership` or
`interactive.touch` now takes effect after mounting. Before, a page could not
be scrolled by touch over a graph that was switched to `touchOwnership: 'page'`.
