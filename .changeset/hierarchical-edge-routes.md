---
'@graphspotlight/layouts': minor
'@graphspotlight/engine': minor
'@graphspotlight/adapter-maplibre': patch
---

Long edges in the hierarchical layout no longer run behind other nodes. An edge
whose straight line would cross a node now bends through the gaps between the
nodes. Node positions do not change, and edges with a clear straight line look
the same as before. When a node is moved, only its own edges become straight
again. Set `output: { edgeRoutes: 'ignore' }` for a layout run to keep every
edge straight. Custom layouts can offer the same behavior with the new
capability `edgeRoutesByDefault`.
