# Attach an app-owned flat MapLibre map

GEO-03/04 adds an optional facade/controller on top of the existing engine and
Canvas renderer. Use the provider-free `@graphora/adapter-maplibre` root for
WGS84 data diagnostics. Import `/maplibre` only for the browser presentation.

```ts
import { createMapLibreAdapter } from '@graphora/adapter-maplibre/maplibre'
interface LocationData {
  longitude?: number
  latitude?: number
}
const geo = createMapLibreAdapter<LocationData>({
  binding: {
    id: 'declared-locations',
    read: (node) =>
      node.data
        ? { longitude: node.data.longitude, latitude: node.data.latitude }
        : undefined
  }
})
const engine = createGraphEngine({ graph, renderer: geo.renderer })
const attachment = geo.attach(engine, appOwnedMap)
engine.mount(appOwnedOverlayHost)
```

The application supplies MapLibre 6.19.0, its CSS/worker configuration, map
instance, style/assets/provider and overlay host. Importing this package creates
none of them. The structural public host interface is tested against the native
class, including PointLike tuples and opaque subscription return values. No
private Map/engine member or second GraphStore is used.

The Vite companion explicitly supplies the provider's CSS and external worker
before constructing its app-owned map:

```ts
import { setWorkerUrl } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import 'maplibre-gl/dist/maplibre-gl.css'
setWorkerUrl(workerUrl)
```

That is the tested Vite recipe for the pinned provider. Other bundlers and
provider/CSP deployments need their own asset and worker configuration; GEO-08
retains those separate checks.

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
use schematic loops. Default single-world mode requires world copies disabled;
explicit `worldPolicy: 'nearest'` requires the application to enable MapLibre
world copies for compact dateline fit. See the package README for the contract.
There is no geographic clustering, jitter, routing or member-anchor inference.

Map movement does not alter source positions or engine camera center/zoom.
Actual host resize may update engine viewport dimensions through its public API.
Disabled mode renders current topology, preserving newer source edits rather
than restoring an old graph. A full saved/reversible map-mode workflow remains
GEO-06. Engine fit/worldToScreen/layout methods keep their topology meaning.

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
compatibility. Register layers through the facade; existing layer handles remain
app-owned. Optional renderer methods/frame objects remain receiver-correct and
missing capabilities stay absent. Active Geo exportImage/exportSvg reject with
geo-export-unsupported; overlay-only output is not advertised as a map export.

Default/hard source limits remain GEO-02's 20k/100k nodes and 100k/250k edges.
Visible input presentation limits are 5k/20k nodes, 20k/100k edges, 20k/100k labels
and 1Mi/8Mi identity units, with projected coordinates bounded to 1e9 CSS units.
At most 256 facade-tracked layers and 256 observers are retained. One current
input/presentation is kept, with no polling or adapter RAF chain. These are work
and allocation limits, not supported-size/FPS or native-memory claims.

The isolated companion uses an app-owned local graticule, no remote provider,
and includes per-ID diagnostics, explicit binding/filter updates, real native
camera controls, HTML details and lifecycle/context test probes. From its
[source workspace](https://github.com/kwitosse/graph-tool-research/tree/main/graph-library/spikes/geo-maplibre),
run pnpm dev and open `/controller.html`. The earlier `/` page remains GEO-01's
separate spike. Physical input/devices, full accessibility composition, provider/
CSP validation, complete product demos and independent performance gates remain
GEO-05/07/08/09/10; this slice does not close them.

## Compose native map input and source exploration

GEO-05 adds an explicit input extension on a completed geographic attachment:

```ts
import { attachGraphResultList } from '@graphora/interactions'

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
MapLibre's work. Graphora installs no second tap/pinch recognizer, graph drag,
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
is a topology preview, not GEO-06 saved/reversible mode persistence.

Place app-owned HTML forms outside the native canvas container when they need
normal page scrolling: MapLibre's own canvas-container touch-action CSS cannot
be undone by a child. A sibling overlay under `map.getContainer()` can share the
same CSS box while leaving its interactive panels outside that touch-action
ancestry. Use exclusive HTML layers, with a pass-through root and interactive
children. The shared layer stops necessary native mouse/touch, pointer, wheel and
keyboard propagation without preventing browser defaults. Keep visible details
below the map on narrow screens; missing-location details must not be hover-only.

The separate `/input.html` companion in the isolated MapLibre workspace runs
Vanilla by default and actual React StrictMode with `?framework=react`. It contains
search, source result buttons, independent keyboard focus, controlled rejection,
HTML forms and visible zoom/reset/return controls. Run `pnpm test:input` in that
workspace for its dedicated emulated-touch/keyboard cases. Automation is not a
physical device, screen-reader, native memory or performance acceptance; those
remain explicit external gates.

## Save and restore geographic mode

Use `geo.attachSavedMode` after attaching the app-owned map. Its presentation
codec plugs into the existing Engine SavedView history:

```ts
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

Import `createSavedViewHistory` from `@graphora/engine`. Capture Geo only after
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
omitted, unsupported world layers remain rejected, and active-Geo image export
still rejects rather than silently exporting an incomplete map composition.
See the [execution evidence](../evidence/maplibre-saved-mode-2026-11-18/README.md)
for source checks, original failures and the final four-case browser run.

For app-owned styles/tiles/glyphs/sprites, local deterministic assets, visible
attribution, partial/offline recovery and production ESM/CSS/worker/CSP/subpath
hosting, see the [provider integration recipe](./maplibre-providers.md).
