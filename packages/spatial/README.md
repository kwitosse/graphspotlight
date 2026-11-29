# @graphspotlight/spatial

Optional spatial (3D) view for graphs whose depth means something: intrinsic
XYZ coordinates with units, or named layers stacked over the existing 2D
positions. It reads one canonical `GraphStore`, never writes to it, and is not
imported by any other Graphora package.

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
- `projectScene` and `pickSpatialNode`: shared draw/pick geometry.
- `createSpatialRenderer`: Canvas 2D renderer with pointer and keyboard input,
  live-region announcements, PNG export and full cleanup.

See `docs/concepts/spatial-graphs.md` and ADR 0061 for the contract and what
is not supported.
