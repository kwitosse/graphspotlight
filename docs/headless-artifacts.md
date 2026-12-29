---
title: Server Rendering and Node.js Support
description: Import the graph packages in Node.js and render the React container on the server. Lists what still needs a browser.
---

# Use GraphSpotlight in Node and SSR

Import GraphSpotlight in Node, render the React host on the server and install
locally packed packages. The interactive graph and workers still need a browser.
For SVG and PNG files, see [pictures on a server](./guides/server-images.md).

The package check below also covers the GEXF and GraphML adapters and the
geographic anchor entrypoint. That entrypoint resolves anchor diagnostics; map
attachment and rendering have their own contracts.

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
measurement and the export methods of a mounted renderer still require their
documented browser resources. `@graphspotlight/engine/server` does not. This artifact check covers import/CPU/SSR-container safety;
it does not execute server graphics export. The separate optional
[`@graphspotlight/export-browser` job](./guides/headless-export.md) and explicit
`pnpm export:check` cover bounded PNG/SVG/PDF generation with operator-supplied
Chromium. Neither check supplies Node worker_threads transport or guarantees
identical fonts/assets across hosts.

See the repository's publishing-readiness checklist for legal metadata, ownership
and release decisions. This check makes none of those decisions and does not
authorize registry publication.

## What the check does not cover

The check installs the whole package family. It does not prove every possible
single-package dependency subset, framework hydration or registry release.
