---
title: Svelte 5 and Angular Graph Components
description: Render a node-link graph in Svelte 5 or in a standalone Angular component. Both bindings are experimental and share one engine.
---

# Svelte and Angular bindings

Render a graph in Svelte 5 or Angular with the shared GraphSpotlight engine. Both
bindings are experimental.

Your application owns the graph data. Give the component a sized parent.

## Svelte 5

Import `Graph` from `@graphspotlight/svelte` into a Svelte 5 application. Pass
`graph` and an optional `onselectionChange` callback.

```svelte
<Graph {graph} onselectionChange={(selection) => console.log(selection)} />
```

[Open the Svelte example](../../svelte/basic/index.html).

## Angular

Import `GraphComponent` from `@graphspotlight/angular` in your standalone
component. Use the `graphspotlight-graph` selector. The component uses signal
inputs and works with zoneless change detection.

```html
<graphspotlight-graph [graph]="graph()" (selectionChange)="select($event)" />
```

[Open the Angular example](../../angular/basic/index.html).

Both components accept `styleRules`, `viewFilters` and `edgeAnchors`, as in
[React](react.md#style-filter-and-open-nodes). A double click on a node calls
`onnodeDoubleClick` in Svelte and emits `nodeDoubleClick` in Angular.

Both components include [a hidden list of the nodes and edges](./accessibility-and-input.md#built-in-item-list)
for keyboard and screen reader users. Set `itemList` to translate its texts or
to turn it off.

Both also accept `tooltip`, `highlightNeighbors`, `cursorFeedback` and
`interactive`, for example `{ wheelAction: 'page' }`. See
[hover and mouse wheel](react.md#hover-and-mouse-wheel).

## Zoom buttons, minimap, groups and trees

Put the zoom buttons, the minimap and your own content inside the graph.
`groups` draws named boxes that close into one node.

In Svelte:

```svelte
<script lang="ts">
  import { Graph, GraphControls, GraphMinimap, GraphPanel } from '@graphspotlight/svelte'

  const groups = [
    { id: 'shop', label: 'Shop', nodeIds: ['orders', 'payments'] }
  ]
  let closed = $state.raw<readonly string[]>([])
</script>

<Graph
  {graph}
  {groups}
  collapsedGroupIds={closed}
  oncollapsedGroupsChange={(ids) => (closed = ids)}
>
  <GraphPanel position="top-left">Services</GraphPanel>
  <GraphControls />
  <GraphMinimap />
</Graph>
```

In Angular, import `GraphControlsComponent`, `GraphMinimapComponent` and
`GraphPanelComponent` next to `GraphComponent`:

```html
<graphspotlight-graph
  [graph]="graph()"
  [groups]="groups"
  [(collapsedGroupIds)]="closed"
>
  <graphspotlight-panel position="top-left">Services</graphspotlight-panel>
  <graphspotlight-controls />
  <graphspotlight-minimap />
</graphspotlight-graph>
```

- `collapsible` gives every node with children a button that hides its branch.
  Use `'incoming'` when edges point from child to parent. The layout from
  `createLayout` runs again after each change, and the node you pressed stays in
  place.
- To keep the closed nodes in your state, use `collapsedNodeIds` with
  `oncollapsedNodesChange` in Svelte or `[(collapsedNodeIds)]` in Angular.
- Without your own state, the graph keeps track itself, starting from
  `defaultCollapsedGroupIds` and `defaultCollapsedNodeIds`.
- `groupBackground` sets the room and the colors of the boxes.
  `collapseControls` set to `false` removes the buttons.
- `fitToViewOnLayout` changes how the graph is framed after a layout. With
  `{ extent: 'rendered', padding: 24 }`, labels and whole nodes fit into the view.
- `getGraphEngine()` in Svelte and `injectGraphEngine()` in Angular give your own
  components inside the graph its engine. It is null until the graph is ready.
- To place the controls or the minimap somewhere else, pass them the engine from
  the ready event as `engine`.

Open the example with all parts in [Svelte](../../svelte/building-blocks/index.html)
or [Angular](../../angular/building-blocks/index.html). See
[nested groups](nested-groups.md) for how connections of a closed group are
merged.

## Run a layout in a Worker

For a Worker layout, pass a `createLayout` factory. Each binding cancels an
unfinished run and disposes its factory-created layout when the inputs change
or the component unmounts.
