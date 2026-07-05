# Vanilla Examples

Runnable examples for using Graphora without a framework.

Run from `graph-library/`:

```bash
pnpm examples:build
```

## Examples

| Example       | Features                                                                  | Path                             |
| ------------- | ------------------------------------------------------------------------- | -------------------------------- |
| Basic         | object graph input, Canvas renderer, circular layout, fit-to-view, labels | `examples/vanilla/basic`         |
| Force Layout  | force layout, styled relationship graph, fit-to-view                      | `examples/vanilla/force-layout`  |
| Interaction   | hover, click selection, node dragging, interaction render state           | `examples/vanilla/interaction`   |
| Custom Styles | data-driven node/edge styles, theme overrides, labels                     | `examples/vanilla/custom-styles` |

Each example imports only public `@graphora/*` package entrypoints.
