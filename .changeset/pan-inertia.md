---
'@graphspotlight/interactions': minor
'@graphspotlight/react': patch
'@graphspotlight/vue': patch
---

Add `panInertia`: the graph glides on after a pan and stops at the next press. It
is off by default. The page no longer scrolls when a person turns the wheel while
holding a node or the background. If the code for `regionSelection` cannot load,
the console shows one warning, and the next attempt waits ten seconds.
