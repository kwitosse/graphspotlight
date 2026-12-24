---
'@graphspotlight/engine': patch
---

Closed tree branches now follow an edge filter that runs before
`createTreeCollapseFilter`. Before, switching that filter on or off left the
wrong nodes hidden until the graph itself changed.
