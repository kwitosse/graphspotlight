---
title: Migrate From vis-network to TypeScript or React
description: Map vis-network options to GraphSpotlight, convert a DataSet to nodes and edges, and see what behaves differently and when to stay.
---

# Move from vis-network

Use this guide when you show a network with vis-network and want TypeScript or
React components, more layouts or a view that keeps its shape. You can keep
`vis-data` and your `DataSet` objects.

## Stay with vis-network if

- The moving physics is the point of your view. vis-network simulates by
  default, and nodes give way when you drag one. GraphSpotlight computes a layout
  once. Its [live simulation](../concepts/continuous-simulation.md) has to be
  started by your app.
- You want to configure everything in one options object and use the built-in
  toolbar for adding and editing nodes. In GraphSpotlight, your app builds these
  controls.
- You use many of its node shapes, such as `database`, `star` or `image`.
  GraphSpotlight has [ten simple shapes](../guides/styling.md), but not these.
  They need [your own drawing code](../concepts/custom-canvas-visuals.md).
- You need a stable release. GraphSpotlight is a public alpha.

## What maps to what

| vis-network                                    | GraphSpotlight                                                                                                                         |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `new Network(container, data, options)`        | `createGraphEngine({ graph, renderer })`, then `engine.mount(container)`                                                               |
| Edge `from` and `to`                           | `source` and `target`                                                                                                                  |
| `arrows: 'to'`                                 | `directed: true`, the default. An edge without `arrows` becomes `directed: false`.                                                     |
| Other fields on a node                         | `node.data`                                                                                                                            |
| `x` and `y`                                    | `position: { x, y }`                                                                                                                   |
| `group` with `options.groups`                  | [Style rule](../guides/styling.md) that reads the field from `node.data`                                                               |
| `value` with `scaling`                         | [Scales](../concepts/style-scales.md) for the radius or line width                                                                     |
| `title`                                        | [`tooltip`](../concepts/interactions.md#tooltips), for example `(item) => item.type === 'node:tooltip' ? item.node.data?.title : null` |
| `interaction.zoomView: false`                  | `policy: { wheelAction: 'page' }` keeps pinch zoom. `policy: { zoom: false }` turns zooming off.                                       |
| Physics with `barnesHut` or `forceAtlas2Based` | `createForceLayout({ spacing: 'labels' })`. The numbers do not carry over.                                                             |
| `layout.hierarchical`                          | `createHierarchicalLayout({ direction: 'TB' })`. `UD` is called `TB`, `DU` is called `BT`.                                             |
| Event `stabilized`                             | `await engine.runLayout()`                                                                                                             |
| Events `selectNode` and `deselectNode`         | `onSelectionChange` in [`attachGraphInput`](../guides/interactions.md), once with the whole selection                                  |
| Events `click`, `doubleClick`, `oncontext`     | `onClick`, `onNodeDoubleClick`, `onContextMenu`                                                                                        |
| `nodes.update()`, `nodes.add()`                | Keep the `DataSet` as shown below, or call `engine.store` directly                                                                     |
| `storePositions()`                             | `snapshotToRawGraph(engine.store.snapshot())` contains the positions                                                                   |
| `cluster()`, `openCluster()`                   | [`engine.setViewGroups()`](../concepts/nested-groups.md) with `collapsedGroupIds`                                                      |
| `network.fit()`, `focus()`, `moveTo()`         | `engine.fitToView()`, `engine.animateViewport()`. Pass `nodeIds` for some nodes                                                        |
| `manipulation`                                 | [Editing package](../guides/editing.md), experimental and without a toolbar                                                            |
| `network.destroy()`                            | Call the function returned by `attachGraphInput`, then `engine.destroy()`                                                              |

## Convert your data

Copy this function into your app. With a `DataSet`, pass `nodes.get()` and
`edges.get()`.

<<< ../../examples/migrations/vis-network/convert.ts

- An edge with arrows at both ends becomes undirected. Use `startMarker` and
  `endMarker` in a style rule to draw both.
- Colors, shapes and `title` stay in `node.data`. Read them in a style rule.
- To keep an existing arrangement, call `network.storePositions()` first, pass
  `keepPositions: true` and call
  `engine.fitToView({ padding: 24, extent: 'rendered' })` instead of `runLayout()`.

## The same graph before and after

Both versions arrange six services, color them by status, show the selected
service and add one more through the `DataSet`. They share this data:

::: details data.ts
<<< ../../examples/migrations/vis-network/data.ts
:::

Before:

<<< ../../examples/migrations/vis-network/before.ts

After:

```sh
npm install @graphspotlight/core @graphspotlight/engine \
  @graphspotlight/interactions @graphspotlight/layouts @graphspotlight/renderer
```

<<< ../../examples/migrations/vis-network/after.ts

The conversion function only imports types from `vis-network`, so the library is
no longer part of your bundle. In React, `<Graph>` replaces the engine, the
renderer and `attachGraphInput`. The [React quickstart](../getting-started/react.md)
shows it.

## What behaves differently

- **Movement.** The layout runs once and the graph stands still. Dragging a node
  moves only that node.
- **Same result every time.** The force layout starts from a `seed`, so the same
  data gives the same picture. In vis-network, set `layout.randomSeed` for this.
- **Adding a node.** Known nodes stay in place, and the new one appears next to
  its neighbor, possibly outside the visible area. Call `engine.runLayout()`
  when you want a fresh arrangement.
- **Edges.** Lines are straight. Set `shape: 'curve'` in a style rule for curves
  similar to vis-network.
- **Selection.** Selecting a node does not mark its edges. Set
  `highlightNeighbors: true` to highlight neighbors on hover. For a selected
  node, use `highlightNeighborhood()` as in the
  [neighbor example](../guides/common-tasks.md#highlight-the-neighbors-of-a-node).
- **Keyboard and screen readers.** The components for React, Vue, Svelte and
  Angular contain a hidden list of all items. In plain TypeScript, add it with
  [`attachGraphItemList`](../concepts/accessibility-and-input.md#built-in-item-list).

## Checked versions

Checked on December 23, 2026 with vis-network 10.3.1 and vis-data 8.0.6. Still
choosing? [Compare vis-network and GraphSpotlight](../compare/vis-network.md).
