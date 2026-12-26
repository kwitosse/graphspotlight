---
'@graphspotlight/interactions': minor
'@graphspotlight/react': minor
'@graphspotlight/vue': minor
'@graphspotlight/svelte': minor
'@graphspotlight/angular': minor
---

Keep the built-in tooltip open while the pointer is on it, so that people can read it
with a screen magnifier, select its text or use a link in it. It now closes 300
milliseconds after the pointer leaves the item instead of at once. A test that expects
it to be gone right away has to wait for that. `styleGraphTooltip` makes your own
tooltip element react to the pointer as well.
