---
'@graphspotlight/renderer': minor
'@graphspotlight/engine': minor
'@graphspotlight/adapter-maplibre': patch
---

Add the edge shapes `curve-horizontal` and `curve-vertical`. They draw an
S-curve that leaves and enters nodes at their sides, or at their top and bottom.
Parallel edges stay apart, and ports on the facing sides work as end points.

Edges with ports no longer overshoot the next bend when you zoom out.
