# Graphora development preview

Status: unreleased. Package manifests use `0.0.0`; this is not an npm release or
an API stability commitment. See the [project status](docs/project-status.md).

## Available in the current workspace

- Framework-independent graph store and engine with Canvas 2D rendering.
- Circular, force, grid and hierarchical layouts, plus browser Worker execution.
- Node and edge picking, labels, arrows, parallel edges and self-loops.
- Node shapes, light/dark themes and application-driven styling.
- Pan, zoom, drag, selection, keyboard/focus helpers and independent highlights.
- JSON interchange, business-data builders and atomic batch mutations.
- Clustering and collapse/expand helpers, optional Graphology adapter and analytics.
- React bindings and runnable vanilla, React and performance examples.
- A dependency explorer with search, filters, details, neighbors and paths.

These are capabilities available to explore, not a promise that every helper is
assembled into a ready-made application control. The guides explain which UI
and behavior belong to the integrating application.

## Documentation and presentation

The presentation update adds a task-oriented landing page, navigable HTML docs
with local search, getting-started guides, troubleshooting and a manifest-driven
examples catalog. Existing example, source and generated API URLs are retained.

## Current adoption limits

- Source checkout requires repository access; npm packages are unpublished.
- Release license, registry ownership and publication policy remain undecided.
- API compatibility may change during the preview.
- Canvas rendering requires application-owned accessible companion UI; physical
  touch-device coverage remains incomplete.
- General large-graph performance guarantees are not established. See the
  [measured evidence](docs/performance-evidence.md).
- Minimap runtime, edge bundling and full workflow-editor features are outside
  the currently demonstrated foundation. See project status for scope.

## Verification

From `graph-library/`, run `pnpm release:check` for the local build, tests,
TypeScript, lint, formatting, API drift and browser checks. Run `pnpm site:build`
for the full deployable artifact. These commands do not publish a release.
