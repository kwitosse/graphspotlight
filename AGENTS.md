# Graphora Agent Guide

This folder is reserved for the implementation of Graphora, the new graph visualization library.

## Current State

No implementation code has been created yet. Start with specs in `../product/specs/` before adding packages or source files.

## Architecture Direction

- Build the JavaScript engine first.
- Keep React as a thin adapter over the engine.
- Keep data, rendering, layout, and interaction modules separate.
- Prefer explicit interfaces over one large option bag.
- Preserve framework independence in `packages/core`, `packages/renderer`, `packages/layouts`, and `packages/interactions`.

## Package Responsibilities

- `packages/core/`: graph model, normalized store, mutations, events, selectors, serialization.
- `packages/renderer/`: renderer interface, viewport, camera, draw passes, labels, styles, picking.
- `packages/layouts/`: layout interface, force layout, circular layout, future async layouts.
- `packages/interactions/`: pointer input, pan/zoom, hover, click, drag, selection.
- `packages/react/`: component wrapper, lifecycle, refs, controlled/uncontrolled ergonomics.

## Implementation Rule

Do not place implementation code in `../research/` or `../product/`. Those folders are for evidence and planning.
