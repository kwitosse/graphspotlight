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

For a Worker layout, pass a `createLayout` factory. Each binding cancels an
unfinished run and disposes its factory-created layout when the inputs change
or the component unmounts.
