# App-owned MapLibre resources and constrained hosting

GraphSpotlight's optional adapter uses your MapLibre **6.19.0** instance. Your app
chooses and operates the style, tiles, glyphs, sprites and worker. There is no
bundled production map service, API key or offline tile cache. The executable
[provider companion](https://github.com/kwitosse/graph-tool-research/tree/main/graph-library/spikes/geo-maplibre/provider)
uses generated synthetic CC0 assets served locally, including its symbol glyph
and sprite. Its explicit outage controls are exercised by browser network
interception, not by fake map events.

## ESM, CSS, Worker and a deployment subpath

Use exact MapLibre 6.19.0 and a Vite consumer. The GraphSpotlight packages must be built
or otherwise installed from your approved distribution. Workspace aliases in the
companion are development wiring, not required consumer imports.

```ts
import { Map, AttributionControl, setWorkerUrl } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import 'maplibre-gl/dist/maplibre-gl.css'
import { createGraphEngine } from '@graphspotlight/engine'
import { createMapLibreAdapter } from '@graphspotlight/adapter-maplibre/maplibre'

// Set this before constructing any Map. Vite emits an actual local module asset.
setWorkerUrl(workerUrl)
const styleURL = new URL('maps/day/style.json', document.baseURI)
const map = new Map({
  container: 'map',
  style: styleURL.href,
  center: [5, 47],
  zoom: 3,
  renderWorldCopies: false,
  dragRotate: false,
  pitchWithRotate: false,
  touchPitch: false,
  attributionControl: false
})
map.touchZoomRotate.disableRotation()
map.keyboard.disableRotation()
map.addControl(new AttributionControl({ compact: false }), 'bottom-left')
const overlay = document.createElement('div')
overlay.className = 'graph-overlay'
map.getContainer().append(overlay)
const geo = createMapLibreAdapter({ binding }) // your explicit WGS84 data binding
const engine = createGraphEngine({ graph, renderer: geo.renderer })
geo.attach(engine, map)
engine.mount(overlay)
```

Give `#map` a real CSS height. Use `.graph-overlay { position:absolute; inset:0;
pointer-events:none }`. Keep source selection and app forms outside the map
canvas hierarchy, using the existing [input and saved-mode integration](./maplibre-overlay.md).
Use the explicit GEO-07 nearest-world policy if the application needs world
copies; the default fixture uses single-world mode.

Vite configuration for a real subpath:

```ts
export default defineConfig({
  base: '/geo-provider/',
  build: { assetsInlineLimit: 0 }
})
```

Publish the complete build directory at `/geo-provider/`, including CSS and the
emitted worker. Serve JavaScript/module assets with a JavaScript MIME type.
Worker URLs and style resource URLs must resolve under the deployed base, with
provider CORS as needed. Do not assume a root `/assets/` path. In the companion,
`document.baseURI` resolves the local resource route below `/geo-provider/`;
production style JSON references its own approved absolute asset templates.
Do not reuse Vite dev-server/HMR CSP as a production policy.

## HTTP CSP

The built fixture sends this policy as an HTTP response header on HTML, worker
and resources. It has no inline scripts, eval permission or blob worker:

```text
default-src 'none'; script-src 'self'; worker-src 'self'; connect-src 'self';
style-src 'self'; style-src-attr 'unsafe-inline'; img-src 'self' data: blob:;
font-src 'self'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'
```

MapLibre and Canvas set dynamic element styles, hence the explicit style
attribute allowance. Browser DOM style-property writes and policy enforcement
vary by mechanism: this is a tested recipe, not a guarantee that all arbitrary
HTML extensions satisfy it. External providers require their exact style,
TileJSON, tile, glyph, sprite and image origins in the appropriate directives.
Review nested TileJSON/asset URLs as well as the initial style host. A remote
worker, opaque sandbox origin, different bundler, Trusted Types enforcement or
stricter style policy needs its own test; no broad CSP compatibility is implied.
See the [official MapLibre CSP/ESM guidance](https://maplibre.org/maplibre-gl-js/docs/#csp-directives)
and [setWorkerUrl API](https://maplibre.org/maplibre-gl-js/docs/API/functions/setWorkerUrl/).

## Runtime configuration and privacy

The app-owned `provider/src/provider.ts` helper returns a fresh typed
`StyleSpecification` from explicit raster tile, glyph, sprite and attribution
configuration. Adapt that small recipe for your chosen vector/raster sources.
A style URL is also accepted directly by native MapLibre, as in the example.
Neither configuration belongs in GraphSpotlight source data or saved views.

Maintain a private runtime registry: opaque provider ID `company-map`, style ID
`day-v1`, binding ID `locations`. Resolve those IDs to your current authorized
configuration before constructing the map or restoring a saved view. The existing
saved-mode bridge serializes only validated camera scalars and matching opaque
IDs, and refuses mismatched context. It does not switch providers or sanitize
arbitrary strings into safe IDs: the application must never put credential URLs
or tokens into those IDs, labels or graph data.

Browser-delivered tokens are observable by the browser. Use only the provider's
intended public/restricted client credentials, origin restrictions and quota
controls. Keep server credentials behind an authorized server boundary. Avoid
credentials in the page URL, saved records, analytics, logs and support captures.
Native resource error objects can contain request URLs: show fixed availability
messages instead of echoing raw errors. The companion deliberately sends a local
synthetic canary in resource URLs and checks that it never appears in saved
output, public recipe text or the page URL.

A copyable recipe must be a fixed template with placeholders. Never generate it
by serializing the live Map, configuration, error, style JSON or `location.href`.
Do not place secrets in `VITE_*` variables expecting them to remain server-only.
Public browser recipes may demonstrate runtime lookup without copying values.

## Attribution, failure and topology return

Keep provider-required attribution visible in a reserved region. The native
[AttributionControl](https://maplibre.org/maplibre-gl-js/docs/API/classes/AttributionControl/)
collects style/source attribution while loaded. The companion also keeps an
app-owned attribution footer outside the graph/map panel, so a failed style,
source or topology switch cannot erase the dataset credit. Test wide and narrow
layouts; graph panels must not cover the native control. Respect each source's
required text, links, logos and licence notices rather than assuming the fixture
credit is sufficient. Keep provider HTML restricted to trusted configuration.

Resource availability and graph readiness are separate. Initial loading may
leave the overlay waiting; failed tiles/glyphs/sprites can produce partial map
content while the graph remains usable or waits for a valid host frame. Report
that honestly. A style.load event alone does not prove complete resources.
Do not turn arbitrary map errors into source removal, deselection or a camera
reset. The companion keeps source buttons available, including an unlocated
source. Zoom/fit use native public camera methods; topology toggles reuse the
existing saved-mode bridge and current source. Retry explicitly calls native
`setStyle(styleURL, { diff:false })`, allowing all resources to be requested again.
Retry does not reload the page, replace the Engine or restore an old source.
Entering Geo is a synchronous operation that requires the current native style
to be loaded. During retry the companion keeps the topology escape available
and disables Show map until public `map.isStyleLoaded()` is true. It observes
style/loading/idle events and checks again in the activation handler, so an
early activation cannot throw an uncaught error or lose the topology view.

MapLibre 6.19 can catch a glyph PBF failure and render a local font fallback
without emitting `map.error`. The companion uses public `addProtocol` and
`transformRequest` for its app-owned glyph loader: the callback performs a
same-origin fetch with MapLibre's AbortSignal, records a fixed availability
message on failure, then lets native rendering choose its fallback. Each app
instance registers a unique protocol name and removes only that registration
when disposing. An attempt generation prevents an older failed request from
changing the status after retry. It leaves the registration alive during a
back-forward-cache page suspension. This resource loader is application code;
it does not change GraphSpotlight or access MapLibre internals. A live application
must adapt and validate its resource registry and allowed origins before using
this pattern with external providers. A `ready` status here means requests have
completed without observed failures, not a provider uptime guarantee.

An outage after loading the app is not installable offline support. This recipe
does not cache resources, prefetch tiles, create a service worker or grant
redistribution rights. License and hosting terms govern each dataset and asset.
In particular, the [OSM Foundation public raster tile policy](https://operations.osmfoundation.org/policies/tiles/)
prohibits bulk download and offline use. Use self-hosted licensed data or a
provider contract explicitly allowing the desired caching/offline behavior.
MapLibre's software licence does not grant rights to unrelated map data.

Resource definitions: official [sources](https://maplibre.org/maplibre-style-spec/sources/),
[glyphs](https://maplibre.org/maplibre-style-spec/glyphs/) and
[sprites](https://maplibre.org/maplibre-style-spec/sprite/). Glyph PBF is loaded
through resource requests, independently of CSS webfonts.

## Run deterministic checks

From `graph-library`, build the library with `pnpm build`. Then from
`spikes/geo-maplibre` with its exact checked dependencies available:

```sh
pnpm exec tsc --noEmit -p tsconfig.provider.json
pnpm exec vite build provider --config provider/vite.config.ts
pnpm exec playwright test --config playwright.provider.config.ts
```

The server requires Node 22.18+ for native erasable-TypeScript loading of the
app-owned style helper. It binds only `127.0.0.1:4183`. The browser suite uses one
Chromium worker and checks actual resource failures, retry, source invariance,
selection, navigation, topology, privacy, CSS/worker/subpath and HTTP CSP. No
account, real key or external tiles are involved. CI can invoke these commands
without network access once dependencies/browser binaries are prepared.

The M1 map requires a modern ESM browser with a usable WebGL2 context, Canvas2D
and Workers; [check WebGL support](https://maplibre.org/maplibre-gl-js/docs/examples/check-for-support/)
before entering a map flow. Keep your ordinary topology view available when
MapLibre construction fails. The companion's browser proof covers its admitted
Chromium/software-WebGL environment only. Firefox/WebKit, physical touch,
screenreader and native GPU coverage remain separate gates.

## Optional live-provider smoke — explicit opt-in only

Ordinary CI never contacts a provider. After an application owner chooses a
provider and approves its terms, run a separate local/private deployment using
that app's runtime registry and approved client credential handling. Check its
actual style/TileJSON/tile/glyph/sprite requests, CORS, attribution, errors,
quotas, CSP origin allowlist, deployed subpath and retry/topology flow. Keep raw
request traces private; redact credentials before sharing evidence. Do not
commit the registry, account details, credential-bearing URLs or generated
screenshots containing secrets. Do not create accounts, acquire keys or enable
this smoke from the deterministic fixture. This procedure is optional evidence,
not a preconfigured free production service or an offline permission promise.
