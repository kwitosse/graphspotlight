# Spatial graphs (3D)

The optional `@graphspotlight/spatial` package shows a graph in three dimensions when
depth has a real meaning. It supports two kinds of depth:

- **Intrinsic XYZ**: the application supplies domain coordinates with units,
  for example device positions in metres.
- **Named layers**: nodes keep their ordinary 2D graph position and are stacked
  on named, ordered layers, for example network tiers.

There is no generic 3D force layout. Normal 2D use of `@graphspotlight/core`,
`@graphspotlight/engine`, `@graphspotlight/renderer` and `@graphspotlight/react` does not import
this package, and the 2D `Point` type has no `z`.

```ts
import { createGraphStore } from '@graphspotlight/core'
import {
  attributeCoordinates,
  createSpatialRenderer,
  createSpatialSceneSource
} from '@graphspotlight/spatial'

const store = createGraphStore(graph)
const scene = createSpatialSceneSource(store, {
  kind: 'xyz',
  units: 'm',
  coordinates: attributeCoordinates('x_m', 'y_m', 'z_m'),
  axes: { z: { label: 'Height', unit: 'm' } }
})
const view = createSpatialRenderer({
  container: document.querySelector('#spatial')!,
  scene,
  label: 'Data-centre network',
  onSelectionChange: (node) => console.log(node?.id)
})

// later
view.dispose()
scene.dispose()
```

Named layers use the same source:

```ts
scene.setBinding({
  kind: 'layers',
  layers: [
    { id: 'edge', label: 'Edge & security' },
    { id: 'fabric', label: 'Switching fabric' }
  ],
  layerOf: (node) => node.attributes.tier as string
})
```

## Scene contract

`createSpatialScene(snapshot, binding)` is a pure function and
`createSpatialSceneSource(store, binding)` keeps a scene in sync with one
canonical `GraphStore`. Each scene records the graph `sourceVersion`, axis
labels and units, layer legend, bounds and, per node, where its X/Y and Z came
from (`source-coordinates`, `graph-position` or `layer-index`).

Nodes that cannot be placed are never guessed. They are listed in
`excludedNodes` with a reason: `missing-coordinates`, `invalid-coordinates`,
`missing-layer`, `unknown-layer` or `missing-graph-position`. Edges to them are
counted in `excludedEdgeCount`. Bindings without units, with duplicate layer
ids or with a non-positive spacing are rejected up front.

World space is right-handed with Z up. Layer placement flips 2D Y so that the
`top` view shows the same arrangement as the 2D renderer.

## Camera, projection and picking

`SpatialCamera` is an orbit camera (`target`, `yaw`, `pitch`, `distance`,
`projection`, `fovY`) and is independent of the 2D viewport. Orthographic
projection is the default because it keeps layer distances and heights
comparable; perspective is available as an option. `fitCamera`,
`orbitCamera`, `panCamera`, `zoomCamera` and `presetCamera` (`top`, `front`,
`side`, `isometric`) are pure functions.

`projectScene` produces the screen geometry used for both drawing and hit
testing, so what you see is exactly what can be picked. `pickSpatialNode`
returns the front-most node under a point together with its unchanged world
position and a world ray.

## Renderer

`createSpatialRenderer` draws with Canvas 2D: depth-sorted nodes, depth-faded
edges, layer planes with labels, a floor grid and drop lines for XYZ data, and
an axis legend with units. Labels avoid overlaps; the selected and hovered node
are always labeled. Frames are only drawn after a change; there is no automatic
rotation.

Input belongs to the renderer's canvas: drag orbits, Shift+drag or right-drag
pans, the wheel or a two-finger pinch zooms, click selects. Clicking again on
the same spot cycles through stacked nodes and announces "1 of 3 nodes at this
point" (`pickAll` returns all of them front to back). Pass
`wheel: 'with-modifier'` to leave page scrolling alone unless Ctrl/⌘ is held.

With the canvas focused, arrow keys orbit, Shift+arrows pan, `+`/`-` zoom,
`]`/`[` select the next or previous node in label order, `Enter` centers the
selection (`focusNode`), `Home` fits and `Escape` clears the selection. Tab
always leaves the canvas. Selection changes are announced in a polite live
region. Applications should still offer a list or 2D path to every node, as
the example does.

`setHighlight(ids)` dims everything except the given source ids, for example a
dependency set, and keeps them across scene updates.

## Saved views

```ts
import {
  applySpatialViewState,
  captureSpatialViewState,
  parseSpatialViewState,
  serializeSpatialViewState
} from '@graphspotlight/spatial'

const text = serializeSpatialViewState(captureSpatialViewState(view))
const parsed = parseSpatialViewState(text)
if (parsed.ok) applySpatialViewState(view, parsed.state)
else console.warn(parsed.message) // the current view is kept
```

A saved view holds the camera, projection, binding kind and selected id only;
no node data. It is versioned (`version: 1`), at most 2048 characters and safe
for a URL. Parsing never throws.

## 2D and 3D over one store

Create the 2D engine with `store` and the spatial source over the same store.
Mount the second view on first use and keep it mounted, hide the inactive one (`visibility: hidden` plus `inert`)
and drive one selection from your application state: each view keeps its own
camera when you switch. The example does exactly this.

## React

```tsx
import { SpatialGraphView } from '@graphspotlight/spatial/react'

;<SpatialGraphView
  graph={store}
  binding={binding}
  selectedId={selected}
  onSelectionChange={(node) => setSelected(node?.id ?? null)}
  highlight={dependents}
/>
```

The component mounts one renderer per store, is StrictMode-safe and cleans up
on unmount. `camera` can be controlled; `onRenderer` gives access to the
imperative API. React is an optional peer dependency.

## Export, fallback and lifecycle

`exportPng()` captures the current projection; `exportMetadata()` describes it
(projection, camera, units, counts, limitations) without node attributes.
Without a Canvas 2D context, or while the context is lost, the view shows or
announces a "use the list or 2D view" message, and selection keeps working.
Rendering pauses while the canvas is off-screen or the page is hidden.
`dispose()` removes the canvas, listeners, observers and any pending frame.
Rendering, orbiting and picking never write to the graph store.

`getCapabilities()` reports what the current view supports.

## Performance

`node scripts/spatial-measure.mjs` measures load, frame and pick latency,
lifecycle leaks, heap and bundle size with the demo. On a slow cloud profile
(software raster, no GPU) 3000 nodes draw in about 7 ms (median, DPR 2) and
picking takes under 1 ms; `@graphspotlight/spatial` is about 11 KB gzip. See ADR 0061
for the full table and budgets. These numbers are not a general promise.

## Not supported

Spatial views do not reproduce 2D routing, HTML node bodies or React node
cards, groups, edge bundling, editing or SVG/PDF export. Picking is node-only.
Canvas 2D is meant for hundreds to a few thousand nodes; a WebGL backend can be
added behind the same scene and camera contract.

See the [Spatial Graph example](/examples/) and ADR 0061 in the product
decisions.
