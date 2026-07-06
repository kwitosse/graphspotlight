# API Docs

This is the manually maintained V0.1 API overview. It is not a generated
reference. For exact type signatures, use the package entrypoints under
`packages/*/src/index.ts` and the package READMEs.

## Package Entrypoints

- `@graphora/core`: graph data types, `GraphStore`, `createGraphStore`, errors,
  selectors, mutations, snapshots, and graph events.
- `@graphora/engine`: `createGraphEngine`, engine lifecycle, renderer/layout
  orchestration, viewport access, render invalidation, and interaction render
  state updates.
- `@graphora/renderer`: `GraphRenderer` contract, `CanvasGraphRenderer`,
  viewport helpers, render snapshot types, style/theme helpers, and
  `GRAPHORA_STYLE_ATTRIBUTE`.
- `@graphora/layouts`: layout contracts, `createCircularLayout`, and
  `createForceLayout`.
- `@graphora/interactions`: hover, selection, drag, pan/zoom, click, focus,
  lasso, and context-menu helpers.
- `@graphora/react`: thin `<Graph />` React adapter and imperative ref helpers.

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
- Viewport: `getViewport`, `setViewport`
- Interaction rendering: `setInteractionState`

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
- Built-ins: `createCircularLayout`, `createForceLayout`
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

## React API Groups

`@graphora/react` is a thin adapter over the engine-first API. Use `<Graph />`
for React-managed mounting, prop updates, callbacks, selection, and ref access.
Use the engine, renderer, layouts, and interactions docs to understand the
underlying behavior.

## Examples

- `examples/vanilla/basic/`
- `examples/vanilla/force-layout/`
- `examples/vanilla/interaction/`
- `examples/vanilla/custom-styles/`
- `examples/react/basic/`
- `examples/react/callbacks/`
- `examples/performance/medium-graph/`
