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

Only literal flat Mercator, zero pitch/bearing/roll, no terrain/world copies and
an unwrapped camera are admitted. Resolved node bodies, markers and multiline
labels keep CSS sizes. Measured rectangles and authorized HTML details reuse
normal Canvas geometry. Topology routes/curves/layout label centers suspend
without deleting canonical artifacts. Synthetic groups, aggregate/virtual edges,
dateline-crossing and self/coincident relationship shapes are omitted with reasons.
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
