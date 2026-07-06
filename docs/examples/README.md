# Examples Docs

Runnable examples live under `graph-library/examples/` and use public
`@graphora/*` package entrypoints.

## Vanilla Examples

- `examples/vanilla/basic/`: engine-first Canvas renderer setup with positioned
  nodes and edges.
- `examples/vanilla/force-layout/`: force layout execution and viewport fit.
- `examples/vanilla/interaction/`: hover, click selection, node drag, context
  menu rendering, and app-owned interaction state.
- `examples/vanilla/custom-styles/`: theme inputs and explicit item style
  overrides.

Run all examples:

```bash
pnpm examples:build
```

## React Examples

- `react.md`: React example build commands and what each React example covers.

React examples demonstrate the thin binding over the same engine, renderer,
layout, and interaction APIs used by vanilla examples.

## Performance Example

- `examples/performance/medium-graph/`: deterministic medium graph fixture used
  as a smoke check for obvious rendering and layout regressions.
