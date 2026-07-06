# Graphora V0.1 Release Notes Draft

Status: draft

## Summary

Graphora V0.1 is an engine-first graph visualization foundation. It includes a
framework-agnostic graph store, engine lifecycle, Canvas 2D renderer, viewport
model, built-in layouts, core interaction helpers, runnable examples, and a thin
React adapter.

## Highlights

- `@graphora/core`: graph normalization, selectors, mutations, bounds, and
  synchronous graph events.
- `@graphora/engine`: graph store orchestration, renderer snapshots, layout
  execution, viewport updates, render scheduling, resize handling, and teardown.
- `@graphora/renderer`: Canvas 2D renderer, viewport helpers, style/theme
  resolution, labels, arrows, and node picking.
- `@graphora/layouts`: circular layout and bounded force layout.
- `@graphora/interactions`: hover, selection, drag, pan/zoom, click/focus,
  lasso selection, and context-menu intent helpers.
- `@graphora/react`: thin `<Graph />` wrapper with callback and ref examples.
- Runnable vanilla, React, performance, and gallery examples.
- Browser QA for vanilla examples, including canvas nonblank checks and
  interaction workflows.

## Validation

Use the local release check from `graph-library/`:

```bash
pnpm release:check
```

The check runs build, unit tests, typecheck, lint, format, examples build, and
Playwright browser QA.

## Current Limits

- Package metadata is not publication-ready until maintainers choose license,
  author, repository, versioning, and publish settings.
- Edge hit testing is intentionally limited.
- React bindings are thin and do not yet expose every interaction helper as a
  first-class React overlay/callback API.
- No generated API reference or docs site exists yet.
- Advanced graph features such as minimap, tooltips, clustering, derived views,
  level-of-detail, worker layouts, and custom layers remain future work.

## Release Decision Needed

Before publishing to a package registry, maintainers must choose and add a
license file and fill package metadata.
