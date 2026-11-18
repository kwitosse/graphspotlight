# @graphora/adapter-maplibre

Optional geographic data and flat presentation boundary for Graphora. The root
entrypoint resolves explicit WGS84 anchors without importing MapLibre or DOM
types. The separate `/maplibre` subpath provides a scoped renderer facade and
explicit geographic controller. Core/Engine/React gain no map dependency.

```ts
import { createGraphStore } from '@graphora/core'
import { resolveGeoAnchors } from '@graphora/adapter-maplibre'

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
import { createMapLibreAdapter } from '@graphora/adapter-maplibre/maplibre'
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
terrain. Default `worldPolicy:'single'` requires world copies disabled. Unsupported capabilities hide the owned overlay and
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

For compact dateline fit, explicitly create the adapter with
`worldPolicy:'nearest'` and the app-owned MapLibre map with
`renderWorldCopies:true`. The adapter never changes the host setting. It
projects anchors into the world nearest the camera, so bounds
`{west:179,east:-179,south:-1,north:2}` fit around180 with a short179→181 line.
Default single-world mode rejects those crossing bounds without moving the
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
presentation CSS coordinates through geoLayerIds. Missing optional renderer
capabilities remain missing, and dynamic functions preserve their real receivers.
Active Geo image/SVG export rejects; no composite-map export is claimed.

See the [integration guide](../../docs/guides/maplibre-overlay.md),
[accepted contract](https://github.com/kwitosse/graph-tool-research/blob/main/product/specs/maplibre-lifecycle-projection.md)
and isolated [actual companion](https://github.com/kwitosse/graph-tool-research/tree/main/graph-library/spikes/geo-maplibre)
at `/controller.html`. Build the library, then use that workspace's
`pnpm typecheck` and `pnpm test:controller`. After building the package,
`pnpm --filter @graphora/adapter-maplibre check:consumer` verifies the isolated
root/provider ownership claims. The saved-mode slice below is implemented;
providers/CSP, complete product-level Vanilla/React integration,
performance/native retention/devices and composite export remain separate Geo cards.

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

Use the [input integration recipe](https://kwitosse.github.io/graph-tool-research/guides/maplibre-overlay.html#compose-native-map-input-and-source-exploration)
and actual `/input.html` Vanilla/React companion. Keep keyboard/form ownership
separate from the map's native canvas. Browser emulation does not certify physical
touch devices or screen readers. The bounded saved-mode bridge below is optional.

## Portable geographic checkpoints

The root exports `parseGeoSavedState`, `parseGeoSavedCamera`, `GeoSavedState`
and `GeoSavedCamera` without Engine/DOM/MapLibre declaration dependencies.
Records contain only validated geographic camera numbers and opaque application
scope/provider/style/binding IDs. They do not contain graph data, maps, styles,
provider resources or credentials. Native zoom0/negative zoom is distinct from
Graphora's topology scale. Unknown versions/fields and invalid or oversized new
JSON payloads fail admission; no new global limit applies to legacy SavedView.

After a completed attachment, the optional live `geo.attachSavedMode(options)`
creates one Engine-scoped bridge. Pass its `codec` to the existing SavedView
history; there is no second history or automatic per-frame recording:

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
restrictions remain unchanged; no group centroid or composite export is added.
