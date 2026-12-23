# React binding

Use the `<Graph />` component to mount a graph in React. GraphSpotlight owns the
mounted graph view; your application keeps the data, callbacks and surrounding UI
state.

The React package is a thin adapter over `GraphEngine`.

## Responsibilities

React owns:

- the root `div`
- engine and renderer creation
- prop updates
- callback delivery
- ref access

The engine, renderer, layouts, and interactions still own graph normalization,
layout execution, drawing, picking, viewport math, and interaction state
helpers.

## Minimal API

```tsx
<Graph
  graph={graph}
  layout={createCircularLayout()}
  fitToViewOnLayout
  onNodeClick={(event) => {
    console.log(event.nodeId)
  }}
/>
```

`selection` can be controlled by the application. `defaultSelection` seeds
uncontrolled selection. `ref` exposes engine-backed helpers such as
`fitToView`, `runLayout`, `setViewport`, `render`, and selection updates.

## Current limits

- `createReactHtmlNodeLayer` and `createReactEdgeOverlayLayer` render React
  content over the Canvas. Canvas image and SVG exports leave this content out.
- Context menus and lasso selection come from `@graphspotlight/interactions`.
  Your app connects them and renders its own menu.
