# API Docs

This is the manually maintained V0.1 API overview. For exact generated
signatures, use [API reference](./reference/index.html). The generated reference is produced
from the public package entrypoints only.

Regenerate from `graph-library/`:

```bash
pnpm docs:api
```

Check that committed generated docs are current:

```bash
pnpm docs:api:check
```

## Find an API by task

Use [Find an API by task](./tasks.html) to connect selected public functions
to practical guides through the documentation search. This is a limited
workflow bridge; the generated reference has the full API search.

After regenerating TypeDoc, refresh the bridge with `pnpm docs:search`.
`pnpm docs:search:check` validates its function targets and generated content.

## Package Entrypoints

- `@graphspotlight/core`: graph data types, `GraphStore`, `createGraphStore`, errors,
  selectors, mutations, snapshots, and graph events. Generated reference:
  [API reference](./reference/modules/_graphspotlight_core.html).
- `@graphspotlight/engine`: `createGraphEngine`, engine lifecycle, renderer/layout
  orchestration, viewport access, render invalidation, and interaction render
  state updates. Generated reference:
  [API reference](./reference/modules/_graphspotlight_engine.html).
- `@graphspotlight/renderer`: `GraphRenderer` contract, `CanvasGraphRenderer`,
  viewport helpers, render snapshot types, style/theme helpers, image export,
  and `GRAPHORA_STYLE_ATTRIBUTE`. Generated reference:
  [API reference](./reference/modules/_graphspotlight_renderer.html).
- `@graphspotlight/layouts`: layout contracts, `createCircularLayout`,
  `createForceLayout`, `createGridLayout`, no-overlap helpers, and worker
  layout adapter. Generated reference:
  [API reference](./reference/modules/_graphspotlight_layouts.html).
- `@graphspotlight/interactions`: hover, selection, drag, pan/zoom, click, focus,
  lasso, context-menu, and tooltip helpers. Generated reference:
  [API reference](./reference/modules/_graphspotlight_interactions.html).
- `@graphspotlight/react`: thin `<Graph />` React adapter and imperative ref helpers.
  Generated reference: [API reference](./reference/modules/_graphspotlight_react.html).
- `@graphspotlight/vue`: thin Vue 3 `Graph` component with `v-model:selection`, an
  exposed handle and `useGraphSelector`/`useGraphExtension` composables.
  Generated reference: [API reference](./reference/modules/_graphspotlight_vue.html).
- `@graphspotlight/adapter-graphology`: optional structural Graphology adapter that
  converts Graphology-like graph instances into GraphSpotlight `RawGraph` input
  without adding Graphology to core dependencies. Generated reference:
  [API reference](./reference/modules/_graphspotlight_adapter-graphology.html).
- `@graphspotlight/analytics`: optional pure graph analysis helpers over public core
  snapshots, including degree metrics, weakly connected components,
  breadth-first traversal, and unweighted shortest path. Generated reference:
  [API reference](./reference/modules/_graphspotlight_analytics.html).

- `@graphspotlight/adapter-csv`: optional strict CSV/TSV tables and atomic graph mapping.
  [API reference](./reference/modules/_graphspotlight_adapter-csv.html).
- `@graphspotlight/adapter-graphml`: optional bounded scalar GraphML multigraph exchange.
  [API reference](./reference/modules/_graphspotlight_adapter-graphml.html).
- `@graphspotlight/adapter-gexf`: optional bounded static GEXF service multigraph exchange.
  [API reference](./reference/modules/_graphspotlight_adapter-gexf.html).

## Core API Groups

- Store creation: `createGraphStore`, `new GraphStore(graph?)`
- Selectors: `getNode`, `getEdge`, `getNodes`, `getEdges`, adjacency selectors,
  `getBounds`, `getVersion`, `snapshot`
- Mutations: `loadGraph`, `clear`, add/remove/update node and edge methods,
  `updateNodePosition`
- Events: `on(type, listener)`, `onAny(listener)`, typed mutation events, and
  aggregate `graph:changed`
- Errors: `GraphError`, `GraphIssue`

## Engine API Groups

- Creation: `createGraphEngine(options)`
- Store access: `engine.store`, graph selectors, mutation forwarding
- Lifecycle: `mount`, `unmount`, `destroy`, `resize`
- Rendering: `render`, `invalidateRender`, scheduled redraw behavior
- Layout: `runLayout`, `applyLayoutResult`
- Data-driven rules: `getStyleRules`, `setStyleRules`, `refreshStyles`; ordered
  node/edge appearance and label callbacks, cached by visible snapshot.
- Viewport: `getViewport`, `setViewport`
- Interaction rendering: `setInteractionState`
- Visible views: `snapshot`, `viewSnapshot`, `getViewState`, `setViewFilters`,
  `updateViewFilter`, `setViewFilterEnabled`, `refreshView`, guarded `pick`
- View lifecycle: `view:changed`, `view:error`, and `view` render reason

## Renderer API Groups

- Renderer contract: `mount`, `resize`, `render`, `pick`, `unmount`,
  optional `destroy`
- Canvas implementation: `CanvasGraphRenderer`
- Viewport helpers: `createViewport`, `setViewport`, `worldToScreen`,
  `screenToWorld`, `panBy`, `zoomAt`, `fitBounds`
- Styling helpers: `resolveRenderTheme`, style resolvers, interaction style
  resolvers, `GRAPHORA_STYLE_ATTRIBUTE`

## Layout API Groups

- Contract: layouts consume core snapshots and return layout results.
- Built-ins: `createCircularLayout`, `createForceLayout`, `createGridLayout`,
  and `applyNoOverlap`
- Async adapter: `createWorkerLayout`
- Engine bridge: call through `engine.runLayout()` when the layout should be
  applied to graph positions.

## Interactions API Groups

- Hover: `createHoverState`, `updateHoverFromPick`
- Selection: `createSelectionState`, `selectItem`, `toggleSelection`,
  `replaceSelection`, `clearSelection`, `selectionToInteractionRenderState`
- Drag: `startNodeDrag`, `updateNodeDrag`, `endNodeDrag`,
  `applyNodeDragPosition`, `dragToInteractionRenderState`
- Pan/zoom: `startPan`, `updatePan`, `endPan`, `zoomViewportByWheel`,
  `fitViewportToBounds`, `fitViewportToNode`
- Click/focus: `clickEventFromPick`, `isClickWithinDragThreshold`,
  `focusViewportOnNode`, `focusViewportOnNodes`
- Lasso: `startLasso`, `updateLasso`, `endLasso`, `cancelLasso`,
  `nodeIdsInLasso`, `applyLassoSelection`
- Context menus: `contextMenuEventFromPick`
- Tooltips: `tooltipEventFromPick`

## React API Groups

`@graphspotlight/react` is a thin adapter over the engine-first API. Use `<Graph />`
for React-managed mounting, prop updates, callbacks, selection, and ref access.
Use the engine, renderer, layouts, and interactions docs to understand the
underlying behavior.

## Vue API Groups

`@graphspotlight/vue` mirrors the React adapter for Vue 3: `Graph` with props,
events and an exposed handle, plus `useGraphSelector` and `useGraphExtension`.
See [the Vue binding guide](../concepts/vue.md).

## Adapter API Groups

- Graphology: `graphologyToRawGraph`, `fromGraphology`, structural
  `GraphologyLike` input, and mapping options for labels, positions, data, and
  attributes.

- CSV/TSV: `parseCsvTable`, `parseCsvGraph`, explicit column mappings and bounded
  diagnostics with physical record lines.

## Analytics API Groups

- Snapshot algorithms: `createGraphAnalysisIndex`, `createDegreeMetrics`,
  `createWeaklyConnectedComponents`, `breadthFirstTraversal`, and
  `shortestPath`.

## Examples

- `examples/vanilla/basic/`
- `examples/vanilla/force-layout/`
- `examples/vanilla/interaction/`
- `examples/vanilla/custom-styles/`
- `examples/vanilla/composable-filters/`
- `examples/vanilla/clustering/`
- `examples/vanilla/expand-collapse/`
- `examples/vanilla/image-export/`
- `examples/react/basic/`
- `examples/react/callbacks/`
- `examples/vue/basic/`
- `examples/performance/medium-graph/`
