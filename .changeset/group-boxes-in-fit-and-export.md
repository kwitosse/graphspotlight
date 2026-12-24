---
'@graphspotlight/engine': minor
'@graphspotlight/renderer': minor
'@graphspotlight/react': patch
'@graphspotlight/vue': patch
'@graphspotlight/svelte': patch
'@graphspotlight/angular': patch
---

The boxes around groups and their names are no longer cut off by
`fitToView({ extent: 'rendered' })`, the first frame or the export of a whole
graph. Your own Canvas layers can return `bounds` to get the same.
