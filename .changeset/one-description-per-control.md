---
'@graphspotlight/engine': patch
'@graphspotlight/react': patch
'@graphspotlight/vue': patch
'@graphspotlight/svelte': patch
'@graphspotlight/angular': patch
---

The controls of all four frameworks take their options and methods from the
engine instead of repeating them. Names, props, events and methods stay the
same. In Vue, a `ref` on a control and its slots now have types.
