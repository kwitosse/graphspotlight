---
'@graphspotlight/engine': minor
'@graphspotlight/layouts': minor
---

Load the automatic first layout and the local artifact repair on first use.
Bundlers that split chunks no longer put the force simulation and the obstacle
router into the first download of an app that does not use them. The drawing
stays hidden while the first layout loads. Add `resolveObstacleRouterOptions`,
which applies the router defaults and rejects invalid limits.
Published packages no longer contain JavaScript source maps, which pointed to source files
that were not part of the packages.
