# Geographic infrastructure visitor examples

Two production entries share the actual task application, synthetic data,
coordinate admission and visual hierarchy. `vanilla/src/main.ts` owns the engine;
`react/src/main.tsx` owns the real Graph under React.StrictMode. Read the complete
`shared/` directory with either thin entrypoint.

This private nested workspace keeps exact MapLibre GL JS 6.19.0 optional. From
`graph-library`, build the public Graphora packages first (`pnpm build`), then:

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
There are no external tile URLs, keys, fonts or data fetches.

See [the task guide](../../docs/guides/geographic-infrastructure.md) and
[bounded spec](../../../product/specs/geo-infrastructure-demo.md). Source links in
the public preview deliberately point to this complete directory; the gallery's
single-file source view alone is only the framework owner.

The copy disclosure supplies a complete file bundle: index.html, main.ts/tsx,
vite.config.ts, package.json and public license notices. Runtime input data is
provided separately by the consumer. `test:copied-consumers` uses the established
packed-consumer helper to build/pack the own SDK, install real public tarballs
offline into a temporary isolated consumer, copy those displayed source/HTML/
config bytes, typecheck installed declarations and build/run each framework
under /consumer/. Version placeholders in the template resolve to the local
tarballs in verification; no repo aliases or private source paths are allowed.
The browser-only relocation case is a separate built-artifact subpath check.
