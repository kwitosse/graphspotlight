# Vanilla Examples

Runnable examples for using GraphSpotlight without a framework.

Run from the repository root:

```bash
pnpm examples:build
```

Browse the examples through the lightweight gallery:

```bash
pnpm examples:build:gallery
```

The gallery reads `examples/manifest.json`. Keep the vanilla entries in
`examples/vanilla/manifest.json` aligned with the top-level manifest so future
docs and browser QA can find the same examples.

## Examples

| Example            | Features                                                                  | Path                                  |
| ------------------ | ------------------------------------------------------------------------- | ------------------------------------- |
| Basic              | object graph input, Canvas renderer, circular layout, fit-to-view, labels | `examples/vanilla/basic`              |
| Force Layout       | force layout, styled relationship graph, fit-to-view                      | `examples/vanilla/force-layout`       |
| Grid Layout        | deterministic grid layout, no-overlap pass, fit-to-view                   | `examples/vanilla/grid-layout`        |
| Interaction        | hover, click selection, node dragging, interaction render state           | `examples/vanilla/interaction`        |
| Custom Styles      | data-driven node/edge styles, theme overrides, labels                     | `examples/vanilla/custom-styles`      |
| Composable Filters | ordered filters, browser Worker layout, source provenance                 | `examples/vanilla/composable-filters` |
| Clustering         | deterministic clustered visible graph with synthetic nodes and edges      | `examples/vanilla/clustering`         |
| Expand Collapse    | app-owned group visibility state with collapsed synthetic nodes           | `examples/vanilla/expand-collapse`    |
| Image Export       | Canvas viewport export with output dimensions and background metadata     | `examples/vanilla/image-export`       |

Each example imports only public `@graphspotlight/*` package entrypoints.
