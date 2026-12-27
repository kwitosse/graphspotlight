---
title: Migrate From Cytoscape.js
description: Map elements, styles and layouts to GraphSpotlight, convert your data, or keep Cytoscape.js for analysis. Includes reasons to stay.
---

# Move from Cytoscape.js

Use this guide when your Cytoscape.js app shows dependencies or other networks
in a TypeScript or React app. You can move the view and keep Cytoscape.js for
analysis.

## Stay with Cytoscape.js if

- You use many of its graph algorithms or extensions. GraphSpotlight has a
  smaller [analytics package](../guides/analytics.md) without, for example,
  Markov clustering or Karger–Stein. You can also
  [keep both](#keep-cytoscape-js-for-analysis).
- Your styles are one large stylesheet with selectors, classes and `mapData`.
  Each rule has to be rewritten as a function.
- You use compound nodes with their own styles, classes and events. GraphSpotlight
  draws [groups](../concepts/nested-groups.md) as a box around their members.
  People can [drag the box](../concepts/nested-groups.md#drag-a-group-by-its-box),
  but it is not a node.
- You need a library with a long release history. GraphSpotlight is a public
  alpha.

## What maps to what

| Cytoscape.js                                 | GraphSpotlight                                                                                                        |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `cytoscape({ container, elements })`         | `createGraphEngine({ graph, renderer })`, then `engine.mount(container)`                                              |
| `data.id`, `data.source`, `data.target`      | `id`, `source`, `target` on the node or edge itself                                                                   |
| Other fields in `data`                       | `node.data`, `edge.data`                                                                                              |
| `position`, center of the node               | `position`, center of the node                                                                                        |
| Selector `node[status = "slow"]`             | [Style rule](../guides/styling.md) with `when: (node) => node.data?.status === 'slow'`                                |
| `addClass('faded')` on everything else       | Set `highlightedNodeIds` and `highlightedEdgeIds`. The rest is dimmed.                                                |
| `curve-style: 'bezier'`                      | Edge `shape: 'curve'`. Parallel edges are spread out without it.                                                      |
| `target-arrow-shape`                         | Drawn by default. Set `directed: false` on an edge without an arrow.                                                  |
| Layout `breadthfirst` or the Dagre extension | `createHierarchicalLayout()` or `createTreeLayout()`                                                                  |
| Layout `cose` or `fcose`                     | `createForceLayout()`, with `spacing: 'labels'` for a small graph                                                     |
| Layouts `circle`, `concentric`, `grid`       | Circular, concentric and grid [layouts](../guides/layouts.md)                                                         |
| Layout `preset`                              | Positions in your data and no layout                                                                                  |
| `cy.on('tap', 'node', …)`                    | `onClick` or `onSelectionChange` in [`attachGraphInput`](../guides/interactions.md)                                   |
| Tooltip extension                            | `tooltip` in [`attachGraphInput`](../concepts/interactions.md#tooltips)                                               |
| `userZoomingEnabled: false`                  | `policy: { wheelAction: 'page' }` keeps pinch zoom. `policy: { zoom: false }` turns zooming off.                      |
| `node.closedNeighborhood()`                  | `highlightNeighborhood()` or `store.nodes([id]).neighbors()`. For hover, set `highlightNeighbors: true`.              |
| `cy.$id('orders').data('status', 'down')`    | `engine.store.updateNodeData('orders', { ...data, status: 'down' })`                                                  |
| `cy.add()`, `cy.remove()`                    | [`reconcileGraph()`](../concepts/data-reconciliation.md), `loadGraph()` or `store.addNode()` and `store.removeNode()` |
| `cy.batch()`                                 | `store.applyBatch(operations)`                                                                                        |
| `data.parent`                                | `engine.setViewGroups({ groups })`                                                                                    |
| `cy.fit()`, `cy.animate()`                   | `engine.fitToView()`, `engine.animateViewport()`. Pass `nodeIds` for some nodes                                       |
| `cy.png()`                                   | `renderer.exportImage()`                                                                                              |
| `cy.destroy()`                               | Call the function returned by `attachGraphInput`, then `engine.destroy()`                                             |

## Convert your data

Copy this function into your app. It takes the flat list of elements that you
pass to `cytoscape()`. If yours is grouped, pass
`[...elements.nodes, ...elements.edges]`.

<<< ../../examples/migrations/cytoscape/convert.ts

Positions are left out by default, so that a layout can arrange the graph. Pass
`keepPositions: true` to keep them, and call
`engine.fitToView({ padding: 24, extent: 'rendered' })` instead of `runLayout()`. Selector
styles, classes and `data.parent` are not converted, but every field stays
available in `node.data`.

## The same graph before and after

Both versions arrange six services, color them by status, show the selected
service with its neighbors and add one more. They share this data:

::: details data.ts
<<< ../../examples/migrations/cytoscape/data.ts
:::

Before:

<<< ../../examples/migrations/cytoscape/before.ts

After:

```sh
npm install @graphspotlight/core @graphspotlight/engine \
  @graphspotlight/interactions @graphspotlight/layouts @graphspotlight/renderer
```

<<< ../../examples/migrations/cytoscape/after.ts

In React, `<Graph>` replaces the engine, the renderer and `attachGraphInput`.
The [React quickstart](../getting-started/react.md) shows it.

## Keep Cytoscape.js for analysis

Cytoscape.js runs without a container. Compute there and draw the result here:

```ts
import cytoscape, { type ElementDefinition } from 'cytoscape'

const cy = cytoscape({ headless: true, elements })
const { rank } = cy.elements().pageRank({})
cy.nodes().forEach((node) => {
  node.data('rank', rank(node))
})

const updated = cy.elements().jsons() as unknown as ElementDefinition[]
engine.loadGraph(positions.prepare(fromCytoscape<Service>(updated)))
```

A style rule can then read `node.data.rank`, for example for the node size.
Load the graph again after the next analysis. The two do not follow each other
on their own.

## What behaves differently

- **Parts.** Cytoscape.js is one object. In GraphSpotlight, the engine holds the
  graph, the renderer draws it, a layout places nodes and `attachGraphInput`
  handles the pointer.
- **Adding a node.** The Cytoscape.js version runs its layout again.
  `createGraphPositionMemory` keeps every known node where it is and puts the
  new one next to its neighbor, possibly outside the visible area. Call
  `engine.runLayout()` when you want a fresh arrangement.
- **Queries.** There is no selector language. Filter with a function:
  `store.selectNodes((node) => node.data?.status === 'down')`.
- **IDs.** `1` and `"1"` are the same ID. An edge needs an `id` if you want to
  update it later with `reconcileGraph`.
- **Keyboard and screen readers.** The components for React, Vue, Svelte and
  Angular contain a hidden list of all items. In plain TypeScript, add it with
  [`attachGraphItemList`](../concepts/accessibility-and-input.md#built-in-item-list).

## Checked versions

Checked on December 23, 2026 with Cytoscape.js 3.35.1. For choosing between the
two, read [GraphSpotlight or Cytoscape.js](../compare/cytoscape.md).
