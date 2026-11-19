# Graphora Agent Guide

This workspace contains Graphora packages, public docs, examples, and validation.

## Current State

Use [the contributor checks](../CONTRIBUTING.md#make-and-check-a-change) from
this directory. For behavior, start in the owning package's `package.json`
(`exports`), `src/index.ts`, and the matching files in `tests/`. Use the
[capability evidence](../product/backlog/capability-evidence.md) when a historical
task card and current code disagree.

- Graph input and mutations: [core contract](../product/specs/engine-core-design-brief.md)
  and [data-model ADR](../product/decisions/0004-core-graph-data-model-api.md).
- Mount, updates, and teardown: [lifecycle ADR](../product/decisions/0011-public-lifecycle-contract.md)
  and [React boundary](../product/decisions/0008-react-api-boundary.md).
- Public docs and copied examples: [first-graph spec](../product/specs/docs-first-graph-journey.md),
  the [docs entry](docs/getting-started/index.md), and the source included by the page.
- Package artifacts and compatibility: [release policy](docs/releases.md),
  [packaging ADR](../product/decisions/0030-package-publishing-metadata-provenance.md),
  and the [installed consumer guide](docs/getting-started/isolated-consumers.md).

The demo is deployed on the existing VPS through GitHub Actions, Docker and
Traefik. Before deployment work, read [the runbook](deploy/README.md) and
[deployment status and lessons](../product/development/deployment-status-and-lessons.md).
Use `pnpm site:build` for the complete artifact; do not publish only the gallery.

For interaction work, also read `../research/final-reports/interaction-lessons-vis-network-yfiles.md` before changing picking, hover, click, pan/zoom, dragging, selection, context menu, tooltip, or keyboard behavior.

## Architecture Direction

- Build the JavaScript engine first.
- Keep React as a thin adapter over the engine.
- Keep data, rendering, layout, and interaction modules separate.
- Prefer explicit interfaces over one large option bag.
- Preserve framework independence in `packages/core`, `packages/engine`, `packages/renderer`, `packages/layouts`, and `packages/interactions`.

## Package Responsibilities

- `packages/core/`: graph model, normalized store, mutations, events, selectors, serialization.
- `packages/engine/`: framework-agnostic orchestration, graph store ownership, lifecycle, event forwarding, renderer/layout/interactions coordination.
- `packages/renderer/`: renderer interface, viewport, camera, draw passes, labels, styles, picking.
- `packages/layouts/`: layout interface, force layout, circular layout, future async layouts.
- `packages/interactions/`: pointer input, pan/zoom, hover, click, drag, selection.
- `packages/react/`: component wrapper, lifecycle, refs, controlled/uncontrolled ergonomics.
- `packages/adapter-graphology/`: optional structural bridge from
  Graphology-like graph instances to Graphora raw graph input.
- `packages/analytics/`: optional pure graph analysis helpers over public core
  snapshots for visual workflows.

## Implementation Rule

Do not place implementation code in `../research/` or `../product/`. Those folders are for evidence and planning.
