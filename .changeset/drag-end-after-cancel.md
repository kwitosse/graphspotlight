---
'@graphspotlight/interactions': minor
'@graphspotlight/react': minor
'@graphspotlight/vue': minor
'@graphspotlight/svelte': minor
'@graphspotlight/angular': minor
---

**Breaking:** the drag end callback follows every drag start once, also when
Escape, a second finger or a lost pointer stops the drag of a single node. The
event then has a `cancelReason`, and `position` is where the node is now. New
graph data and unmounting still end a drag without this callback.
