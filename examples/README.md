# Examples

These examples show how to import the SDK, run it in a browser and combine
features for specific workflows.

Run from the repository root:

```bash
pnpm examples:build
```

The [server example](server) runs in Node.js instead. It draws a graph and puts the
picture into an e-mail.

## Gallery

The gallery is a lightweight runbook for the current examples:

```bash
pnpm examples:build:gallery
```

It reads `examples/manifest.json`, groups examples by section, and links to
built preview output, source files, and package scripts. Build all examples
before using the preview links so paths under `dist/examples/` exist.

## Manifest

- `examples/manifest.json` is the cross-section manifest for humans, scripts,
  gallery rendering, and future docs/browser QA.
- `examples/manifest.schema.json` describes the stable top-level manifest
  shape for simple validation and future tooling.
- `examples/vanilla/manifest.json` remains the local vanilla section manifest.
- React entries live only in the top-level manifest until a larger React
  example set needs its own section manifest.

Each top-level manifest entry has:

- `id`, `title`, `section`, and `description` for browsing
- `features` for capability search
- `path`, `sourcePath`, `previewPath`, and `buildScript` for scripts and docs
- `qa.canvas` and `qa.interaction` flags for browser smoke-test planning
- Optional `guidePath` points to a rendered `/docs/*.html` guide. The gallery,
  docs catalog and assembled preview footer all use it. New examples without a
  guide link back to the docs catalog.

## Capability Tags

Use short kebab-case tags. Prefer reusing existing tags before adding a new
one.

Current tag groups:

- Data and derived views: `graph-input`, `business-data-builder`,
  `json-roundtrip`, `derived-graph`, `clustering`, `expand-collapse`,
  `synthetic-nodes`, `grouped-edges`, `visibility-state`
- Rendering and styling: `canvas-renderer`, `labels`, `styled-edges`,
  `theme`, `style-attributes`, `image-export`, `viewport-export`
- Layout and viewport: `circular-layout`, `force-layout`, `grid-layout`,
  `no-overlap`, `fit-to-view`
- Interaction: `hover`, `click-selection`, `node-dragging`,
  `interaction-state`, `callbacks`, `controlled-selection`, `graph-ref`,
  `selection`
- Frameworks and scale: `react-wrapper`, `performance-smoke`

When adding an example, include at least one tag from the product area it proves
so gallery filters and future docs can map examples back to backlog categories.

The task-based Storybook shares those public demo links and adds executable
API contracts. See [the catalog contributor guide](../docs/contributing.md#maintain-the-storybook-catalog)
when changing a public API or capability tag.

## Getting-started tutorials

`vanilla/quick-start` and `react/quick-start` are the source of truth for the
getting-started guides. The separate `first-graph` entries serve the website
starters, and the packed-consumer check exercises both pairs. VitePress includes their HTML, CSS and entrypoint
files directly. Edit those files to change the tutorial and its live preview
together; do not paste a second copy into the Markdown guide.

Install the nested geographic workspace with
`pnpm --dir examples/geo-maplibre install --frozen-lockfile`, then run
`pnpm site:build` and serve `dist/site` to inspect the full journey,
including embedded previews and example-to-guide navigation. `pnpm docs:dev`
only serves the documentation app, so sibling example previews require the
assembled site. The tutorial sources are included in `pnpm typecheck`.
