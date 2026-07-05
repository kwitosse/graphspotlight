# Graph Library

This is the future implementation workspace for the new graph visualization library.

There is no production code here yet. The initial folder structure mirrors the architecture direction from the research: engine first, modular packages, React binding second.

## Planned Package Areas

- `packages/core/`: graph data model, normalization, mutation, events, selectors, serialization primitives.
- `packages/renderer/`: viewport, camera, drawing, labels, style resolution, hit testing, and renderer abstractions.
- `packages/layouts/`: layout interfaces and built-in layout implementations.
- `packages/interactions/`: pan, zoom, hover, selection, drag, keyboard, and future editing behaviors.
- `packages/react/`: thin React binding over the engine.

## Planned Supporting Areas

- `docs/`: user-facing concepts, API docs, and examples.
- `examples/`: runnable examples for vanilla JS, React, and performance scenarios.
- `scripts/`: build, release, documentation, and maintenance scripts.
- `tests/`: cross-package tests and integration tests.

Before adding implementation code, check `../product/specs/` and update `../product/backlog/backlog.md`.
