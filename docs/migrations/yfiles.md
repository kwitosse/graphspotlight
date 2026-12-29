---
title: Migrate From yFiles for HTML
description: Map GraphBuilder, styles, layouts and folding from yFiles for HTML to GraphSpotlight, convert a graph, and see what is missing.
---

# Move from yFiles for HTML

Use this guide when your yFiles app mainly shows a graph that comes from data:
dependencies, data lineage, a network. If people draw diagrams in your app, read
the next section first.

## Stay with yFiles if

- **Layout quality is your product.** yFiles has more layout styles, among them
  series-parallel, and more options for each. The hierarchical layout of GraphSpotlight
  [keeps the known order](../guides/layouts.md#keep-the-order-when-data-changes), pinned
  nodes and [rules for layers](../guides/layouts.md#rules-for-layers-and-order), but some
  of these do not work together with open groups or wrapped rows.
- **Edges must follow strict routing rules.** Our
  [router](../concepts/obstacle-routing.md) leads edges around nodes, with right
  angles, at 45 degrees or in curves, and joins edges at a common node. It has no
  shared line for edges without a common node. An edge that it cannot route
  becomes a normal line, which can cross a node.
- **You build a diagram editor.** Creating, resizing and connecting items, undo
  and the clipboard are built into yFiles. Our
  [editing package](../guides/editing.md) covers these tasks, but it is
  experimental, and your app builds the controls. People can also move the straight
  parts of [right-angled edges](../guides/editing.md#right-angled-edges).
- **Your tables have nested lanes.** People can move, resize, add and remove
  [rows and columns](../guides/lane-tables.md) here too, but a lane cannot contain
  other lanes.
- **You need a contract.** GraphSpotlight is a public alpha without paid support
  or guaranteed response times. yWorks offers support by its developers.

## What you gain

GraphSpotlight has an MIT license: no license fee, no key and no limit on domains
or developers. The components for React, Vue, Svelte and Angular include a hidden
item list for keyboards and screen readers. Check the terms of your yFiles
license before you plan the switch. An app with a term license may have to stop
using yFiles when the term ends.

## What maps to what

| yFiles for HTML                                        | GraphSpotlight                                                                                                                                                                                                                       |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `new GraphComponent('#graph')`                         | `createGraphEngine({ graph, renderer })`, then `engine.mount(container)`. In React, `<Graph>`                                                                                                                                        |
| `GraphBuilder` with nodes and edges sources            | A plain object `{ nodes, edges }` that you create from your records                                                                                                                                                                  |
| `node.tag`, `edge.tag`                                 | `node.data`, `edge.data`                                                                                                                                                                                                             |
| `node.layout`, upper left corner and size              | `position`, center of the node. The [size](../guides/common-tasks.md#draw-nodes-as-cards) is an attribute.                                                                                                                           |
| `ILabel`, any number for each item                     | One `label`. For more, use [independent labels](../concepts/styling.md#independent-labels-on-one-owner).                                                                                                                             |
| `styleProvider`, `ShapeNodeStyle`, `PolylineEdgeStyle` | [Style rule](../guides/styling.md) that reads the field from `node.data` or `edge.data`                                                                                                                                              |
| Your own `NodeStyleBase` class                         | [Canvas visual](../concepts/custom-canvas-visuals.md) or [HTML card](../concepts/measured-html-nodes.md)                                                                                                                             |
| Arrow in the edge style                                | Drawn by default. Set `directed: false` on an edge without an arrow.                                                                                                                                                                 |
| `HierarchicalLayout`                                   | `createHierarchicalLayout()`. `'left-to-right'` is called `'LR'`.                                                                                                                                                                    |
| `fromSketchMode` with `incrementalNodes`               | `createGraphPositionMemory()` as shown below, or [`createStableHierarchyLayout()`](../concepts/stable-hierarchy-insertion.md) for graphs without cycles                                                                              |
| `layerConstraints`, `sequenceConstraints`              | [`firstLayer`, `lastLayer`, `sameLayer` and `nodeOrder`](../guides/layouts.md#rules-for-layers-and-order) in the hierarchical layout, by node id                                                                                     |
| `criticalEdgePriorities`                               | [`mainPath`](../guides/layouts.md#rules-for-layers-and-order), a list of node ids                                                                                                                                                    |
| `OrganicLayout`                                        | `createForceLayout()`, with `spacing: 'labels'` for a small graph. For stars, chains and rings as clear shapes, alignment, order and nodes of one type together, [`createOrganicLayout()`](../guides/layouts.md#rules-for-a-network) |
| `TreeLayout`, `RadialLayout`, `CircularLayout`         | Tree, radial and circular [layouts](../guides/layouts.md). For assistants and a placement per branch, [`createOrgChartLayout()`](../concepts/structural-layouts.md#organization-charts)                                              |
| `OrthogonalLayout`                                     | [`createOrthogonalLayout()`](../guides/layouts.md#right-angles-without-a-direction). It has no options for ports, edge labels or substructures.                                                                                      |
| `FamilyTreeLayout`                                     | [`createFamilyTreeLayout()`](../concepts/structural-layouts.md#family-trees). An edge connects two partners directly, without a node for the family.                                                                                 |
| `SeriesParallelLayout`                                 | No layout of its own. Use `edgeRouting: 'orthogonal'` in the hierarchical layout.                                                                                                                                                    |
| `EdgeRouter`                                           | [`createObstacleRouter()`](../concepts/obstacle-routing.md), with right angles, `lines: 'octilinear'` or `lines: 'curved'`                                                                                                           |
| `sourceGroupIds`, `targetGroupIds`                     | [`sharedLines`](../guides/layouts.md#one-line-for-several-edges) in the hierarchical layout and in the router, by edge id                                                                                                            |
| `applyLayout()`, `applyLayoutAnimated()`               | `await engine.runLayout()`. [Animation](../concepts/layout-animation.md) is optional.                                                                                                                                                |
| `LayoutExecutorAsync`                                  | [Force layout in a Web Worker](../guides/layouts.md#run-custom-and-incremental-layouts-in-a-worker)                                                                                                                                  |
| `GraphViewerInputMode`                                 | [`attachGraphInput`](../guides/interactions.md)                                                                                                                                                                                      |
| `item-clicked`, `multi-selection-finished`             | `onClick`, `onSelectionChange`                                                                                                                                                                                                       |
| `query-item-tool-tip`, `populate-item-context-menu`    | [`tooltip`](../concepts/interactions.md#tooltips), [`onContextMenu`](../concepts/interactions.md#context-menus) or the [ready-made menu](../guides/explore.md)                                                                       |
| `graphComponent.highlights`                            | `highlightedNodeIds` and `highlightedEdgeIds`. The rest is dimmed.                                                                                                                                                                   |
| Group nodes, `parentIdProvider`                        | [`engine.setViewGroups({ groups })`](../concepts/nested-groups.md)                                                                                                                                                                   |
| `FoldingManager`, `collapse()`, `expand()`             | `collapsedGroupIds` in `setViewGroups`. Edges into a closed group are combined.                                                                                                                                                      |
| `FilteredGraphWrapper`                                 | [`engine.setViewFilters()`](../concepts/composable-views.md) or the [ready-made filter](../guides/explore.md)                                                                                                                        |
| `updateGraph()`                                        | [`reconcileGraph()`](../concepts/data-reconciliation.md) or `loadGraph()`. Changed labels and data are applied too.                                                                                                                  |
| `GraphOverviewComponent`                               | [Minimap](../concepts/minimap.md)                                                                                                                                                                                                    |
| `fitGraphBounds()`                                     | `engine.fitToView({ padding: 24, extent: 'rendered' })`                                                                                                                                                                              |
| `SvgExport`                                            | [`renderer.exportSvg()`](../concepts/svg-export.md), `renderer.exportImage()` for PNG. [`exportGraphPdf()`](../concepts/pdf-export.md) for PDF.                                                                                      |
| `cleanUp()`                                            | Call the function returned by `attachGraphInput`, then `engine.destroy()`                                                                                                                                                            |

## Convert your data

**You use `GraphBuilder`.** Your records already are the data you need. Map them
to nodes and edges as `toGraph` does [below](#the-same-graph-before-and-after).

**People edit the graph, or you load it from a file.** Read the running graph with
this function:

<<< ../../examples/migrations/yfiles/convert.ts

```ts
const { graph, groups, skippedEdges } = fromYFiles<Service>(
  graphComponent.graph,
  { nodeId: (node) => node.tag.id, keepPositions: true }
)
engine.loadGraph(graph)
engine.setViewGroups({ groups })
engine.fitToView({ padding: 24, extent: 'rendered' })
```

- yFiles nodes have no ID. If the tag does not contain one, keep a `Map` from
  node to a number and read it in `nodeId`.
- An edge to a group ends at its box. `skippedEdges` contains edges with a loose
  end, to an empty group, or between a group and its own content.
- Styles, node sizes, ports, bends and further labels are not converted.
- Leave out `keepPositions` and call `engine.runLayout()` to arrange the graph
  again.

Saved GraphML files need the same detour: open them in yFiles, then convert the
running graph. Our [GraphML adapter](../guides/graphml-exchange.md) reads the
graphics of yEd, but not those of yFiles for HTML, and it rejects groups.

## The same graph before and after

Both versions arrange six services from left to right, color them by status,
draw a frame around one team, show the selected service and add one more. They
share this data:

::: details data.ts
<<< ../../examples/migrations/yfiles/data.ts
:::

Before. This listing follows the yFiles 3.1 documentation. We have no yFiles
license, so we did not run it:

```ts
import {
  GraphBuilder,
  GraphComponent,
  GraphViewerInputMode,
  HierarchicalLayout,
  INode,
  LayoutExecutor,
  License,
  ShapeNodeStyle
} from '@yfiles/yfiles'
import license from './license.json'
import { calls, payments, paymentsCall, services, teams } from './data'

License.value = license
LayoutExecutor.ensure()

const details = document.querySelector('#details')!
const add = document.querySelector<HTMLButtonElement>('#add')!
const colors = { ok: '#16a34a', slow: '#d97706', down: '#dc2626' }

const graphComponent = new GraphComponent('#graph')
const builder = new GraphBuilder(graphComponent.graph)

const nodes = builder.createNodesSource(services, (service) => service.id)
nodes.parentIdProvider = (service) => service.team
nodes.nodeCreator.createLabelBinding((service) => service.name)
nodes.nodeCreator.styleProvider = (service) =>
  new ShapeNodeStyle({ shape: 'ellipse', fill: colors[service.status] })

const groups = builder.createGroupNodesSource(teams, (team) => team.id)
groups.nodeCreator.createLabelBinding((team) => team.name)

const edges = builder.createEdgesSource(
  calls,
  (call) => call.from,
  (call) => call.to,
  (call) => call.id
)
builder.buildGraph()
await graphComponent.applyLayoutAnimated({
  layout: new HierarchicalLayout({ layoutOrientation: 'left-to-right' })
})

const inputMode = new GraphViewerInputMode()
inputMode.addEventListener('item-clicked', ({ item }) => {
  if (item instanceof INode && !graphComponent.graph.isGroupNode(item))
    details.textContent = `${item.tag.name}: ${item.tag.status}`
})
graphComponent.inputMode = inputMode

add.addEventListener('click', async () => {
  add.disabled = true
  builder.setData(nodes, [...services, payments])
  builder.setData(edges, [...calls, paymentsCall])
  builder.updateGraph()

  const layout = new HierarchicalLayout({
    layoutOrientation: 'left-to-right',
    fromSketchMode: true
  })
  const layoutData = layout.createLayoutData()
  layoutData.incrementalNodes = (node) => node.tag.id === payments.id
  await graphComponent.applyLayoutAnimated({ layout, layoutData })
})
```

After:

```sh
npm install @graphspotlight/core @graphspotlight/engine \
  @graphspotlight/interactions @graphspotlight/layouts @graphspotlight/renderer
```

<<< ../../examples/migrations/yfiles/after.ts

In React, `<Graph>` replaces the engine, the renderer and `attachGraphInput`, and
draws [groups](../concepts/react.md#group-nodes) with a button to close them. The
[React quickstart](../getting-started/react.md) shows it.

## What behaves differently

- **Records instead of objects.** yFiles gives you `INode` and `IEdge` objects.
  Here you work with IDs: `engine.store.getNode('orders')?.data`.
- **Adding a node.** An incremental yFiles layout makes room and routes the new
  edges. `createGraphPositionMemory` keeps every known node exactly where it is
  and puts the new one next to its neighbor. It makes no room, so check crowded
  graphs. Call `engine.runLayout()` for a fresh arrangement, which can move
  every node.
- **Groups.** A group is a frame around its members, not a node. It has no size
  of its own. To move its members together, let people
  [drag a group by its box](../concepts/nested-groups.md#drag-a-group-by-its-box).
  Only the hierarchical and the automatic layout
  [keep frames apart](../concepts/nested-groups.md#layouts-and-open-groups).
- **Edge labels.** Only the hierarchical layout makes room for them. In the others,
  long labels can overlap nodes or each other.
- **Drawing.** Nodes are painted on a Canvas. SVG templates and CSS rules for
  nodes have to be rewritten.
- **IDs.** `1` and `"1"` are the same ID.

## Checked versions

Checked on December 25, 2026 against the public documentation of yFiles for HTML
3.1, not against the product. The GraphSpotlight version is tested in Chromium.
The converter is tested with a stand-in graph that has the same members. For
prices and terms, read
[GraphSpotlight vs. yFiles for HTML](../compare/yfiles.md).

yFiles is a product of yWorks GmbH, which was not involved in this guide.
