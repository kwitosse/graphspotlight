# Geographic infrastructure visitor examples

Two production entries share the actual task application, synthetic data,
coordinate admission and visual hierarchy. `vanilla/src/main.ts` owns the engine;
`react/src/main.tsx` owns the real Graph under React.StrictMode. Read the complete
`shared/` directory with either thin entrypoint.

This private nested workspace keeps exact MapLibre GL JS 6.19.0 optional. Build the SDK (`pnpm build`) from the repository root, then:

```sh
pnpm --dir examples/geo-maplibre install --frozen-lockfile
pnpm --dir examples/geo-maplibre typecheck
pnpm --dir examples/geo-maplibre build
pnpm --dir examples/geo-maplibre test
pnpm --dir examples/geo-maplibre test:copied-consumers
```

React18 and React DOM18 come from the surrounding consumer workspace and must
resolve to one instance. Vite aliases use only built public package entrypoints,
never SDK source. The output lives in `dist/examples/geo-maplibre`; serve that
whole directory, retaining its `assets/` worker/CSS/notices and both entry folders.
The shared app uses `?url` for the ESM worker and sets it before Map creation.
The visitor app defaults to [OpenFreeMap Positron](https://openfreemap.org/) in
`shared/app.ts`. MapLibre fetches the public style and map assets without a key
and displays the map data attribution. The local grid is the startup fallback.
To choose another provider, configure the app-owned MapLibre style and matching
saved-view provider and style IDs. The standalone copy recipes use a local style
so they can run without a tile service.

See [the task guide](../../docs/guides/geographic-infrastructure.md). Source links in
the assembled preview download `source.tar`, generated after Vite from the same
committed revision. It contains all tracked files in this example workspace and
the GraphSpotlight license, including shared helpers and styles. The gallery's
single-file source view alone is only the framework owner.

The source archive does not include the SDK or local dependencies. Build the
example inside the matching SDK workspace, or adapt its public-package aliases
to installed GraphSpotlight artifacts. The separate minimal copy bundle below remains
the standalone-consumer path. Source packaging refuses dirty tracked example or
license files so a build cannot silently offer stale committed source.

The copy disclosure supplies a complete file bundle: index.html, main.ts/tsx,
map-source-readiness.ts, vite.config.ts, package.json and
public license notices. Runtime input data is
provided separately by the consumer. `test:copied-consumers` uses the established
packed-consumer helper to build/pack the own SDK, install real public tarballs
offline into a temporary isolated consumer, copy those displayed source/HTML/
config bytes, typecheck installed declarations and build/run each framework
under /consumer/. Version placeholders in the template resolve to the local
tarballs in verification; no repo aliases or private source paths are allowed.
The browser-only relocation case is a separate built-artifact subpath check.

The visitor app and both copied consumers observe native map sources before
loading their first style. The copied consumers wait for source evidence
before attaching the graph. A failed source blocks the map PNG and shows the
reason by the export button. After restoring the source, reload the page to
start a full observed style load. All three entries opt in through
`getCompositeSourceReadiness`. The copied consumers use a small local image
with attribution, and the visitor maps keep their existing provider credits.

`pnpm --dir examples/geo-maplibre test geo-quality.spec.ts` runs the local
control-point, phase timing and resource fixture. The Playwright JSON report
includes `geo-quality-dpr*.json` attachments with every sample. The task guide's
[Evidence](../../docs/guides/geographic-infrastructure.md#evidence) documents the
fixed workload, timing boundaries and reference run.

[other-maps](other-maps/README.md) shows the same graph on Mapbox GL JS and deck.gl.
