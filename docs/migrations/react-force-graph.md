---
title: Migrate From react-force-graph
description: Map react-force-graph props to GraphSpotlight, convert graphData with a tested function, and see when to stay with react-force-graph.
---

# Move from react-force-graph

Use this guide when your force graph has become something people read and search,
and they need names, a calm picture and controls. It covers
`react-force-graph-2d`. The data looks the same in the 3D, VR and AR packages.

## Stay with react-force-graph if

- You show the graph in 3D, VR or AR. GraphSpotlight has an experimental
  [3D view](../concepts/spatial-graphs.md), but no 3D force layout, VR or AR.
- The movement is the point of your view. GraphSpotlight computes a layout once.
  Its [live simulation](../concepts/continuous-simulation.md) has to be started by
  your app.
- You show tens of thousands of nodes without names. Our drawing tests end at
  [10,000 nodes](../guides/large-graphs.md).
- You need a stable release. GraphSpotlight is a public alpha.

## What maps to what

| react-force-graph                                | GraphSpotlight                                                                                                                |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| `<ForceGraph2D graphData={…} />`                 | `<Graph graph={…} />`                                                                                                         |
| `links`                                          | `edges`                                                                                                                       |
| `nodeId`, `linkSource`, `linkTarget`             | Always `id`, `source` and `target`. Change the function below if yours have other names.                                      |
| `name`, shown as a tooltip                       | `label`, drawn next to the node. For a tooltip, use [`tooltip`](../concepts/interactions.md#tooltips).                        |
| `width`, `height`                                | CSS. The graph fills its container.                                                                                           |
| `nodeColor`, `nodeVal`, `linkColor`, `linkWidth` | [Style rules](../guides/styling.md), functions that read `node.data` or `edge.data`                                           |
| `nodeAutoColorBy`                                | [Scales](../concepts/style-scales.md), also with a legend                                                                     |
| `nodeCanvasObject`                               | Often not needed, because names are drawn. For own shapes, use [custom Canvas visuals](../concepts/custom-canvas-visuals.md). |
| `nodeVisibility`, `linkVisibility`               | A [filter](../guides/common-tasks.md#filter-nodes)                                                                            |
| `linkDirectionalArrowLength`                     | Drawn by default. Undirected edges have `directed: false`.                                                                    |
| `linkDirectionalParticles`                       | [Edge animation](../concepts/edge-flow.md)                                                                                    |
| `linkCurvature`                                  | `shape: 'curve'` in a style rule                                                                                              |
| `dagMode="td"`                                   | `createHierarchicalLayout({ direction: 'TB' })`. Cycles are allowed.                                                          |
| `d3Force()`, `d3VelocityDecay`                   | `createForceLayout({ spacing: 'labels' })`. The numbers do not carry over.                                                    |
| `fx`, `fy`                                       | [`pinnedNodeIds`](../guides/common-tasks.md#pin-nodes-so-that-they-stay-in-place)                                             |
| `cooldownTicks`, `onEngineStop`                  | Not needed. `fitToViewOnLayout` frames the finished picture.                                                                  |
| `onNodeClick`, `onBackgroundClick`               | `onSelectionChange`, or `onClick`                                                                                             |
| `zoomToFit()`, `centerAt()`                      | `fitToView()` on the [view](../guides/common-tasks.md)                                                                        |

## Convert your data

Copy this function into your app:

<<< ../../examples/migrations/react-force-graph/convert.ts

- react-force-graph writes `x`, `y` and more into your node objects, and replaces
  the ids in `source` and `target` with these objects. The function reads both
  forms.
- Links have no id. The function builds one from the two ends, so that an update
  recognizes known edges. If your links have an `id`, it is used.
- To keep an arrangement, pass `keepPositions: true` after react-force-graph has
  finished, and leave out `layout`.

## The same graph before and after

Both versions arrange six services in levels, color them by status, show the
selected service and add one more. They share this data:

::: details data.ts
<<< ../../examples/migrations/react-force-graph/data.ts
:::

Before:

<<< ../../examples/migrations/react-force-graph/before.tsx

After:

```sh
npm install @graphspotlight/react @graphspotlight/layouts @graphspotlight/engine
```

<<< ../../examples/migrations/react-force-graph/after.tsx

The conversion only imports types from react-force-graph, so the library is no
longer part of your bundle.

## What behaves differently

- **Movement.** The layout runs once and the graph stands still. Dragging a node
  moves only that node.
- **New data.** react-force-graph starts its simulation again, and all nodes can
  move. With `graphUpdatePolicy="preserve"`, known nodes stay where they are.
- **Your objects.** GraphSpotlight does not change your data. You can pass new
  objects with the same ids at any time.
- **Names.** They are drawn from the start. When there is no room for all, some
  are left out until people zoom in.
- **Keyboard and screen readers.** `<Graph>` contains a hidden
  [list of all items](../concepts/accessibility-and-input.md#built-in-item-list).

## Checked versions

Checked on December 28, 2026 with react-force-graph-2d 1.29.4. Still choosing?
[Compare react-force-graph, reagraph and GraphSpotlight](../compare/react-force-graph.md).
