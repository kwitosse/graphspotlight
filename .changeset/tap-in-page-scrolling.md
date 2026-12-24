---
'@graphspotlight/interactions': patch
'@graphspotlight/react': patch
'@graphspotlight/vue': patch
'@graphspotlight/svelte': patch
'@graphspotlight/angular': patch
---

With `touchOwnership: 'page'`, a tap on the graph now clicks and selects. The
browser still scrolls and pinches the page. Before, the graph ignored every
touch. Use `touch: false` if you want that.
