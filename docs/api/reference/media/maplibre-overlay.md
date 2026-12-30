---
title: Draw a Network Graph on a MapLibre Map
description: Place nodes by longitude and latitude on a MapLibre map your app owns, open location groups and export the map with its graph.
---

# Draw a graph on MapLibre

Draw your graph on a flat MapLibre map that your app creates and owns. Use this
when nodes have longitude and latitude.

```bash
npm install @graphspotlight/engine @graphspotlight/adapter-maplibre maplibre-gl@6.19.0
```

This page shows two offices on the demo map of MapLibre. The page needs an element
`<div id="map" style="height: 480px"></div>`:

```ts
import { Map, setWorkerUrl } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import 'maplibre-gl/dist/maplibre-gl.css'
import { createGraphEngine } from '@graphspotlight/engine'
import { createMapLibreAdapter } from '@graphspotlight/adapter-maplibre/maplibre'

interface Office {
  longitude: number
  latitude: number
}

// This is how Vite finds the worker of MapLibre.
setWorkerUrl(workerUrl)
const map = new Map({
  container: 'map',
  style: 'https://demotiles.maplibre.org/style.json',
  center: [6, 51],
  zoom: 4,
  // The graph shows on a flat map with north on top.
  dragRotate: false,
  pitchWithRotate: false,
  touchPitch: false
})
map.touchZoomRotate.disableRotation()
map.keyboard.disableRotation()

// The graph lies above the map. Clicks go through to the map.
const overlay = document.createElement('div')
overlay.style.cssText = 'position:absolute;inset:0;pointer-events:none'
map.getContainer().append(overlay)

const geo = createMapLibreAdapter<Office>({
  binding: { id: 'offices', read: (node) => node.data }
})
const engine = createGraphEngine<Office>({
  renderer: geo.renderer,
  graph: {
    nodes: [
      {
        id: 'hamburg',
        label: 'Hamburg',
        data: { longitude: 10, latitude: 53.55 }
      },
      {
        id: 'paris',
        label: 'Paris',
        data: { longitude: 2.35, latitude: 48.86 }
      }
    ],
    edges: [{ id: 'line', source: 'hamburg', target: 'paris' }]
  }
})
geo.attach(engine, map)
engine.mount(overlay)

geo.attachInput({
  surface: overlay,
  callbacks: () => ({
    onNodeClick: ({ nodeId }) => console.log('Selected', nodeId)
  })
})
```

When you remove the map, call `engine.destroy()` and `geo.dispose()` first.

If the map shows but the graph does not, look into the console. The adapter hides the
graph on a map that is tilted, rotated or a globe, and says so there.
`geo.getState().reason` has the same reason as a short code.

## What the adapter needs from the map

The adapter works with MapLibre 6.19.0. Your app creates the map and owns its style,
tiles and CSS. Other bundlers than Vite need their own way to pass the worker URL.
For data checks without a map, import `@graphspotlight/adapter-maplibre`. It needs
no MapLibre.

Place an untransformed overlay over the map canvas content box. Normal page
offsets are supported; transformed/scaled/misaligned surfaces suspend explicitly.
Pass native map event.point values to pickGeo without multiplying by DPR. A
custom renderer factory receives pixelRatio(); use it for the backing store.
The default Canvas renderer already does this. Clamped/mismatched native ratios
are unsupported rather than treated as exact parity.

Only literal flat Mercator, zero pitch/bearing/roll, no terrain and
a finite bounded camera are admitted. Resolved node bodies, markers and multiline
labels keep CSS sizes. Measured rectangles and authorized HTML details reuse
normal Canvas geometry. Topology routes/curves/layout label centers suspend
without deleting canonical artifacts. Synthetic groups and aggregate/virtual
edges remain omitted with reasons. Dateline relationships are cut at the world seam and self/coincident relationships
use schematic loops. The graph follows `renderWorldCopies` of the map. With world copies, the
default of MapLibre, lines across the date line take the short way. Set
`worldPolicy` only to insist on one of the two. See the package README for the contract.
An edge follows its real route when `edgeRoute` returns its coordinates, see
[Edges along their real route](other-maps.md#edges-along-their-real-route). The
adapter draws the route that you pass and does not search for one. Member-anchor
inference is outside this adapter. The
optional location groups below use the same flat map projection.

Map movement does not alter source positions or engine camera center/zoom.
Actual host resize may update engine viewport dimensions through its public API.
Disabled mode renders current topology, preserving newer source edits rather
than restoring an old graph. For a saved and reversible map mode, see
[Save and restore geographic mode](#save-and-restore-geographic-mode). Engine fit/worldToScreen/layout methods keep their topology meaning.

Use the explicit methods for geographic actions:

- projectGeo/unprojectGeo exchange named coordinates and CSS screen points.
- pickGeo returns the normal original/provenance hit, pointer lngLat, optional
  node anchor/edge endpoints and a coherent presentation revision. Generic
  worldPoint is CSS presentation geometry, not longitude/latitude.
- fitGeoBounds accepts west/south/east/north, finite padding/maxZoom/duration;
  focusGeo accepts named coordinates or a visible valid original node ID.
  Dateline/reversed bounds and unavailable targets reject before camera calls.
  Defaults use duration 0; there is no automatic fit after attach or resize.

getState and subscribe expose per-ID valid/missing/invalid/unsupported anchor
outcomes and omission totals. Keep a reachable companion for source items that
cannot be drawn. Source selection still includes them. Binding/source changes
refresh anchors; opaque in-place data mutations need explicit refresh. Source
callbacks are cached across map frames, not replayed for picking.

One finite triggerRepaint call per mounted activation establishes the initial
real map frame; flags/generation guards precede that call. Ordinary graph updates,
render and idle do not request map repaints. Camera changes invalidate old picks
immediately. A later engine input can reuse an already committed host frame.
Context restoration requires a valid current style and real subsequent render;
the adapter does not wait forever for an intact style to emit style.load again.

Attachment controls use normal extension enable/disable/dispose semantics. App
map removal unmounts the bound engine surface; disposing Geo never removes the
map or foreign controls/listeners. Layer IDs explicitly declare presentation-CSS
compatibility. A layer with `fitsMaps: true`, such as edge badges and event rings,
needs no entry there. Register layers through the facade; existing layer handles remain
app-owned. Optional renderer methods/frame objects remain receiver-correct and
missing capabilities stay absent.

Default/hard source limits are 20k/100k nodes and 100k/250k edges.
Visible input presentation limits are 5k/20k nodes, 20k/100k edges, 20k/100k labels
1M/5M route points and 1Mi/8Mi identity units, with projected coordinates bounded to 1e9 CSS units.
At most 256 facade-tracked layers and 256 observers are retained. One current
input/presentation is kept, with no polling or adapter RAF chain. These are work
and allocation limits, not supported-size/FPS or native-memory claims.

For an example in this checkout, the [geographic infrastructure guide](geographic-infrastructure.md)
covers the Vanilla and React apps, including fallback and local verification.
The standalone SDK includes those examples and their test workspace.

## Export a map with its graph

With geographic mode active, call `geo.getCompositeExportCapability()` to
decide whether to enable export and explain any unavailable state. Call
`geo.exportComposite()` to capture the current basemap and graph overlay
with attribution in one PNG. The capture leaves the host camera, selection and
source data in place. Try **Export map image (PNG)** in the
[geographic infrastructure example](geographic-infrastructure.md).

By default, the export uses the active map style's source attribution. Pass
`additionalAttribution` to append application or dataset credits. The adapter
waits for a current frame with the required tiles and returns an error if it
cannot capture one within the timeout. HTML overlay layers are reported in
`omittedLayerIds`. The renderer's `exportImage()` and `exportSvg()` methods
still reject with `geo-export-unsupported` in active geographic mode.

### Require source evidence from before attachment

MapLibre can report that a source is loaded after its request failed. An
adapter attached afterward cannot recover that earlier event. If the host
loads a style before attaching Geo, it can supply a synchronous
`getCompositeSourceReadiness(map)` when creating the adapter. Return
`ready` only with evidence for that exact map and active style. A known
failure yields `geo-export-map-error`. Missing evidence, including a thrown
check, yields `geo-export-source-readiness-unknown`. Omitting the callback
keeps the existing behavior.

Create the MapLibre map without a style. Register the app's observers before
the first `setStyle` call, and use that same monitored path for each full style
replacement. This example records native source errors. Include any other
asset checks your basemap requires before reporting readiness.

```ts
import type { StyleSpecification } from 'maplibre-gl'
import {
  createMapLibreAdapter,
  type GeoCompositeSourceReadiness
} from '@graphspotlight/adapter-maplibre/maplibre'

let readiness: GeoCompositeSourceReadiness = 'unknown'
let sawStyleLoad = false
const onError = (event: object) => {
  if ('sourceId' in event && typeof event.sourceId === 'string')
    readiness = 'failed'
}
const onStyleLoad = () => {
  sawStyleLoad = true
}
const onIdle = () => {
  if (sawStyleLoad && readiness === 'unknown') readiness = 'ready'
}
map.on('error', onError)
map.on('style.load', onStyleLoad)
map.on('idle', onIdle)

function loadObservedStyle(style: StyleSpecification) {
  readiness = 'unknown'
  sawStyleLoad = false
  map.setStyle(style, { diff: false })
}
function stopObservingSources() {
  map.off('error', onError)
  map.off('style.load', onStyleLoad)
  map.off('idle', onIdle)
  readiness = 'unknown'
}
const geo = createMapLibreAdapter<Office>({
  binding,
  getCompositeSourceReadiness: (host) => (host === map ? readiness : 'unknown')
})
```

After a failure or when observing an already-started map with unknown history,
call `loadObservedStyle` with the corrected style. Export becomes available
after the full replacement loads and reaches idle without a source error and
the graph has a current frame. Moving the image or receiving a source-data
event leaves a known failure blocked. Call `stopObservingSources` when the
host no longer owns this export flow.

## Open location groups and choose a source location

Set `clustering: { radiusPx: 40 }` when creating the adapter or use
`geo.setClustering({ radiusPx: 40 })` on an existing attachment. Pair the
cluster marker with a native list outside the map canvas. Use
`onClusterClick` to open the list from the marker and the list's buttons to
reach every original member with a keyboard. Applications can reserve camera
movement for a separate explicit `fitGeoCluster` action.

```ts
import { attachGeoClusterList } from '@graphspotlight/adapter-maplibre/maplibre'

const input = geo.attachInput({
  surface: overlayHost,
  callbacks: () => ({
    onClusterClick: ({ cluster }) => groups.open(cluster)
  })
})
const groups = attachGeoClusterList(groupsHost, {
  adapter: geo,
  onSelect: (nodeId) =>
    input.activate({ type: 'node', nodeId }, { origin: 'companion' })
})

// Dispose the list before retiring the input and adapter.
groups.dispose()
input.dispose()
```

Each cluster reports its original IDs in stable key order. Groups use the
current view's visible source provenance. When the view changes the members of
an open group, open the updated group to see its current choices. The list
pages groups and members twelve at a time, including groups too large to fan
out. It retains keyboard focus across transient frames and rejects a click
while the presentation is waiting. Opening a group changes focus in the list.
Choosing a member uses the same source selection intent as other companion
controls. Use the source graph to look up that member's original relationships.

If state observers exhaust the synchronous notification budget, the adapter
publishes `error` with reason `observer-notification-budget` and releases its
geographic scope. Correct or remove the observer that keeps triggering updates,
then call `geo.refresh()` to resume.

At the dateline, grouping uses the world copies drawn by the adapter. With
`worldPolicy: 'nearest'`, +178.3° and −178.3° are close together around 180°.
Around Greenwich their drawn copies are on opposite sides of the map. The
single-world policy uses its fixed world seam. The radius is measured
at a quantized zoom with hysteresis, so small zoom changes around a step
boundary preserve membership.

The Storybook location-group variations contain a copyable local Mercator
fixture. The interaction variation includes 15 exactly coincident docks, a
pair straddling the dateline and a separate relay. The measurement variation
uses 1,024 locations and 1,024 edges arranged as 64 groups of 16. It measures
25 synchronous updates alternating between zooms 3 and 3.1 and map centers
180° and 180.2° in a 720 × 360 CSS-pixel Canvas at DPR 1. The elapsed time
includes local background drawing, GraphSpotlight projection and Canvas
submission, and cluster list publication. It does not measure GPU compositing,
tile loading, or general frame rates.

## Compose native map input and source exploration

An explicit input extension is available on a completed geographic attachment:

```ts
import { attachGraphResultList } from '@graphspotlight/interactions'

// App-owned CSS. Keep the overlay pass-through even when input is disabled.
overlayHost.style.pointerEvents = 'none'
const input = geo.attachInput({
  surface: overlayHost,
  callbacks: () => ({
    onNodeClick: ({ nodeId, geo }) => inspectPointer(nodeId, geo),
    onSelectionChange: (selection) => showSelection(selection),
    onActivate: (target) => showSourceDetails(target)
  })
})
const list = attachGraphResultList(resultsHost, {
  label: 'Source services',
  onActivate: (target) => input.activate(target, { origin: 'companion' })
})
list.update(input.getResults({ query: searchText }))
// On teardown, dispose the presenter and input before their application hosts.
list.dispose()
input.dispose()
```

There is one input owner per attachment. The extension uses native MapLibre click
and hover events with `geo.pickGeo`; native pan, wheel, pinch and inertia remain
MapLibre's work. GraphSpotlight installs no second tap/pinch recognizer, graph drag,
pointer capture or touch-action/map-handler settings. Configure north-up native
rotation policy in the application. The topology source/camera stay unchanged.
An invalidated geographic frame is unavailable, not a background click that
clears selection. Programmatic/list activation never fabricates a native click.
An unchanged own interaction invalidation can request one synchronous public
render before the next native pick, outside an engine frame. Public geometry/
style/measurement inputs and source/view/map/attachment/intent ownership must
still match, and the new painted revision is validated again. Foreign changes
never gain this permission, and unchanged hover performs no extra write/frame.
This is not a repaint loop or a queue of stale clicks. Normal implicit touch
capture release after pointerup is distinguished from unexpected active loss;
the helper acquires no capture itself.

Pointer callback fields match ordinary Graph callbacks: original ID/data, label
metadata, native MouseEvent and CSS points. The optional `geo` field carries the
explicit geographic context/revision. Its viewport is the identity CSS
presentation viewport, not the engine topology camera. Selection callbacks occur
after pointer click callbacks. Own style invalidation does not suppress the
notification for an accepted write; newer source/view/attachment/input work wins
over remaining old work, and no applied selection is described as rolled back.

`input.focus(target)` changes logical focus without selecting or moving the map.
It requires a visible original owner and reconciles its own focus when that owner
is filtered/removed. Source selection and foreign focus are independent.
Explicitly call `geo.focusGeo`/`fitGeoBounds` only for available geographic
targets. Missing/invalid/unsupported/filtered source rows remain inspectable and
selectable through `getResults`; geographic availability is not row availability.
Do not assign fake coordinates to make a source service reachable.

`getResults` reuses `searchGraph` and returns `GraphResultListState` for the existing
native/React presenters. Refresh after source/view/binding or query changes; one
source/view/anchor/query/text-reader configuration is cached. Default/hard limits
are 5k/20k source candidates, 200/1000 output rows, 256/1024 query units,
256/4096 label units and 1Mi/8Mi total text units. Candidate overflow is an explicit
unavailable result; a row slice reports its total and asks for a narrower query.
Custom nodeText/edgeText readers must return bounded plain text and stay pure;
arbitrary domain objects are not recursively searched. Interaction publication
also caps selected/highlighted arrays at 100k IDs and 8Mi identity units.

For controlled selection, supply `selection: () => currentSelection` and an
`onSelectionChange` callback. Input emits a proposal without writing selection;
the application accepts or rejects it. Numeric aliases normalize to canonical
source IDs, with empty IDs and separate node/edge namespaces preserved. In React,
use the existing `Graph` with `interactive={false}`, controlled `selection`, a
fresh Geo renderer factory and `onReady(...getEngine())`. Bind the same callback
functions to Graph and `attachInput`, using refs for current values; use
`GraphResultList` for the companion. No private Graph controller is called.

Keep map keyboard navigation on the native canvas. Scope optional graph shortcuts
to a separate companion command region, using the existing keyboard matcher and
composed-path editable detection. Tab leaves normally; native buttons provide
selection, explicit Fit/Focus, zoom, reset and return alternatives. Returning here
is a topology preview, not saved or reversible mode persistence.

Place app-owned HTML forms outside the native canvas container when they need
normal page scrolling: MapLibre's own canvas-container touch-action CSS cannot
be undone by a child. A sibling overlay under `map.getContainer()` can share the
same CSS box while leaving its interactive panels outside that touch-action
ancestry. Use exclusive HTML layers, with a pass-through root and interactive
children. The shared layer stops necessary native mouse/touch, pointer, wheel and
keyboard propagation without preventing browser defaults. Keep visible details
below the map on narrow screens; missing-location details must not be hover-only.

Use the [geographic infrastructure examples](geographic-infrastructure.md)
to try selection in Vanilla and React. The adapter's input behavior is covered
by `pnpm test tests/geo-maplibre.test.ts`. Validate keyboard and touch behavior
with your own controls and supported devices.

## Save and restore geographic mode

Use `geo.attachSavedMode` after attaching the app-owned map. Its presentation
codec plugs into the existing Engine SavedView history:

```ts
import { createSavedViewHistory } from '@graphspotlight/engine'

const mode = geo.attachSavedMode({
  sourceScopeId: 'services',
  providerId: 'company-map',
  styleId: 'day',
  bindingId: 'service-locations',
  initialCamera: {
    center: { longitude: 7, latitude: 50 },
    zoom: 4,
    padding: { top: 0, right: 0, bottom: 0, left: 0 }
  }
})
const history = createSavedViewHistory(engine, {
  presentationCodec: mode.codec
})
history.record()
mode.setMode('topology')
history.record()
history.back()
```

Import `createSavedViewHistory` from `@graphspotlight/engine`. Capture Geo only after
its current frame is ready. The map must provide public `stop` and `jumpTo`.
Use opaque application identifiers; saved records contain validated geographic
numbers and identifiers, never provider instances, style documents or tokens.
The adapter root exports portable DTO parsers without Engine, DOM or MapLibre
declaration dependencies; live integration remains under `/maplibre`.

Mode toggles show the current topology positions and camera, preserving edits
made since the last toggle. An explicit SavedView restore uses the existing
configuration, positions, interaction and topology-camera phases, then restores
the native camera. Legacy SavedViews disable Geo without a native camera call.
Provider, style, binding and source-scope mismatches fail preflight; switching
providers is an explicit application operation. Already published writes are not
rolled back after reentrant supersession. Missing source IDs follow the existing
SavedView policy. Disposing the bridge releases its ownership, never the Map.

For asynchronous application loaders, capture `mode.captureWorkGuard()` before
starting work and check `guard.isCurrent()` immediately before publishing,
including after every await. Its signal supports cooperative cancellation;
unchecked direct Store writes remain authoritative. No second history or loader
is installed. Optional `motion: true` uses existing Engine motion ownership.

The isolated companion `/input.html?saved=1` and
`/input.html?saved=1&framework=react` share this workflow, with explicit recording,
history navigation, legacy restore and guarded reload controls. This is not a
deployed gallery or physical-device acceptance. Synthetic group anchors remain
omitted and unsupported world layers remain rejected.
See the execution evidence
for source checks, original failures and the final four-case browser run.

For app-owned styles/tiles/glyphs/sprites, local deterministic assets, visible
attribution, partial/offline recovery and production ESM/CSS/worker/CSP/subpath
hosting, see the [provider integration recipe](./maplibre-providers.md).
