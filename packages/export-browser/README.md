# @graphspotlight/export-browser

Optional Node API/CLI for explicit JSON-graph jobs: PNG, safe SVG and a real
single-page PDF printed from the same SVG by Chromium. Reuses public
Core/Engine/Renderer/Layout APIs and ships its built browser bundle in dist.
Consumers need no checkout, source aliases or bundler.

**Stability:** optional package outside the six core packages. The API can still
change during the public alpha.

```ts
import { runGraphExportJob } from '@graphspotlight/export-browser'
const result = await runGraphExportJob({
  graphJson: JSON.stringify({
    nodes: [{ id: 'a', label: 'Alpha', position: { x: 0, y: 0 } }]
  }),
  paper: { preset: 'a4', marginMm: 10 }
})
// result.artifacts contains caller-owned bytes and SHA256 per format.
```

```bash
graphora-export graph.json --out-dir NEW_DIRECTORY --paper letter
```

Playwright 1.61.1 is an optional peer, needed only for explicit jobs. Matching
Chromium/host libraries are operator prerequisites; the package never downloads
a browser or launches one at import/SSR time. Node22 is the tested runtime.
Normal GraphSpotlight consumers acquire no mandatory browser dependency.

Preserve positioned nodes by default or explicitly choose circular layout.
The first slice has bounded global styles/system-sans fonts; per-item
graphora:style, URL assets/fonts, custom hooks and HTML layers are unsupported.
No multipage/physical-print/hydration/arbitrary-HTML parity is claimed.

See [headless export](../../docs/guides/headless-export.md) for local tarball
adoption, limits, cancellation and output policy. Build generates the browser
IIFE and upstream notices; prepack verifies asset hashes and CLI presence.
`pnpm export:check` performs real installed-consumer jobs. Existing artifact:check
stays the separate import/CPU/SSR-container check. No project license, registry
ownership or publication approval is implied by these local artifacts.
