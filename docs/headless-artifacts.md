# Node, server rendering and local package adoption

The clean `e5e471f5` check includes GEXF and the provider-free geographic anchor
entrypoint: thirteen GraphSpotlight packages, seventeen external tarballs, 39 validated
dependency/peer ranges and thirteen fresh Node imports. CPU, SSR-container and
installed NodeNext checks pass. Its
raw manifest
preserves the report and stdout unchanged. A subsequent inline public-type
documentation cleanup passes package TypeScript and emits byte-identical
JavaScript. The geographic entrypoint here resolves anchor diagnostics; map
attachment and rendering have their own contracts.

The integrated check at `1b01c3dc` also includes the GraphML adapter: eleven
GraphSpotlight packages, seventeen external packages, 36 validated dependency/peer
ranges and eleven fresh Node imports. Its
raw manifest
retains the original consumer report and command stdout. Source was clean;
earlier archives remain unchanged. This proves package/runtime/SSR adoption,
without granting server-export, hydration or performance acceptance.

Run `pnpm artifact:check` from the repository root after installing workspace
dependencies. This explicit check cleans and builds the package family, packs it
with the package manager, and installs the tarballs in a temporary consumer outside
the checkout. It needs Node 22, pnpm and tar; it does not publish packages.
Pass an optional absolute JSON report filename to retain the evidence:

```bash
pnpm artifact:check /tmp/graphora-artifact-report.json
```

The consumer uses local tarballs and offline installation. External dependencies
already installed in the workspace are repacked with normal pnpm pack, with scripts
disabled, and their resolved source paths, versions and tarball hashes are
recorded. Local version overrides prevent internal package names from falling back
to a registry. This tests local artifact adoption, not registry availability or
equivalence to an externally downloaded release. Temporary consumers are removed
on success and failure.

Node-compatible package roots are imported in fresh Node processes with
`window` genuinely absent and throwing guards on DOM/worker/image globals.
Angular and Svelte have separate installed consumers with their framework peers.
The Angular check reflects the public `GraphComponent` with Angular's compiler.
The Svelte check compiles the public `Graph` and renders its host markup using
the Svelte server runtime. A separate Node diagnostic
records `d3-timer`'s harmless `typeof window` feature probe using a getter returning
undefined. An adversarial throwing window getter is incompatible with that probe;
this is distinct from successful imports in real Node. No claim is made that no
browser global is ever inspected. The consumer checks a known shortest path, repeatable seeded CPU force
positions, fixed incremental-layout coordinates and unchanged input snapshots.
TypeScript checks use `--noEmit --strict --module NodeNext --moduleResolution
NodeNext --target ES2022`, against installed declarations without source aliases
or skipLibCheck. The default TypeScript libraries include DOM: public renderer
and browser-worker interfaces still reference browser types. This is not a
DOM-free declaration contract. Original packed dependency and peer ranges are
validated against the actual local versions before overrides are applied; a
missing or incompatible version fails instead of being hidden by the override.

React server rendering covers the accessible Graph host container only. It must
not create a renderer or run the supplied layout. The server markup contains no
Canvas graph image. Hydration and interactive mounting require separate browser
verification.

Canvas rendering, measured HTML cards, browser workers, image decoding, font
measurement and current renderer export operations still require their documented
browser resources. This artifact check covers import/CPU/SSR-container safety;
it does not execute server graphics export. The separate optional
[`@graphspotlight/export-browser` job](./guides/headless-export.md) and explicit
`pnpm export:check` cover bounded PNG/SVG/PDF generation with operator-supplied
Chromium. Neither check supplies Node worker_threads transport or guarantees
identical fonts/assets across hosts.

See the repository's publishing-readiness checklist for legal metadata, ownership
and release decisions. This check makes none of those decisions and does not
authorize registry publication.

## Recorded local evidence

The clean `ef9dc67e3a225206bc0288aa3eaca784462ad508` run passed on Node
22.23.5 and pnpm 11.7.0: ten GraphSpotlight packages plus sixteen installed external
packages were packed, 34 original dependency/peer ranges validated, and all ten
public roots imported in separate fresh processes. The functional CPU workflow,
React host-container render and installed NodeNext declaration check passed.
The undefined-returning window getter observed one feature-probe access; the
throwing window getter failed as explicitly expected and reported separately.

The raw consumer report
records versions, tarball hashes, installed resolutions, declaration compiler
arguments and bounded results. Its manifest
also verifies the byte-preserved runner output. Temporary consumer paths in the
report describe the completed installation and were removed after checking.
The check installs the whole package family; it does not prove every possible
single-package dependency subset, framework hydration or registry release.

Four focused inspection tests additionally exercise missing declarations,
unconverted workspace references, source exports and missing/incompatible
dependency or peer versions. No GraphSpotlight runtime code changed in this slice.
