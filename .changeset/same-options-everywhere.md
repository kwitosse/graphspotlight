---
'@graphspotlight/interactions': minor
'@graphspotlight/vue': minor
'@graphspotlight/svelte': minor
'@graphspotlight/angular': minor
'@graphspotlight/react': patch
'@graphspotlight/engine': patch
---

`Graph` in Vue, Svelte and Angular takes `labels` and `visuals` like in React.
Svelte and Angular also report long presses, the steps of a region selection and
rejected drags of several nodes. In all four, the graph stays on screen while
`graph` is `undefined` or `null` because data loads again.
