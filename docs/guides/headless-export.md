---
title: Export a Graph as PNG, SVG or PDF in Node.js
description: Render PNG, SVG and PDF files from graph JSON in Node.js with an optional package that runs Chromium. No visible browser needed.
---

# Export PNG, SVG and PDF from Node

Render PNG, SVG and PDF files from GraphSpotlight JSON in Node with the optional
`@graphspotlight/export-browser` package. Use it for exports without a user's
browser; it is not a hosted export service.

Each job runs in a fresh headless Chromium that the package owns. Packed dist contains the browser code: consumers need no repository,
TypeScript aliases, Vite or development server. Existing public renderer APIs
supply scene geometry/metadata. Chromium prints that exact SVG into a real PDF.

Playwright 1.61.1 and matching Chromium/host libraries are explicit operator
prerequisites. Existing browser caches or a trusted `executablePath` may be used.
No browser download, launch, port or DOM access occurs at package import/SSR.

## Local tarball adoption

Local consumers install built core/renderer/layouts/engine/export-browser tarballs
and the Playwright peer. In pnpm 11, use file dependencies **and local overrides**
so internal 0.0.0 package dependencies never fall through to a registry:

```json
{
  "private": true,
  "type": "module",
  "dependencies": {
    "@graphspotlight/core": "file:./graphspotlight-core-0.0.0.tgz",
    "@graphspotlight/renderer": "file:./graphspotlight-renderer-0.0.0.tgz",
    "@graphspotlight/layouts": "file:./graphspotlight-layouts-0.0.0.tgz",
    "@graphspotlight/engine": "file:./graphspotlight-engine-0.0.0.tgz",
    "@graphspotlight/export-browser": "file:./graphspotlight-export-browser-0.0.0.tgz",
    "playwright": "1.61.1"
  }
}
```

```yaml
# consumer pnpm-workspace.yaml
packages: ['.']
overrides:
  '@graphspotlight/core': file:./graphspotlight-core-0.0.0.tgz
  '@graphspotlight/renderer': file:./graphspotlight-renderer-0.0.0.tgz
  '@graphspotlight/layouts': file:./graphspotlight-layouts-0.0.0.tgz
  '@graphspotlight/engine': file:./graphspotlight-engine-0.0.0.tgz
  '@graphspotlight/export-browser': file:./graphspotlight-export-browser-0.0.0.tgz
```

Install dependencies after reviewing provenance, then explicitly install matching
Chromium if needed. The producer's `pnpm export:check` instead uses an entirely
offline consumer with local packed external dependencies and original-version
validation before overrides. This is actual local adoption, not registry access.

## API and CLI

```ts
import { runGraphExportJob } from '@graphspotlight/export-browser'
const result = await runGraphExportJob(
  {
    graphJson: JSON.stringify({
      nodes: [
        { id: 'a', label: 'Alpha', position: { x: -50, y: 0 } },
        { id: 'b', label: 'Beta', position: { x: 50, y: 0 } }
      ],
      edges: [{ source: 'a', target: 'b' }]
    }),
    formats: ['png', 'svg', 'pdf'],
    paper: { preset: 'a4', marginMm: 10 }
  },
  { signal, timeoutMs: 10000 }
)
```

```bash
graphora-export graph.json --out-dir NEW_DIRECTORY --paper letter
graphora-export unpositioned.json --layout circular --out-dir another-report
```

The API also supports graph/selection scope, bounded pixel ratio/padding, safe
hex global colors/radius/font size and custom paper. Job controls are trusted
operator options, not fields interpreted from business data. CLI accepts regular
UTF-8 input files, refuses existing destinations before running, stages fixed
filenames plus manifest, and renames the complete directory after success.
Callers own a fresh destination name; foreign concurrent writers are unsupported.
Errors/cancellation leave no partial final directory. API callers own bytes.

## Presentation and safety limits

Fonts use system Arial/sans fallback and document.fonts.ready. Requested fonts
and browser version are reported; glyph coverage/metrics may vary by host.
URL fonts/images, arbitrary scripts, custom visuals and HTML layers are outside
this slice. Per-item graphora:style is explicitly rejected to prevent bypassing
font/color/size bounds; use the bounded global job style.

PDF is one-page aspect-fit of the whole SVG. A wide graph or large margins
reduce the printed label size. Open the PDF at its intended paper size, and
adjust the job's `style.fontSize`, paper or margins if labels are too small. A4, Letter, or custom80–500mm sides
and0–30mm margins are supported. No multipage flow, poster tiling, physical
printer fidelity, arbitrary HTML or hydration is claimed. This is a
browser-backed Node job, not a new DOM-free Canvas backend.

Hard caps:1MiB UTF-8 JSON, depth32,2000 nodes/6000 edges,4096 UTF-16 units per label
and128000 total. PNG8192px per side/16MP; SVG4MiB/30000 elements; encoded
output20MiB each/32MiB total. Default deadline10s, maximum30s, plus bounded cleanup.
These are safety/workload bounds, not timing or graph-size guarantees.

CSP/interception deny page HTTP/file/WebSocket resources; service workers are
blocked. The explicit loopback Playwright control socket is separate. Unexpected
page traffic fails the job. No OS-wide networking or telemetry claim is made.
Abort during startup may wait for the remaining public launch timeout so an
owned handle is never abandoned. Context/connection/server close with bounded
force-kill fallback; cleanup errors preserve the primary failure.

## Verification scope

artifact:check stays import/CPU/SSR-container evidence. export:check proves real
installed-tarball API/CLI jobs, PNG/SVG reopen and geometry, independent PDF-parser
page count/MediaBox, denied-network controls, abort/missing executable and owned
browser exits. Run `pnpm export:check /absolute/new-directory` to retain the
input JSON, PNG/SVG/PDF bytes, their hashes and the exact consumer revision. It is not a performance benchmark or physical-print test.

The dated execution record and raw outputs
identify the exact consumer revision, browser, checks and remaining limits.
