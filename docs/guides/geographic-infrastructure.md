---
title: Infrastructure Map With MapLibre and a Graph
description: Show a network on a MapLibre map and as a topology view from the same data, including services without a location.
---

# Explore geographic infrastructure

Explore a fictional infrastructure network on a map, including services without
a usable location. Use this example to see how map and topology views share one
source.

Find **Berlin gateway** in the source catalog, activate it, and inspect its four
original relationships. Paris, Amsterdam and London have usable locations. The
connected **Unlocated queue** has no supplied location and stays reachable in
source results and topology. The invalid registry and polar archive demonstrate
separate invalid-domain and unsupported-Mercator outcomes. Nothing silently
falls back to longitude/latitude zero.

These seven services and all relationships are fictional. Lines are schematic
connections between original endpoints; they do not show routing, outages,
geographic distance, causal inference or a real customer deployment.
The map underneath uses [OpenFreeMap Positron](https://openfreemap.org/) and
displays its OpenStreetMap and OpenMapTiles attribution. If the basemap fails
during startup, the demo shows a local reference grid.

Open the <a href="../../geo-maplibre/vanilla/index.html">Vanilla example</a> or
<a href="../../geo-maplibre/react/index.html">React example</a>. Both use the same source and UI;
React is the real `Graph` owner under StrictMode, with a controlled selection and
`GraphResultList` portal. The <a href="../../geo-maplibre/source.tar" download>complete example workspace archive</a>
contains this deployment's committed Vanilla/React owners, shared application,
data helpers, styles, tests and license. The gallery's short source file is the
framework entrypoint. The archive still requires the matching SDK workspace or
installed public GraphSpotlight packages and appropriate build aliases; it does not
bundle the SDK or local dependencies. The separate copy panel supplies the
minimal standalone consumer files. Try the standalone
<a href="../../geo-maplibre/recipes/vanilla/index.html">nested JSON recipe</a>
or <a href="../../geo-maplibre/recipes/react/index.html">mapped CSV recipe</a>
and select an item in the map.

1. Search Berlin and activate its service result. Original numeric ID `0`
   remains visible. Its Paris endpoint retains original empty-string ID `""`.
2. Search a relationship by its name and activate it to inspect the original
   relationship ID and both endpoint names. Source results include services
   that cannot be placed.
3. Use **Focus location**, **Fit locations** and **Reset map** explicitly.
   Selecting and searching do not move the map. These camera actions do not
   rewrite source positions or graph versions.
4. Choose **Show topology** to compare the same source and selection with its
   source coordinates. Return to map to recover the separate native camera.
5. **Record view** at useful moments. Record another after switching mode or
   selecting another source; **Back** and **Forward** visit those records.
   **Bookmark** and **Restore bookmark** preserve one named checkpoint. Records
   stay in this page session and are replaced when the page reloads.

Keyboard users can use source results without manipulating the map. Details are
inline, dismissible and return focus to their invoker. On narrow screens, source
results flow below the map rather than covering it. Attribution remains outside
the canvas. If native map creation fails, the source catalog and topology remain
available. **Export map image (PNG)** captures one current frame of basemap, graph
overlay and attribution through `adapter.exportComposite()`. It is disabled in
topology mode and while the map frame is not current, with the reason shown
beside the button. The image never changes the camera, selection or source; see
the adapter README's _Composite map export_ section for the full contract.

**Group nearby locations** turns on presentation-only clustering: close services
are drawn as one "N locations" marker. Click a marker or use its **Expand group**
button to fit the members. Search, details, selection and source data always
keep the original services.

## Schematic neighbors

Turn on **Show neighbors without a location** to inspect unlocated services that share
an original relationship with a visible geographic anchor. An outlined card
and a dashed connector distinguish the logical neighbor from a geographic pin.
The card opens the same original source details as search. Its display offset
follows the pinned service as the map moves and assigns no location to the
unlocated service.

The app keeps local offsets separate from topology positions and reuses them
when returning from topology or restoring a view. It keeps cards and their text
clear of visible anchors where space allows. Expand a location group to recover
its separate anchors. The map reports omitted cards and keeps all source results
available. Turn off the schematic layer before exporting the geographic PNG.

## Bring your own data

Use the existing [JSON/CSV/TSV import example](/vanilla/csv-import/index.html) for
file/paste/drop, column previews, mapping, cancellation and canonical graph
validation. This example's **Use your own data** accepts the
playground's exported RawGraph JSON or the fixed CSV schema below; it is a
bounded handoff (200 nodes, 500 edges, 100,000 input characters), not a second
file importer. Validation completes before `engine.loadGraph`; errors leave
source, selection, mode and camera intact. Loading a successful candidate clears
selection but retains the map camera; choose Fit explicitly. Successful publication clears previous checkpoints and bookmarks so reused IDs
cannot restore another source's positions or selection. Rejected inputs retain
the previous history. Record new views for the new source.

The rendered application binds **business data**, separately from topology:

```ts
import { parseRawGraphJson } from '@graphspotlight/core'
import { createMapLibreAdapter } from '@graphspotlight/adapter-maplibre/maplibre'

const graph = parseRawGraphJson<ServiceData>(jsonText)
const geo = createMapLibreAdapter<ServiceData>({
  binding: {
    id: 'service-location-v1',
    read: (node) => node.data?.location
  }
})
// data.location: { longitude: 13.405, latitude: 52.52 }
// position: { x: -90, y: 0 } remains the independent topology position.
```

JSON validates graph identity and endpoints with `parseRawGraphJson`. Missing
locations remain missing; nonnumeric coordinates are invalid; latitude91 is
invalid WGS84 while latitude90 is valid WGS84 but unsupported by Mercator.
The adapter reports these source-specific diagnostics without changing the data.

CSV uses explicit exact columns. Node IDs, including leading zeros, stay strings:

```csv
id,title,longitude,latitude
001,Own Berlin,13.405,52.52
002,Own Paris,2.3522,48.8566
003,Own unlocated,,
```

```csv
id,from,to,title
own-link,001,002,Own dependency
missing-link,001,003,Own queue
```

The source helper `shared/data.ts` executes `parseCsvGraph` with node
`{ id: 'id', label: 'title' }` and edge
`{ id: 'id', source: 'from', target: 'to', label: 'title' }` mapping. It retains
all original cells as strings, converts only longitude and latitude to finite
decimal degrees in `data.location`, then validates the entire converted graph.
Blank cells remain absent. Malformed, infinite and hexadecimal coordinates
reject with physical record line and named field before publication. Domain and
polar diagnostics remain the geographic adapter's job. The canonical parser
supplies duplicate-ID and bad-endpoint diagnostics; there is no axis inference,
partial publication or second graph store.

## Optional MapLibre consumer setup

Pin `maplibre-gl` to **6.19.0** and install `@graphspotlight/adapter-maplibre` plus the
GraphSpotlight packages used by your framework owner. React consumers use a single
compatible React and React DOM instance (this example uses 18.3.1). Import
`maplibre-gl/dist/maplibre-gl.css`, emit
`maplibre-gl/dist/maplibre-gl-worker.mjs?url`, and call `setWorkerUrl(workerUrl)`
before constructing the map. The example builds with `base: './'`, emits worker
and CSS assets, and preserves legal notices through the normal bundle-notice
plugin. Deploy the complete output directory, including worker and notices.
The visitor example sets `style: 'https://tiles.openfreemap.org/styles/positron'`
on its MapLibre instance and sets an explicit Mercator projection with
`transformStyle`. It needs network access for the public style, tiles,
sprites and fonts. The standalone copy recipes use a local style and run
without a tile service. In your own app, set the MapLibre `style` to your
provider URL or a local style object and pass the map instance to
GraphSpotlight. A style without a `projection` is drawn in Mercator.

Source/provider/style/binding IDs in saved modes are opaque configuration IDs,
not credentials or payload containers. Do not put credentials or customer data
in page URLs, checkpoint DTOs, copied recipes or logs. Use application-owned
runtime asset URLs for your own worker and style; do not copy private provider
configuration into a public recipe.

See the [public MapLibre adapter API](/api/reference/modules/_graphspotlight_adapter-maplibre.maplibre.html),
[overlay integration guide](./maplibre-overlay.md), and
[provider/CSP/resource recipe](./maplibre-providers.md) for the established
projection, input ownership, lifecycle and provider failure contracts. The
visitor app adds no layout engine, geocoder, offline cache or GIS API.

The example's copy disclosure includes every required file: the framework
entrypoint, HTML map/status shell, Vite configuration, package template and
license notices. Copy each named file (or the complete JSON file bundle), supply
your own static data under public/, then install and build. GraphSpotlight version
placeholders identify this repository version; use matching released versions
or locally packed public packages. Verification installs actual packed public
exports into a fresh temporary consumer, typechecks and builds the exact shown
HTML/entry/config bytes, then checks painted locations under /consumer/ with
MapLibre 6.19.0 and React 18.3.1. This is distinct from merely serving the original
build at a second origin. No source aliases or private SDK imports are used.

## Behavior and limits {#evidence}

### Functional contract

The flat map presents geographic anchors and schematic edges. Positions in the
same source remain available in topology mode. The latest published frame owns
its picks. A source, view, style or context change retires the preceding frame
until the adapter publishes a current frame. The map image includes the current
basemap, eligible graph layers and attribution. The example disables it with a
reason while that frame is unavailable or topology is active. Native HTML
controls are outside the PNG, and the example lists omitted graph layers when
the export reports them.

### What is not verified

The browser checks cover a small local flat-map workload. Live tile latency and
device-specific rendering cost depend on the chosen map style and host. External
GPU, phone and screen-reader measurements remain open. The browser keyboard and
accessible-name checks cover the example controls. The example does not
establish a throughput or graph-size guarantee.
