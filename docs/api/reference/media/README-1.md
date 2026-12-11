# React Examples

Runnable examples for the React wrapper.

Run from the repository root:

```bash
pnpm examples:build:react-basic
pnpm examples:build:react-callbacks
```

## Examples

| Example   | Features                                                                   | Path                       |
| --------- | -------------------------------------------------------------------------- | -------------------------- |
| Basic     | `<Graph />`, circular layout, fit-to-view, labels, theme overrides         | `examples/react/basic`     |
| Callbacks | node click callbacks, controlled selection, `GraphRef.fitToView`, UI state | `examples/react/callbacks` |

React examples import only public `@graphspotlight/*` package entrypoints.
