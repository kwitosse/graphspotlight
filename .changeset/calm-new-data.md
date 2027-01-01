---
'@graphspotlight/engine': minor
'@graphspotlight/layouts': minor
'@graphspotlight/react': minor
'@graphspotlight/vue': minor
'@graphspotlight/svelte': minor
'@graphspotlight/angular': minor
---

New data no longer resets the view. A new `graph` object that connects the same nodes
moves nothing. Otherwise the layout runs again, and the camera keeps what a person
zoomed or panned to. Small changes to a small graph also move fewer nodes. This is the
new default `graphUpdatePolicy="auto"`. Use `"relayout"` for the behavior before.
