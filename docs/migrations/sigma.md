---
title: Migrate From Sigma.js
description: Map Sigma.js styles, states and events to GraphSpotlight, convert the Graphology graph behind your view, and see when to stay with Sigma.js.
---

# Move from Sigma.js

Use this guide when your Sigma.js view shows a network that people explore, and
you want layouts, selection and controls such as filters from one library. You
can keep your Graphology graph and its algorithms.

## Stay with Sigma.js if

- You show tens of thousands of nodes. Sigma.js draws on the graphics card.
  GraphSpotlight draws on a Canvas by default, and our drawing tests end at
  [10,000 nodes](../guides/large-graphs.md). Its
  [WebGL renderer](../guides/gpu.md) is experimental.
- You wrote your own shaders for nodes, edges or layers. They do not carry over.
- You rotate the view. GraphSpotlight has no camera angle.
- Your data comes with positions and you need little more than a fast picture.
- You need a library with a long release history. GraphSpotlight is a public
  alpha.

## What maps to what

The left side uses the names of Sigma.js 4. Version 3 has reducers and program
classes instead of styles and primitives.

| Sigma.js                                               | GraphSpotlight                                                                                                                                    |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `new Sigma(graph, container)`                          | `createGraphEngine({ graph, renderer })`, then `engine.mount(container)`                                                                          |
| Graphology node key, edge key                          | `id` of the node or edge                                                                                                                          |
| Other attributes                                       | `node.data`, `edge.data`                                                                                                                          |
| `x` and `y`, with y pointing up                        | `position: { x, y }`, with y pointing down                                                                                                        |
| `size` of a node, its radius                           | `radius` in the node style, in pixels at zoom 1. Sigma.js 4 measures it in the units of your positions unless `itemSizesReference` is `'screen'`. |
| Styles with `matchData`, `whenData` or `{ attribute }` | [Style rules](../guides/styling.md), functions that read `node.data`                                                                              |
| Numeric attribute with `min` and `max`                 | [Scales](../concepts/style-scales.md) for the radius or line width                                                                                |
| Custom state such as `isFaded`                         | Set `highlightedNodeIds` and `highlightedEdgeIds`. The rest is dimmed.                                                                            |
| `isHovered`, `isHighlighted`                           | [Interaction styles](../guides/styling.md) for hover, selection and highlight                                                                     |
| `isHidden`                                             | `engine.hideItems()` or a [filter](../guides/common-tasks.md#filter-nodes)                                                                        |
| `extremityArrow()` and `head: 'arrow'`                 | Drawn by default. Undirected edges have no arrow.                                                                                                 |
| `labelPosition: 'below'`                               | The default for circles                                                                                                                           |
| `labelDensity`, `labelGridCellSize`                    | [Automatic label placement](../concepts/automatic-label-placement.md) and [display detail](../concepts/display-detail.md)                         |
| ForceAtlas2 from Graphology                            | [`createForceAtlasLayout()`](../concepts/diagram-layouts.md), or `createForceLayout()`. The numbers do not carry over.                            |
| `clickNode`, `clickEdge`, `clickStage`                 | `onClick` or `onSelectionChange` in [`attachGraphInput`](../guides/interactions.md). Edges react without a setting.                               |
| `enterNode` with a DOM tooltip                         | `tooltip` in [`attachGraphInput`](../concepts/interactions.md#tooltips)                                                                           |
| `enableNodeDrag`                                       | On by default. `policy: { drag: false }` turns it off.                                                                                            |
| `gestureTarget: 'shared'`                              | [`sharedScroll: true`](../concepts/interactions.md#a-graph-inside-a-page-that-scrolls)                                                            |
| `graph.setNodeAttribute('orders', 'status', 'down')`   | `engine.store.updateNodeData('orders', { ...data, status: 'down' })`                                                                              |
| `camera.animate()`, `camera.reset()`                   | `engine.animateViewport()`, `engine.fitToView()`. Pass `nodeIds` for some nodes                                                                   |
| `@sigma/export-image`                                  | `renderer.exportImage()`, also [SVG](../concepts/svg-export.md) and [PDF](../concepts/pdf-export.md)                                              |
| `renderer.kill()`                                      | Call the function returned by `attachGraphInput`, then `engine.destroy()`                                                                         |

## Convert your data

Copy this function into your app. It takes the Graphology graph that you pass to
`new Sigma()`:

<<< ../../examples/migrations/sigma/convert.ts

Positions are left out by default, so that a layout can arrange the graph. To
keep them, pass `keepPositions: true` and a `scale`, and call
`engine.fitToView({ padding: 24, extent: 'rendered' })` instead of `runLayout()`.

Sigma.js stretches any coordinates to fill the view. GraphSpotlight uses them as
pixels. If neighbors in your data are about 1 apart, `scale: 100` puts them 100
pixels apart. Without a scale, all nodes would lie on top of each other.

`size` and `color` stay in `node.data`. Read them in a style rule if you want to
keep them. Multiply `size` by the same scale if Sigma.js measured it in the units
of your positions.

## The same graph before and after

Both versions show six services, color them by status, highlight the selected
service with its neighbors and add one more. They share this data:

::: details data.ts
<<< ../../examples/migrations/sigma/data.ts
:::

Before:

<<< ../../examples/migrations/sigma/before.ts

After:

```sh
npm install @graphspotlight/core @graphspotlight/engine \
  @graphspotlight/interactions @graphspotlight/layouts @graphspotlight/renderer
```

<<< ../../examples/migrations/sigma/after.ts

In React, `<Graph>` replaces the engine, the renderer and `attachGraphInput`.
The [React quickstart](../getting-started/react.md) shows it.

## Keep Graphology

Your loaders and algorithms can stay on the Graphology graph. Load it again
after they have changed it:

```ts
graph.updateEachNodeAttributes((key, attributes) => ({
  ...attributes,
  calls: graph.inDegree(key)
}))

engine.loadGraph(positions.prepare(fromSigma(graph)))
```

A style rule can then read `node.data.calls`, for example for the node size. For
a copy with a check of every value, or for the way back into Graphology, use the
[adapter package](./graphology.md).

## What behaves differently

- **Updates.** Sigma.js listens to the Graphology graph and draws each change.
  GraphSpotlight works on a copy and changes when you load the graph again or
  call `engine.store`.
- **Layout.** Sigma.js needs `x` and `y` on every node before it starts.
  GraphSpotlight arranges nodes without positions.
- **Adding a node.** Sigma.js fits the view to the new extent, so everything
  shifts a little. `createGraphPositionMemory` keeps every known node where it is
  and puts the new one next to its neighbor, possibly outside the visible area.
- **Node size.** By default, Sigma.js nodes grow more slowly than the distances
  when people zoom in. In GraphSpotlight, both grow alike.
- **Keyboard and screen readers.** The components for React, Vue, Svelte and
  Angular contain a hidden list of all items. In plain TypeScript, add it with
  [`attachGraphItemList`](../concepts/accessibility-and-input.md#built-in-item-list).

## Checked versions

Checked on December 27, 2026 with Sigma.js 4.1.4 and Graphology 0.26.0. For
choosing between the two, read
[GraphSpotlight or Sigma.js](../compare/sigma.md).
