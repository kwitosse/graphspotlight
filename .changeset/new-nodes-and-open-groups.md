---
'@graphspotlight/engine': minor
'@graphspotlight/react': patch
'@graphspotlight/vue': patch
'@graphspotlight/svelte': patch
'@graphspotlight/angular': patch
---

New nodes that are added with `graphUpdatePolicy: 'preserve'` stay out of the
boxes of open groups they do not belong to. New members of a group get a place in
its box. `GraphPositionMemory.prepare()` takes `groups` and `view` for this.
