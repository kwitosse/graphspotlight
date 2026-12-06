# Date-line relay network

Pan or zoom the MapLibre map and watch the outline in the compact world
overview. The example uses an inline synthetic GeoJSON survey and four
synthetic graph locations near the date line. The main map may cluster
nearby locations, while the overview's four dots and accessible source
list come from the original node records.

## Camera and input ownership

The overview reads the main map's public `getBounds()` on `move` and
`resize`. It projects those bounds onto a fixed normalized Mercator world,
using two rectangles across the ±180° seam and one full-width rectangle
when the native viewport covers at least 360° of longitude. Latitude is
clipped at the Mercator limit. Resize of the overview scales the same
normalized rectangles. The [MapLibre bounds contract](https://maplibre.org/maplibre-gl-js/docs/API/classes/Map/#getbounds)
reports an enclosing rectangle for rotated or pitched views. This recipe
keeps the native map north-up and flat.

The overview graphic is passive. The separate **Return to map** button
moves focus to the native map canvas. Entering Topology focuses the
return button. Focus reveals an offscreen target with the nearest scroll
position and leaves an already visible target in place. When leaving
Geography for Topology, the host stops native camera easing, removes the
overview's camera listeners and hides the map. The same map instance
retains its camera. The button restores that view by reenabling the
geographic presentation and its observers. The overview issues no camera
commands.

This is a limited host prototype for one flat Mercator map with world
copies. A pilot should decide whether an interactive overview,
rotated footprints or another projection warrants a separate contract.
Topology uses the same source graph and its topology layout.

## Run and copy

From the repository checkout:

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm --dir examples/geo-maplibre install --frozen-lockfile
pnpm --dir examples/geo-maplibre exec vite --config camera-overview/vite.config.ts
```

For a separate Vite ESM consumer, copy `index.html`, `main.ts`,
`overview.ts`, `style.css` and `assets.d.ts`. Install the matching
GraphSpotlight tarballs and MapLibre GL JS **6.19.0**. The checked consumer
uses Vite **5.4.21**, for example
`pnpm exec vite build --base /labs/camera-overview/` from the copied project root.
Configure the Vite base for the chosen subpath and
serve the emitted local worker with the other assets. The workspace
Vite config provides development aliases.

The fixture uses original synthetic data covered by the repository MIT
license. The map and page show the credit **Synthetic date-line survey**.
Keep the bundle's software notices when redistributing. Real providers
require their own attribution, authorized assets and deployment checks.

## Reproduce the browser evidence

```sh
node scripts/check-camera-overview-consumer.mjs --workspace
node scripts/check-camera-overview-consumer.mjs
```

The second check builds the copied files from installed SDK tarballs
outside the checkout. Both validate the nested URL, native pan and zoom,
independent container resize, coverage at the date line and across a
whole world, topology and keyboard return, attribution and disposal.
They run at 1100×820, 390×480 and 320×400, and reject external requests.
