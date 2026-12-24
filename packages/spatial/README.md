# @graphspotlight/spatial

Experimental spatial (3D) view for graphs whose depth means something: intrinsic
XYZ coordinates with units, or named layers stacked over the existing 2D
positions. It reads one canonical `GraphStore`, never writes to it, and is not
imported by any other GraphSpotlight package.

**Stability:** experimental. The API can change in any release.

```ts
import {
  attributeCoordinates,
  createSpatialRenderer,
  createSpatialSceneSource
} from '@graphspotlight/spatial'

const scene = createSpatialSceneSource(store, {
  kind: 'xyz',
  units: 'm',
  coordinates: attributeCoordinates('x_m', 'y_m', 'z_m')
})
const view = createSpatialRenderer({ container, scene, label: 'Network' })
view.dispose()
scene.dispose()
```

- `createSpatialScene` / `createSpatialSceneSource`: scene contract with
  provenance, units, layer legend and reported exclusions.
- `SpatialCamera` plus pure `fitCamera`, `orbitCamera`, `panCamera`,
  `zoomCamera`, `presetCamera`; orthographic by default.
- `projectScene`, `pickSpatialNode` and `pickSpatialNodes`: shared node
  draw/pick geometry. Edge picking is unavailable.
- `createSpatialRenderer`: Canvas 2D renderer with pointer and keyboard input,
  live-region announcements, PNG export and full cleanup.

The `top` camera preset is a nearly vertical 89° view. Repeated clicks at
the same point cycle through overlapping nodes in the Canvas renderer. See the
[spatial graph guide](../../docs/concepts/spatial-graphs.md) and
example source (`examples/vanilla/spatial/`).
