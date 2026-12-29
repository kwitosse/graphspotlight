---
'@graphspotlight/renderer': minor
'@graphspotlight/layouts': minor
'@graphspotlight/interactions': minor
---

**Breaking:** twelve helpers are no longer public. Only the GraphSpotlight
packages used them, and no guide or example mentions them.

- `renderer`: `DEFAULT_VIEWPORT_STATE`, `pathAnchorCandidates`, `pickRenderLabel`,
  `samplePath`, `HALO_OPACITY`, `strokedEdgeGeometry` and `trimsEdgeStroke`. Use
  `createViewport()` for the default viewport, and the `pickLabel` method of a
  renderer to find the label under a point.
- `layouts`: `isRightAngledPicture`, `rerouteEdges` and
  `resolveObstacleRouterOptions`. Use `createObstacleRouter` to route edges.
- `interactions`: `createGraphInputEvents` and `resolveGraphInputPolicy`. Use
  `attachGraphInput`.
