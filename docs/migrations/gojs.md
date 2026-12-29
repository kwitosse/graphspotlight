---
title: Migrate From GoJS
description: Map GoJS models, templates, groups and layouts to GraphSpotlight, convert node and link data, and see when to stay with GoJS.
---

# Move from GoJS

Use this guide when your GoJS app mainly shows a graph that comes from data:
dependencies, data lineage, a network. If people draw diagrams in your app, read
the next section first.

## Stay with GoJS if

- **People edit diagrams.** Drawing links, resizing, text editing, a palette and
  undo are part of GoJS. Our [editing package](../guides/editing.md) covers these
  tasks, but it is experimental, and your app builds the controls.
- **Your templates are elaborate.** GoJS nests panels, pictures, buttons and
  text, and binds each property to data. GraphSpotlight has
  [simple shapes](../guides/styling.md) and 15
  [ready-made node styles](../concepts/ready-made-styles.md). Everything else is
  [your own Canvas code](../concepts/custom-canvas-visuals.md), an
  [HTML card](../concepts/measured-html-nodes.md) or
  [your own component](../guides/common-tasks.md#draw-nodes-as-your-own-components)
  in React, Vue, Svelte or Angular.
- **You use special diagrams**, such as sequence diagrams, or links with labels
  that are nodes themselves. Fishbone and tree map
  [layouts](../concepts/diagram-layouts.md) and
  [swimlanes that people edit](../guides/lane-tables.md) exist here too.
- **Links connect to other links.** In GraphSpotlight, an edge connects nodes and
  [groups](../concepts/nested-groups.md#connect-an-edge-to-a-group).
- **You need a contract or a long release history.** GraphSpotlight is a public
  alpha without paid support. Northwoods sells support with its licenses.

A GoJS license does not expire for the version and domain it was issued for. If
your app works and needs no updates, moving saves no license cost.

## What you gain

GraphSpotlight has an MIT license: no license fee, no key, no watermark and no
limit on domains or developers. It has [graph analysis](../guides/analytics.md)
as a package. The components for React, Vue, Svelte and Angular include a hidden
item list for keyboards and screen readers that is on by default. GoJS supports
both as well, with a keyboard mode that you turn on.

## What maps to what

| GoJS                                           | GraphSpotlight                                                                                                                                                 |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `new go.Diagram('graph')`                      | `createGraphEngine({ graph, renderer })`, then `engine.mount(container)`. In React, `<Graph>`                                                                  |
| `GraphLinksModel` with two arrays              | `{ nodes, edges }`                                                                                                                                             |
| `TreeModel` with `parent`                      | The same. Create [one edge for each parent](#convert-your-data).                                                                                               |
| `key`, `from`, `to`                            | `id`, `source`, `target`                                                                                                                                       |
| Other fields of the node data                  | `node.data`                                                                                                                                                    |
| `location`, by default the upper left corner   | `position`, center of the node                                                                                                                                 |
| `nodeTemplate` with bindings                   | `label` and a [style rule](../guides/styling.md) that reads `node.data`                                                                                        |
| `category` with a template map                 | A style rule with `when: (node) => node.data?.category === 'database'`                                                                                         |
| `toArrow`                                      | Drawn by default. Set `directed: false` on an edge without an arrow.                                                                                           |
| `Routing.Orthogonal`, `Routing.AvoidsNodes`    | [`createObstacleRouter()`](../concepts/obstacle-routing.md) after the layout. It does not reroute while you drag.                                              |
| `Curve.Bezier`                                 | Edge `shape: 'curve'`                                                                                                                                          |
| `Curve.JumpOver`                               | [`crossings: { enabled: true }`](../concepts/styling.md#crossing-jumps) on the renderer                                                                        |
| `LayeredDigraphLayout`                         | `createHierarchicalLayout()`. `direction: 0` is `'LR'`, `90` is `'TB'`, `180` is `'RL'`, `270` is `'BT'`.                                                      |
| `TreeLayout`                                   | `createTreeLayout()`, or [`createOrgChartLayout()`](../concepts/structural-layouts.md#organization-charts) for assistants and a shape per branch               |
| The genogram and family tree samples           | [`createFamilyTreeLayout()`](../concepts/structural-layouts.md#family-trees)                                                                                   |
| `ForceDirectedLayout`                          | `createForceLayout()`, with `spacing: 'labels'` for a small graph                                                                                              |
| `CircularLayout`, `GridLayout`                 | Circular and grid [layouts](../guides/layouts.md)                                                                                                              |
| `Group.layout`, one layout for each group      | One layout places all nodes. The hierarchical one takes a [direction per group](../concepts/nested-groups.md#turn-a-group).                                    |
| `isOngoing: false`                             | The default. A layout only runs when you call `engine.runLayout()`. `<Graph>` arranges new graphs on its own.                                                  |
| `ChangedSelection`, `ObjectSingleClicked`      | `onSelectionChange`, `onClick` in [`attachGraphInput`](../guides/interactions.md)                                                                              |
| `toolTip`, `contextMenu`                       | [`tooltip`](../concepts/interactions.md#tooltips), [`onContextMenu`](../concepts/interactions.md#context-menus) or the [ready-made menu](../guides/explore.md) |
| `isHighlighted`                                | `highlightedNodeIds` and `highlightedEdgeIds`. The rest is dimmed.                                                                                             |
| `findNodesConnected()`                         | `highlightNeighborhood()` or `store.nodes([id]).neighbors()`                                                                                                   |
| `isGroup`, `group`                             | [`engine.setViewGroups({ groups })`](../concepts/nested-groups.md)                                                                                             |
| `isSubGraphExpanded`                           | `collapsedGroupIds` in `setViewGroups`. Edges into a closed group are combined.                                                                                |
| `model.set(data, 'status', 'down')`            | `engine.store.updateNodeData('orders', { ...data, status: 'down' })`                                                                                           |
| `mergeNodeDataArray()`, `mergeLinkDataArray()` | [`reconcileGraph()`](../concepts/data-reconciliation.md)                                                                                                       |
| `model.commit()`                               | `store.applyBatch(operations)`                                                                                                                                 |
| `undoManager.isEnabled`                        | [`createEditHistory()`](../guides/editing.md#undo-and-redo), experimental                                                                                      |
| `Overview`, `Palette`                          | [Minimap](../concepts/minimap.md), [`attachNodePalette()`](../guides/editing.md#resize-bend-points-labels-and-palette)                                         |
| `zoomToFit()`                                  | `engine.fitToView({ padding: 24, extent: 'rendered' })`                                                                                                        |
| `makeImage()`, `makeImageData()`               | `renderer.exportImage()`, [`renderer.exportSvg()`](../concepts/svg-export.md), [`exportGraphPdf()`](../concepts/pdf-export.md)                                 |
| `diagram.div = null`                           | Call the function returned by `attachGraphInput`, then `engine.destroy()`                                                                                      |

## Convert your data

Copy this function into your app. It reads the default property names. If your
model uses others, for example through `nodeKeyProperty`, change them here.

<<< ../../examples/migrations/gojs/convert.ts

- Pass `model.nodeDataArray` and `model.linkDataArray`, not the arrays from your
  server. The model has added missing keys.
- Links get an ID when they have a `key`. You need it to update an edge later
  with `reconcileGraph`.
- A link to a group ends at its box. `skippedLinks` contains links with a loose
  end, to an empty group, or between a group and its own content.
- Templates, sizes, ports and link points are not converted. Every field stays
  available in `node.data`.

To keep an existing arrangement, read the centers from the running diagram, and
call `fitToView` instead of `runLayout`:

```ts
const { graph, groups } = fromGoJS(model.nodeDataArray, model.linkDataArray, {
  position: ({ key }) => diagram.findNodeForKey(key)?.actualBounds.center
})
engine.loadGraph(graph)
engine.setViewGroups({ groups })
engine.fitToView({ padding: 24, extent: 'rendered' })
```

A `TreeModel` has no links. Create them from `parent` first:

```ts
const links = model.nodeDataArray
  .filter(({ parent }) => parent !== undefined)
  .map(({ key, parent }) => ({
    key: `${parent}-${key}`,
    from: parent,
    to: key
  }))
```

## The same graph before and after

Both versions arrange six services from left to right, color them by status,
draw a frame around one team, show the selected service and add one more. They
share this data:

::: details data.ts
<<< ../../examples/migrations/gojs/data.ts
:::

Before. This listing follows the GoJS 4.0 documentation. We have no GoJS license,
so we did not run it:

```ts
import * as go from 'gojs'
import { calls, payments, paymentsCall, services } from './data'

const details = document.querySelector('#details')!
const add = document.querySelector<HTMLButtonElement>('#add')!
const colors = { ok: '#16a34a', slow: '#d97706', down: '#dc2626' }

const layout = () =>
  new go.LayeredDigraphLayout({ direction: 0, layerSpacing: 80 })

const diagram = new go.Diagram('graph', { layout: layout() })

diagram.nodeTemplate = new go.Node('Vertical').add(
  new go.Shape('Circle', { width: 40, height: 40, strokeWidth: 0 }).bind(
    'fill',
    'status',
    (status: keyof typeof colors) => colors[status]
  ),
  new go.TextBlock({ margin: 4 }).bind('text')
)
diagram.linkTemplate = new go.Link().add(
  new go.Shape(),
  new go.Shape({ toArrow: 'Standard' })
)
diagram.groupTemplate = new go.Group('Vertical', { layout: layout() }).add(
  new go.TextBlock().bind('text'),
  new go.Panel('Auto').add(
    new go.Shape('Rectangle', { fill: '#eef2ff', stroke: '#a5b4fc' }),
    new go.Placeholder({ padding: 16 })
  )
)

const model = new go.GraphLinksModel(services, calls)
model.linkKeyProperty = 'key'
diagram.model = model

diagram.addDiagramListener('ChangedSelection', () => {
  const service = diagram.selection.first()?.data
  details.textContent = service?.status
    ? `${service.text}: ${service.status}`
    : 'Select a service.'
})

add.addEventListener('click', () => {
  add.disabled = true
  model.startTransaction('add payments')
  model.addNodeData(payments)
  model.addLinkData(paymentsCall)
  model.commitTransaction('add payments')
})
```

After:

```sh
npm install @graphspotlight/core @graphspotlight/engine \
  @graphspotlight/interactions @graphspotlight/layouts @graphspotlight/renderer
```

<<< ../../examples/migrations/gojs/after.ts

In React, `<Graph>` replaces the engine, the renderer and `attachGraphInput`, and
draws [groups](../concepts/react.md#group-nodes) with a button to close them. The
[React quickstart](../getting-started/react.md) shows it.

## What behaves differently

- **Your data is not changed.** GoJS adds missing keys to your objects and can
  write positions back through two-way bindings. GraphSpotlight keeps positions
  in its own store. Read them with
  `snapshotToRawGraph(engine.store.snapshot())`.
- **Adding a node.** GoJS runs its layout again by default.
  `createGraphPositionMemory` keeps every known node where it is and puts the
  new one next to its neighbor. It makes no room, so check crowded graphs. Call
  `engine.runLayout()` for a fresh arrangement.
- **Labels.** The label is drawn below the node and is not part of its size. For
  text inside a box, [draw cards](../guides/common-tasks.md#draw-nodes-as-cards).
- **Groups.** A group is a frame around its members, not a node. Only the
  hierarchical and the automatic layout
  [keep frames apart](../concepts/nested-groups.md#layouts-and-open-groups). To
  move the members together, let people
  [drag a group by its box](../concepts/nested-groups.md#drag-a-group-by-its-box).
- **IDs.** `1` and `"1"` are the same ID. GoJS treats them as two keys.

## Checked versions

Checked on December 25, 2026 against the public documentation of GoJS 4.0, not
against the product. The GraphSpotlight version is tested in Chromium. Look up
license terms on the
[GoJS pricing page](https://gojs.net/latest/pricing).

GoJS is a product of Northwoods Software, which was not involved in this guide.
Still choosing? [Compare GoJS and GraphSpotlight](../compare/gojs.md).
