# @graphora/adapter-maplibre

Optional geographic data boundary for Graphora. This first entrypoint resolves
explicit WGS84 anchors without creating or importing MapLibre. Actual map
attachment, camera, drawing and interaction remain GEO-03/04 work. Core,
Engine and React consumers gain no map dependency.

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
no source snapshot, opaque data or binding function. Geographic routes, dateline,
world copies and synthetic group anchors require their separate contracts.

Diagnostic samples alone may truncate explicitly; totals and node outcomes remain
complete. Work limits reject the whole result. Defaults/hard ceilings: 20k/100k
nodes, 100k/250k edges, 100/1000 diagnostic samples, 1Mi/8Mi identity code units,
4096 per identity. GeoAnchorError.kind distinguishes options/input/limit/stale.

Source changes need a fresh resolve. Later controllers must include source/view/
binding generations in isCurrent; a failing guard aborts before publication.
Opaque in-place data changes need explicit refresh. This helper owns no
subscription, timer, cache, DOM, worker or map. Node import needs no MapLibre,
provider account, network or GPU.

The [GEO-01 spike](../../spikes/geo-maplibre/README.md) separately verifies flat
MapLibre 6.19.0 projection. Neither helper units nor that spike constitute
production rendering, physical-device accessibility, native-resource or
performance acceptance.
