---
'@graphspotlight/svelte': patch
'@graphspotlight/angular': patch
---

In Svelte and Angular, an invalid graph or a failed layout is now logged to the
console when the app does not handle `onerror` or `(error)`. Before, the graph
stayed blank without any message.
