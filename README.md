# Graphora

This is the implementation workspace for Graphora, the new graph visualization library.

The initial workspace mirrors the architecture direction from the research: engine first, modular packages, React binding second.

## Tooling

Use Node.js 22.13 or newer with pnpm 11.7.0.

## Live Demo

The gallery and all examples are hosted at
<https://graphora.194.164.194.141.sslip.io/>.
See [VPS deployment](deploy/README.md) for build, automatic updates, and rollback.

## Workspace Commands

The workspace uses:

- pnpm workspaces
- TypeScript project references
- `tsc -b` for package builds
- Vitest for unit and integration tests
- ESLint with `typescript-eslint`
- Prettier for formatting

Install dependencies from this folder:

```bash
pnpm install
```

Build all packages:

```bash
pnpm build
```

Run tests:

```bash
pnpm test
```

Run type checking without pretty output:

```bash
pnpm typecheck
```

Run lint and format checks:

```bash
pnpm lint
pnpm format
```

The public package scope is `@graphora/*`.

## Quickstart

```ts
import { createGraphEngine } from '@graphora/engine'
import { createCircularLayout } from '@graphora/layouts'
import { CanvasGraphRenderer, createViewport } from '@graphora/renderer'

const engine = createGraphEngine({
  graph: {
    nodes: [
      { id: 'a', label: 'Alpha' },
      { id: 'b', label: 'Beta' }
    ],
    edges: [{ source: 'a', target: 'b' }]
  },
  renderer: new CanvasGraphRenderer(),
  layout: createCircularLayout(),
  viewport: createViewport({ width: 640, height: 360 })
})

engine.mount(document.querySelector('#graph')!)
await engine.runLayout({ fitToView: true })
```

Run the full local release check:

```bash
pnpm release:check
```

Contributor and maintainer guidance lives at the repository root:

- `../CONTRIBUTING.md`
- `../SECURITY.md`
- `../GOVERNANCE.md`
- `../product/development/maintainer-runbook.md`

## Docs

- `docs/concepts/`: engine-first concepts for graph data, lifecycle,
  rendering/layouts, interactions, styling, and React.
- `docs/api/`: manually maintained V0.1 API overview by package.
- `docs/examples/`: runnable vanilla, React, and performance example guide.

## Planned Package Areas

- `packages/core/`: graph data model, normalization, mutation, events, selectors, serialization primitives.
- `packages/engine/`: framework-agnostic orchestration, graph store ownership, lifecycle, event forwarding, and subsystem coordination.
- `packages/renderer/`: viewport, camera, drawing, labels, style resolution, hit testing, and renderer abstractions.
- `packages/layouts/`: layout interfaces and built-in layout implementations.
- `packages/interactions/`: pan, zoom, hover, selection, drag, keyboard, and future editing behaviors.
- `packages/react/`: thin React binding over the engine.
- `packages/adapter-graphology/`: optional structural adapter from
  Graphology-like graph instances to Graphora raw graph input.
- `packages/analytics/`: optional pure graph analysis helpers over public core
  snapshots for visual workflows.

## Planned Supporting Areas

- `docs/`: user-facing concepts, API docs, and examples.
- `examples/`: runnable examples for vanilla JS, React, and performance scenarios.
- `scripts/`: build, release, documentation, and maintenance scripts.
- `tests/`: cross-package tests and integration tests.

Before adding implementation code, check `../product/specs/` and update `../product/backlog/backlog.md`.
