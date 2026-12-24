---
'@graphspotlight/angular': patch
'@graphspotlight/svelte': patch
'@graphspotlight/vue': patch
---

An invalid first graph no longer leaves the Vue, Svelte and Angular components
empty for good. They start as soon as valid data arrives.

New data during a slow layout no longer reports "Layout run was superseded" or
leaves the nodes on top of each other. The layout runs again with the new data.
