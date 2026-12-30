# @graphspotlight/adapter-maplibre

Optional geographic data and flat presentation boundary for GraphSpotlight. The root
entrypoint resolves explicit WGS84 anchors without importing MapLibre or DOM
types. The separate `/maplibre` subpath provides a scoped renderer facade and
explicit geographic controller. Core/Engine/React gain no map dependency.

For Leaflet, import `createLeafletAdapter` from
`@graphspotlight/adapter-maplibre/leaflet`. For Mapbox, deck.gl or another flat web
map, import `createMapAdapter` from `@graphspotlight/adapter-maplibre/map` and
describe the map with a small `MapHost` object. The
[guide to other maps](../../docs/guides/other-maps.md) has an example for each.

**Stability:** optional package outside the six core packages. The API can still
change during the public alpha.

```ts
import { createGraphStore } from '@graphspotlight/core'
import { resolveGeoAnchors } from '@graphspotlight/adapter-maplibre'

const store = createGraphStore<{
  longitude?: number
  latitude?: number
}>({
  nodes: [
    { id: 'origin', data: { longitude: 0, latitude: 0 } },
    { id: 'logical-neighbor' },
    { id: 'north-pole', data: { longitude: 0, latitude: 90 } }
  ]
})
const source = store.snapshot()
const anchors = resolveGeoAnchors(
  source,
  {
    id: 'business-location-v1',
    read: (node) => node.data
  },
  {
    isCurrent: () => store.getVersion() === source.version
  }
)
// valid, missing, unsupported-projection — never three nodes at 0/0.
console.log(anchors.nodes.map((node) => node.status))
```

Bindings explicitly return named own data properties `longitude` and `latitude`
in WGS84 decimal degrees. MapLibre receives longitude first. There is no field
inference, axis-swap heuristic, coercion, wrap, rounding or polar clamping.
Missing/null anchors or coordinates are missing; malformed, nonfinite and WGS84
out-of-range values are invalid. WGS84-valid locations outside Web-Mercator's
latitude domain are unsupported-projection, preserving their actual geographic
values. Coordinate getters are rejected without evaluation. Thrown mapper
errors become fixed diagnostic reasons without retaining private error objects.

`nodes` contains every source ID/key with its outcome for an accessible companion
list. `eligibleEdgeKeys` contains original edges with two valid anchors, including
self-loops and parallel IDs. Nothing is removed from the source, topology
positions or selection. The result contains frozen detached scalars and retains
no source snapshot, opaque data or binding function. Geographic routes and synthetic group anchors require separate contracts;
the scoped presentation below defines dateline and world policies.

Diagnostic samples alone may truncate explicitly; totals and node outcomes remain
complete. Work limits reject the whole result. Defaults/hard ceilings: 20k/100k
nodes, 100k/250k edges, 100/1000 diagnostic samples, 1Mi/8Mi identity code units,
4096 per identity. GeoAnchorError.kind distinguishes options/input/limit/stale.

Source changes need a fresh resolve. Later controllers must include source/view/
binding generations in isCurrent; a failing guard aborts before publication.
Opaque in-place data changes need explicit refresh. This helper owns no
subscription, timer, cache, DOM, worker or map. Node import needs no MapLibre,
provider account, network or GPU.

## Scoped flat presentation

```ts
import { createGraphEngine } from '@graphspotlight/engine'
import { createMapLibreAdapter } from '@graphspotlight/adapter-maplibre/maplibre'
const geo = createMapLibreAdapter({ binding })
const engine = createGraphEngine({ graph, renderer: geo.renderer })
const attachment = geo.attach(engine, appOwnedMap)
engine.mount(appOwnedOverlayHost)
// Idempotent scoped controls; the application keeps owning its map.
attachment.disable()
attachment.enable()
attachment.dispose()
engine.destroy()
geo.dispose()
```

The map must be exactly 6.19.0, north-up Mercator, pitch/bearing/roll 0, without
terrain. `worldPolicy` follows `renderWorldCopies` of the map at the time of `attach`.
Unsupported capabilities hide the owned overlay, say why in the console and
invalidate picks without rewriting the host state. The source and its topology
camera stay canonical; only real host resizing updates ordinary engine viewport
dimensions. Projected body/marker/label sizes are CSS pixels, with shared DPR.

GEO-07 relationships use straight projected Mercator geometry, with an eastward
180° direction tie and deterministic seam cuts. These are schematic business
relationships, not roads or geodesics. Both rendered cut pieces recover the
original edge ID/key when picked; self-loops and coincident relationships use
schematic loops. Parallel paths can overlap: expose each original ID in an
app-owned source list, as the relationships fixture does for three coincident
nodes. No presentation offset changes anchors or source positions.

A map with `renderWorldCopies:true`, the default of MapLibre, gets
`worldPolicy:'nearest'` and with it a compact dateline fit. The adapter never
changes the host setting. It projects anchors into the world nearest the camera, so bounds
`{west:179,east:-179,south:-1,north:2}` fit around180 with a short179→181 line.
Single-world mode rejects those crossing bounds without moving the
camera. Presentation edge limits count emitted segments; identity limits also
count additional segment/cut keys. First segments reuse original keys without
a second identity charge. A crossing edge consumes two segment slots. Both modes reject spans>=180; a whole-world fit is not inferred.
Nearest mode permits normal panning across180, bounded to absolute camera
longitude1e6. `unprojectGeo` returns canonical longitude, while picked source
anchors/endpoints preserve original coordinates. Saved-mode v1 captures a
canonical equivalent camera; native event/work guards still detect actual
whole-world movements. Restoring may choose the canonical equivalent world.

The root declaration/runtime graph stays provider-free. Public root consumers
are checked with NodeNext, ES2022 plus Node types, skipLibCheck false and no
resolvable MapLibre package. Node types satisfy existing Core AbortSignal types;
this is not a promise of ECMAScript-only declarations. The provider subpath uses
DOM types and a minimal structural public Map interface, with actual native 6.19
assignability checks. It imports no MapLibre class and creates no map at import
or factory construction. Its Node import/default factory is checked with a
MapLibre import blocker and no browser globals.

An exact optional MapLibre peer records the tested host. Optional does not mean
every package manager omits resolution/install: pnpm workspace validation resolves
the peer and its external closure. Anchor-only users do not require provider
types at compilation; ordinary foundation-package consumers remain independent.

`projectGeo`, `unprojectGeo`, `pickGeo`, `fitGeoBounds` and `focusGeo` explicitly
separate named longitude/latitude from presentation screen coordinates.
`getState`/`subscribe` expose detached anchor outcomes and bounded omission/revision
diagnostics. A projection change invalidates old hits even if source version
stays the same. Generic worldPoint is presentation CSS here, never geographic.

One triggerRepaint request per mounted activation/remount obtains the initial
actual host frame. No request comes from render/idle callbacks or ordinary graph
updates. Current valid style plus an actual render after context restoration is
required; recovery does not assume a new style.load for an intact style.
Cleanup removes owned listeners/DOM/observers and never calls map.remove.

Disabled mode paints current topology; no historical source rollback. Existing
topology routes/curves/layout label centers suspend Geo. Synthetic items are
explicitly omitted with reasons;
no arbitrary group anchor is inferred. Layers must be explicitly authorized for
presentation CSS coordinates through geoLayerIds, or say `fitsMaps: true` themselves.
While a layer draws, `projectGeo` answers for the picture being drawn. Missing optional renderer
capabilities remain missing, and dynamic functions preserve their real receivers.
Active Geo graph-only image/SVG export rejects (a graph-only image is not a map
export). Use `exportComposite()` for map+graph images (see below).

`edgeRoute: (edge) => edge.data?.way` draws an edge along a list of
`[longitude, latitude]` pairs. `getState().routeIssues` names routes with mistakes,
and `presentationLimits.maxRoutePoints` (1M, at most 5M) limits all points
together. See [Edges along their real route](../../docs/guides/other-maps.md#edges-along-their-real-route).

See the [integration guide](../../docs/guides/maplibre-overlay.md) and the
[geographic example workspace](../../examples/geo-maplibre/README.md).
After building the package, run
`pnpm --filter @graphspotlight/adapter-maplibre check:consumer` to verify the
isolated root and provider entry points.

## Optional geographic clustering

`createMapLibreAdapter({ clustering: { radiusPx?, minPoints?, spiderfyMax? } })`
or `geo.setClustering(options | null)` groups anchors that are closer than
`radiusPx` CSS pixels (default 40) into presentation-only markers labelled
"N locations". It is off by default and never changes source nodes, anchors,
topology positions, selection or the camera.

- Greedy grouping runs in stable internal key order. It uses the same flat map
  projection and world copies as the node markers, with distances normalized
  to a zoom quantized in 0.5 steps with a ±0.35 hysteresis band. Panning across
  a world-copy boundary can change membership. Ordinary camera movement within
  the same set of drawn copies preserves membership at a fixed cluster zoom.
- `getState().clusters` reports the ordered original `members` and `memberKeys`,
  count, bounds and synthetic anchor. The ID is based on the first member key
  in that order and disambiguated from source keys. The anchor is the mean of
  the drawn Mercator positions, including when they form a group over the
  dateline.
- Edges inside one cluster are omitted (`cluster-internal`); several edges
  between the same pair of endpoints after clustering are drawn once and the
  rest omitted (`cluster-aggregate`). Edge picks still report the original edge.
- Member selection/highlight is lifted onto the marker. `pickGeo` on a marker
  returns `cluster` with a canvas hit; native input fits the members by default
  (`fitGeoCluster`), or calls `onClusterClick` instead. Apps should also offer a
  list of clusters as the keyboard path. The optional `attachGeoClusterList`
  presenter opens members in pages of twelve, supports map clicks via
  `onClusterClick` and returns an original ID on selection. Dispose it before
  retiring its input and adapter. See the integration guide for the recipe.
- Clusters that cannot split by zooming (identical locations, or the host's
  maximum zoom) with at most `spiderfyMax` members (default 12) are fanned out
  around a small marker at their true location. The offset is presentation
  only; picks report the original node and its unchanged anchor.
- This is geographic proximity clustering, not attribute grouping; use grouped
  views for that.

## Composite map export

`geo.exportComposite(options?)` resolves one PNG containing the app-owned map
frame, the GraphSpotlight overlay of the same presentation revision and an
attribution strip. `geo.getCompositeExportCapability()` says whether it can run
now (`available`) or why not (`disabled`, `not-ready`, `context-lost`,
`missing-tiles`, `disposed`).

- The map is never recreated and its camera is never changed. The WebGL buffer
  is copied inside the host `render` event, so `preserveDrawingBuffer` is not
  required. A capture that reads an empty buffer fails (`geo-export-map-blank`).
- It waits until the style and tiles are loaded, the map is not moving and the
  overlay is current, bounded by `timeoutMs` (default 10s, `geo-export-timeout`).
- The active adapter tracks native tile and source errors reported by the
  map. Tile errors block export (`geo-export-missing-tiles`) until the tile or
  style reloads. A source error without a tile, such as a failed image request,
  blocks export (`geo-export-map-error`). To recover, correct the source and
  reload the full style with `map.setStyle(style, { diff: false })` while the
  adapter is active. Source-data events can represent a coordinate change and
  leave the block in place. Attach before the map loads its assets to observe
  failures, or reload the full style after attaching if the previous load
  failed. Other map errors during capture also fail with `geo-export-map-error`.
  Unsafe overlay images fail through the renderer's bitmap rules
  (`geo-export-overlay-failed`).
- To require source evidence from before attachment, supply
  `getCompositeSourceReadiness(map)` when creating the adapter. Read the
  app-owned evidence for that exact map and current style synchronously.
  `ready` permits the usual frame checks, `failed` rejects with
  `geo-export-map-error`, and missing or unavailable evidence rejects with
  `geo-export-source-readiness-unknown`. The adapter checks at request and
  capture time. Omitting the option keeps the attachment-time behavior.
- `attribution` lines are drawn bottom-right. Omitted, they come from the
  style's source `attribution` strings; if the style declares none the export
  fails (`geo-export-attribution-missing`). Pass `[]` to declare none needed.
  `additionalAttribution` appends application lines (data or library credits)
  after the style's lines instead of replacing them; it still requires style
  attribution and cannot be combined with `attribution`.
- Output size equals the map canvas backing store (CSS size × map pixel ratio),
  limited by `maxDimension` (8192) and `maxPixels` (32,000,000).
- HTML overlay layers cannot be rasterized; they are listed in
  `omittedLayerIds`. Context loss, disable, disposal and `signal` aborts reject
  pending captures. No SVG map raster fallback exists.

## Native map input

After attaching, `geo.attachInput({ surface, callbacks?, selection? })` composes
native MapLibre events with the same projected picking geometry. The app-owned
overlay surface declares `pointer-events:none`; MapLibre alone owns pan, wheel,
pinch and native handler configuration. No geographic source dragging is enabled.
One input handle per attachment exposes enable/disable/dispose, explicit
source-target activation, separate logical focus and bounded `getResults` for the
existing native/React result presenters. Controlled selection emits proposals.
Original numeric/empty IDs and node/edge namespaces are preserved.
Own unchanged hover/focus/selection invalidation can cross one guarded public
render barrier before a native pick; foreign geometry/map/source changes retire
that permission. Normal implicit touch capture release after pointerup is not
treated as cancellation. No RAF, repaint loop or gesture recognizer is added.

Use the [input integration recipe](../../docs/guides/maplibre-overlay.md#compose-native-map-input-and-source-exploration)
and actual `/input.html` Vanilla/React companion. Keep keyboard/form ownership
separate from the map's native canvas. Browser emulation does not certify physical
touch devices or screen readers. The bounded saved-mode bridge below is optional.

## Portable geographic checkpoints

The root exports `parseGeoSavedState`, `parseGeoSavedCamera`, `GeoSavedState`
and `GeoSavedCamera` without Engine/DOM/MapLibre declaration dependencies.
Records contain only validated geographic camera numbers and opaque application
scope/provider/style/binding IDs. They do not contain graph data, maps, styles,
provider resources or credentials. Native zoom0/negative zoom is distinct from
GraphSpotlight's topology scale. Unknown versions/fields and invalid or oversized new
JSON payloads fail admission; no new global limit applies to legacy SavedView.

After a completed attachment, the optional live `geo.attachSavedMode(options)`
creates one Engine-scoped bridge. Pass its `codec` to the existing SavedView
history; there is no second history or automatic per-frame recording:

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
its current published frame is ready. The attached app-owned map must actually
provide public stop/jumpTo capabilities; omitted optional capabilities are
unsupported. Scope/provider/style/binding IDs must match the current bridge;
switch providers explicitly outside this synchronous restore, then retry.
Topology toggles display current canonical positions/camera, including newer app
edits. Legacy records disable Geo without a native camera call. Explicit restore
retains the normal position/configuration/interaction/camera phases and applies
the separate native camera last. Partial publications and reentrant supersession
are reported honestly; an already published source/camera update is not undone.

`mode.resetGeo()` explicitly uses the supplied initial camera. Fit/focus keep
their existing Geo methods. `captureWorkGuard()` returns only a shared-epoch
AbortSignal and an `isCurrent()` check: application loaders/external layouts must
check immediately before publishing, including after await. Unchecked direct
Store writes remain authoritative. Guards retain scalar/weak identity tokens,
not graph/view snapshots, and remain safely false after bridge disposal.
Optional `motion:true` uses existing Engine motion ownership during native map
movement. Dispose releases only owned resources and never removes the Map.
Synthetic/group omissions, world-layer admission and active-Geo export
restrictions remain unchanged; no group centroid is added.
