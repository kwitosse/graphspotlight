# Offline harbor survey

Switch between Day and Night, then click the relay on the map and focus a
location from the list. Both palettes use the same local GeoJSON and the same
GraphSpotlight source IDs. The chart has a MapLibre fill, a quay line and an
app-owned GeoJSON point layer beneath the interactive graph.

## Run and copy

From the GraphSpotlight checkout:

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm --dir examples/geo-maplibre install --frozen-lockfile
pnpm --dir examples/geo-maplibre exec vite --config offline-vector/vite.config.ts
```

For a separate Vite ESM consumer, copy `index.html`, `main.ts`,
`survey-style.ts`, `assets.d.ts`, `style.css` and `public/` from this
directory into `offline-vector/`. Copy `../recipes/map-source-readiness.ts`
into a sibling `recipes/` directory. Install the matching public SDK tarballs
and MapLibre GL JS **6.19.0**, then build with Vite **5.4.21** from the
consumer root, for example `pnpm exec vite build offline-vector --base /labs/offline-vector/`.
The workspace Vite config supplies repository aliases
for local development. The packed copy resolves installed packages directly.
Serve the complete build directory under the same URL subpath, with the
GeoJSON files and the emitted local ESM worker.

The exported `surveyStyle(dataUrl, palette)` accepts an app-owned URL for
vector features with the example's `class` property. MapLibre fetches and
processes the GeoJSON in its worker. The two palettes use a single style
builder. See the [MapLibre source specification](https://maplibre.org/maplibre-style-spec/sources/#geojson).

## Label contrast

The example applies a node-label style rule with the chosen chart palette.
Returning to Day restores the Day ink. The unavailable survey uses the Day
palette. Browser checks sample the Relay glyphs in the live graph Canvas and
the composite PNG, then compare that ink with actual land and water pixels
from the PNG at DPR 1 and 2.

| Palette | Label ink | Land patch          | Water patch         |
| ------- | --------- | ------------------- | ------------------- |
| Day     | `#0f172a` | `#dddfb7` · 13.02:1 | `#a6cfda` · 10.68:1 |
| Night   | `#f8fafc` | `#2f5962` · 7.36:1  | `#162c4b` · 13.42:1 |

The figures apply to the two synthetic chart palettes and these sampled
patches. A different style needs its own label contrast check.

## Source readiness and attribution

The existing shared observer attaches to the map before the first style load.
The graph initially waits for observed readiness or failure. All style
replacements go through the observer's full reload path. Choose **Unavailable
survey** to send a local text error body through the GeoJSON loader. MapLibre reports
the source error, attribution and graph selection remain available, and PNG
export is blocked. Choose a healthy chart for a full recovery.

The native map, page footer and composite PNG credit **Local synthetic harbor
survey**. Every fixture and location is authored for this example and covered by
the repository's MIT license. Retain the generated software notices when
redistributing the bundle. For a provider change, supply licensed resources
and their required attribution, use an approved runtime style configuration,
and check that provider's serving and offline terms. See
[App-owned MapLibre resources](../../../docs/guides/maplibre-providers.md).
Here offline means all required runtime assets are served locally. Reuse as an
installable offline app would require its own cache and service-worker design.

## Browser evidence

```sh
node scripts/check-offline-vector-consumer.mjs --workspace
node scripts/check-offline-vector-consumer.mjs
```

The first check builds the workspace entry. The second typechecks and builds
a copy using installed SDK tarballs outside the repository. Both exercise a
nested URL, local assets, actual vector and graph pixels at DPR 1 and 2,
visible and exported attribution, native picking, style replacement, failure,
recovery and disposal. The browser rejects external requests.
