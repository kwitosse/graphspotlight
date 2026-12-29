---
title: Migrate From React Flow
description: Map React Flow concepts to GraphSpotlight, convert nodes and edges, compare the same graph before and after, and see when to stay with React Flow.
---

# Move from React Flow

Use this guide when your React Flow app mainly shows a graph that comes from
data. GraphSpotlight then takes over layout, drawing and selection.

## Stay with React Flow if

- People build the graph: they drag connections between handles and edit nodes.
  This is what React Flow is made for. Editing in GraphSpotlight is
  [experimental](../guides/editing.md).
- Every node is a small form or a chart, and exported images must show it. In
  GraphSpotlight, nodes can be
  [your own React components](../concepts/react.md#draw-nodes-with-your-own-components),
  too, but an exported image leaves them out.
- You depend on its ready-made parts for editing, such as `NodeResizer`, or style
  everything with CSS.
- You need a stable release. GraphSpotlight is a public alpha.

## What maps to what

| React Flow                                     | GraphSpotlight                                                                                                                                                                                    |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `<ReactFlow nodes edges>`                      | `<Graph graph={graph}>`, where `graph` is `{ nodes, edges }`                                                                                                                                      |
| `node.data.label`                              | `node.label`                                                                                                                                                                                      |
| `node.data`                                    | `node.data`                                                                                                                                                                                       |
| `node.position`, top left corner               | `node.position`, center. Optional, because a layout can set it.                                                                                                                                   |
| Dagre or ELK with your own glue code           | [`layout`](../guides/layouts.md), for example `createHierarchicalLayout()`                                                                                                                        |
| `nodeTypes`                                    | [`styleRules`](../guides/styling.md), [Canvas visuals](../concepts/custom-canvas-visuals.md), or [`renderNode`](../concepts/react.md#draw-nodes-with-your-own-components) for your own components |
| Built-in `edgeTypes`, for example `smoothstep` | Edge `shape` in the style: `line`, `curve`, `curve-horizontal` or `curve-vertical`                                                                                                                |
| Own components in `edgeTypes`, `BaseEdge`      | [`GraphEdgeLine`](../concepts/custom-canvas-visuals.md#your-own-edges) with `edge.path`                                                                                                           |
| `EdgeLabelRenderer`, buttons on an edge        | [`GraphEdgeContent`](../concepts/custom-canvas-visuals.md#buttons-and-other-content-on-edges)                                                                                                     |
| `markerEnd`                                    | Drawn by default. Set `directed: false` on an edge without an arrow.                                                                                                                              |
| `Handle`                                       | [`GraphRow`](../concepts/react.md#connect-edges-to-rows-inside-a-card) for a row of a card, `edgeAnchors` for other fixed points, or ports in the editing package                                 |
| `parentId` with `type: 'group'`                | [`groups`](../concepts/react.md#group-nodes) on `Graph`                                                                                                                                           |
| `onNodesChange`, `applyNodeChanges`            | Not needed to show, drag or select. Use `onSelectionChange` and `onNodeDragEnd` if your app needs the result.                                                                                     |
| `onNodeClick`, `onNodeDoubleClick`             | Same names, with one event object that contains `nodeId` and `data`                                                                                                                               |
| `fitView`                                      | `fitToViewOnLayout`, and `fitToView()` on the ref. Pass `nodeIds` for some nodes                                                                                                                  |
| `panOnScroll`, `preventScrolling={false}`      | `wheelAction: 'pan'` or `'page'` in `interactive`. See [mouse wheel](../concepts/interactions.md#mouse-wheel-and-trackpad).                                                                       |
| Your own tooltip or hover highlight            | [`tooltip` and `highlightNeighbors`](../concepts/react.md#hover-and-mouse-wheel)                                                                                                                  |
| `useReactFlow()`                               | `useGraphView()` inside `Graph`, or a ref: `useRef<GraphRef>(null)`                                                                                                                               |
| `<Background>`                                 | [`<GraphGrid />`](../guides/editing.md#show-a-grid-behind-the-graph) inside `Graph`                                                                                                               |
| `<MiniMap>`                                    | `<GraphMinimap />` inside `Graph`                                                                                                                                                                 |
| `<Controls>`, `<Panel>`                        | [`<GraphControls />`, `<GraphPanel>`](../concepts/react.md#zoom-buttons-minimap-and-your-own-content)                                                                                             |
| `<NodeToolbar>`                                | [`<GraphToolbar>`](../guides/explore.md#toolbar-at-the-selection), which also works for edges and several nodes                                                                                   |
| Tab moves between nodes, arrows move them      | [Built-in item list](../concepts/accessibility-and-input.md#built-in-item-list): Tab once, then arrows move between items                                                                         |

Open details from `onSelectionChange`. It also reports selection by keyboard,
while `onNodeClick` reports pointer input only.

## Convert your data

Copy this function into your app. It leaves positions out, so that a
GraphSpotlight layout can arrange the graph. To keep your own, pass
`keepPositions: true` and turn the layout off. `fitToViewOnLayout` then fits
the first view:

```tsx
<Graph
  graph={graph}
  layout={null}
  fitToViewOnLayout={{ padding: 24, extent: 'rendered' }}
  style={{ height: 400 }}
/>
```

<<< ../../examples/migrations/react-flow/convert.ts

Two things need a decision:

- A label that is a React element cannot be drawn on a Canvas. The function
  uses the node ID instead.
- Parent nodes become ordinary nodes, and their children keep their place. Turn
  parents into [`groups`](../concepts/react.md#group-nodes) if you want boxes that
  close.

## The same graph before and after

Both versions arrange six services, color them by status, show the selected
service and add one more. They share this data:

::: details data.ts
<<< ../../examples/migrations/react-flow/data.ts
:::

Before, with React Flow and Dagre:

<<< ../../examples/migrations/react-flow/before.tsx

After:

```sh
npm install @graphspotlight/react @graphspotlight/layouts @graphspotlight/engine
```

<<< ../../examples/migrations/react-flow/after.tsx

## What behaves differently

- **Adding a node.** The React Flow version runs Dagre again, and nodes can
  move. `graphUpdatePolicy="preserve"` keeps every known node where it is and
  puts the new one next to its neighbor, in the direction that the edges already
  have. It can land outside the visible area.
  Call `runLayout()` on the ref when you want a fresh arrangement.
- **State.** Positions and selection live in the graph view, not in your
  `nodes` array. Read positions from the engine's
  [snapshot](../concepts/graph-data.md#json-and-snapshots) before you save them.
- **Stable props.** Keep `graph` and `styleRules` outside the component or
  memoize them, as you do with `nodeTypes`. Built-in layouts and themes can be
  written inline.
- **Look.** Nodes are circles with the label below. Set `shape` to
  `rounded-rect` for boxes. CSS classes on nodes have no effect.
- **Tests.** A node on the Canvas is not a DOM element. Tests can read and
  select nodes through the built-in item list, which is hidden from view.

## Checked versions

Checked on December 23, 2026 with `@xyflow/react` 13.1.0, `@dagrejs/dagre` 3.1.5
and React 19.3.1. Older React Flow versions use partly different names; see the
[React Flow 13 notes](https://reactflow.dev/whats-new/2026-11-16). For choosing
between the two, read [GraphSpotlight or React Flow](../compare/react-flow.md).
