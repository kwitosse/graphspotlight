# React Examples

Run all examples from the repository root:

```bash
pnpm examples:build
```

Run the React examples directly:

```bash
pnpm examples:build:react-basic
pnpm examples:build:react-callbacks
```

## Basic

`examples/react/basic` mounts `<Graph />` with object graph input, a circular
layout, fit-to-view, labels, and theme overrides.

## Callbacks

`examples/react/callbacks` shows controlled selection, `onNodeClick`,
`onCanvasClick`, `onSelectionChange`, `onReady`, and the `GraphRef.fitToView`
helper.
