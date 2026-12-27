---
'@graphspotlight/engine': minor
'@graphspotlight/layouts': minor
'@graphspotlight/react': minor
'@graphspotlight/vue': minor
'@graphspotlight/svelte': minor
'@graphspotlight/angular': minor
---

With `rerouteOnDrag`, edges that a layout led around nodes get new routes after someone
has moved a node. So do edges that the node now covers. No node moves, the other routes
stay, and undo brings the old ones back. Without a framework, use
`engine.setRerouteOnDrag`.
