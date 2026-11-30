# Examples Docs

Runnable examples live under `examples/` and use public
`@graphspotlight/*` package entrypoints.

## Vanilla Examples

- [Network topology with SVG nodes](../guides/network-topology.md): routers and
  switches loaded from bundled SVGs, device selection and PNG export.

- `examples/vanilla/bounded-traversal/`: bounded dependency/dependent exploration,
  exact traversal paths, partial-result explanations and Canvas highlights.

- `examples/vanilla/basic/`: engine-first Canvas renderer setup with positioned
  nodes and edges.
- `examples/vanilla/force-layout/`: force layout execution and viewport fit.
- `examples/vanilla/interaction/`: hover, click selection, node drag, context
  menu rendering, and app-owned interaction state.
- `examples/vanilla/custom-styles/`: theme inputs and explicit item style
  overrides.
- `examples/vanilla/composable-filters/`: ordered node/edge filters, browser
  Worker layout over the visible snapshot, source preservation, and guarded
  picking provenance.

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

## Catalog

`examples/manifest.json` drives the [example catalog](index.md) and gallery.
Use the assembled local site for example previews and downloadable sources.
