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
`fitToView`, `centerOnNode`, `exportImage`, `runLayout`, `setViewport`, `render`, and selection updates.

## Style, filter and open nodes

```tsx
const styleRules = useMemo(
  () => ({
    nodes: [
      {
        id: 'failing',
        when: (node) => node.data?.failing,
        appearance: { node: { fill: '#dc2626' } }
      }
    ]
  }),
  []
)
const viewFilters = useMemo(
  () => [
    {
      id: 'team',
      kind: 'node-filter' as const,
      predicate: (node) => node.data?.team === team
    }
  ],
  [team]
)

<Graph
  graph={graph}
  styleRules={styleRules}
  viewFilters={viewFilters}
  onNodeDoubleClick={({ nodeId }) => openDetails(nodeId)}
/>
```

- `styleRules` sets colors, sizes and labels from your data. See
  [ordered rules](../guides/styling.md#apply-ordered-rules-without-changing-graph-data).
- `viewFilters` hides nodes and edges and leaves `graph` as it is. When a filter
  reveals nodes that have no position yet, the layout runs again.
- `edgeAnchors` returns the points where an edge starts and ends, for example
  ports.
- `onNodeDoubleClick` runs after the two `onNodeClick` calls of the same double
  click.

Changes to these props keep the current engine. Keep their references stable
with `useMemo` or define them outside the component. A new reference on every
render applies them again each time.

## Center a node and save an image

```tsx
const view = useRef<GraphRef>(null)

// Moves to the node in 300 ms. Returns false when the node is not visible.
view.current?.centerOnNode('orders', { zoom: 1.2, durationMs: 300 })

// `dataUrl` holds a PNG of the whole graph.
const image = view.current?.exportImage({ scope: 'graph', padding: 32 })
```

Pass `reducedMotion: true` to skip the animation for people who prefer less
motion. HTML layers are not part of the image. See
[bitmap export](bitmap-export.md) for all options.

## Change the layout or theme

A new `theme` or `interactionStyles` prop restyles the mounted graph. Zoom,
selection and moved nodes stay as they are. The same is true for a built-in
layout with unchanged options, so you can create it inline.

- When the layout options change, the new layout runs. With
  `graphUpdatePolicy="relayout"`, the default, it starts from the positions in
  `graph`. With `"preserve"` it starts from the current ones.
- Memoize layouts that take functions, such as `accessors` or `metric`, and your
  own layouts. GraphSpotlight cannot compare functions, so a new layout object
  runs again. A custom layout can set `configurationKey` to opt in.
- To run the same layout again, call `ref.current.runLayout()`.
- A theme that changes node sizes does not move nodes. Call `runLayout()` if you
  need new spacing.
- Keep `rendererFactory` stable. A new function replaces the renderer and
  rebuilds the graph view.

## Hover and mouse wheel

```tsx
<Graph
  graph={graph}
  tooltip
  highlightNeighbors
  interactive={{ wheelAction: 'page' }}
/>
```

- `tooltip` shows the label of the hovered node or edge. Pass a function to
  return your own content, or `null` for no tooltip.
- `highlightNeighbors` highlights the neighbors of the hovered node and dims the
  rest. Use `"outbound"` or `"inbound"` to follow one direction.
- `wheelAction` sets what the mouse wheel does: `'zoom'` (default), `'pan'` or
  `'page'`. See [mouse wheel and trackpad](interactions.md#mouse-wheel-and-trackpad).
- The cursor changes over nodes and edges and while panning. Turn this off with
  `cursorFeedback={false}` or set your own `style.cursor`.

## Current limits

- `createReactHtmlNodeLayer` and `createReactEdgeOverlayLayer` render React
  content over the Canvas. Canvas image and SVG exports leave this content out.
- Context menus and lasso selection come from `@graphspotlight/interactions`.
  Your app connects them and renders its own menu.
