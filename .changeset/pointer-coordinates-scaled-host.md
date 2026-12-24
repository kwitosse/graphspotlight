---
'@graphspotlight/renderer': patch
'@graphspotlight/interactions': patch
'@graphspotlight/editing': patch
'@graphspotlight/react': patch
'@graphspotlight/vue': patch
---

Clicks, drags, wheel zoom, tooltips and editing handles now hit the right
place when the graph sits in a scaled page area, for example a slide or a
zoomed preview, or in a container with padding or a thick border. Custom
listeners can use the new `graphScreenPoint(surface, event)` from
`@graphspotlight/renderer`.
