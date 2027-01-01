---
title: Show Large Graphs in the Browser
description: 'Settings and patterns for graphs with thousands of nodes: filter and group, run layouts in a worker, hide details and know the limits.'
---

# Show large graphs

Our [benchmarks](../compare/benchmarks.md) draw graphs with up to 10,000 nodes,
arrange up to 100,000 and load up to 1,000,000. These are the sizes we test, not a
promise. Labels, custom drawing, HTML nodes and the device all change the result, so
measure with your data on the devices your users have.

A graph with more than 2,000 nodes opens as [an overview](#start-with-an-overview)
without any setting. Up to a few hundred nodes you need nothing on this page.

## Show less first

A picture with thousands of labelled nodes is hard to read, however quickly it
is drawn. Start with the part people ask about and let them open the rest.

- [Filter nodes](./common-tasks.md#filter-nodes) by team, type or status. The
  other nodes keep their place.
- [Start with an overview](#start-with-an-overview). A graph with more than 2,000
  nodes and no groups does so by itself.
- [Group related nodes](../concepts/nested-groups.md) and open a group when
  someone needs it.
- [Load neighbors on request](../concepts/data-reconciliation.md#load-neighbors-with-limits)
  instead of sending the whole graph.
- [Search for a node](../concepts/reusable-exploration.md) and show what is
  connected to it.

## Start with an overview

`Graph` shows a graph with more than 2,000 nodes as nested groups that all start
closed. Each level has at most 24 groups, so 100,000 nodes open as a picture that
people can read. The number on a group opens it and shows the groups or nodes
inside, and the minus on its box closes it again. The largest groups have a color
each, and everything inside a group shares it.

This happens when the graph arranges itself. A graph with its own `groups`,
`layout`, positions, `viewProjection` or pinned nodes stays as you pass it. The
`overview` prop changes the default, in React, Vue, Svelte and Angular alike:

| `overview`               | Effect                                                        |
| ------------------------ | ------------------------------------------------------------- |
| not set                  | Groups from more than 2,000 nodes on                          |
| `false`                  | Always draws every node                                       |
| `true`                   | Groups from more than 200 nodes on                            |
| `{ groupBy, labels, … }` | The same, with the [options below](#make-the-groups-yourself) |

If you know how your data is divided, name it from the outer level to the inner
one. People recognize their own departments faster than groups of linked nodes:

```tsx
import { Graph } from '@graphspotlight/react'

const departments = ['Shop', 'Finance', 'Support', 'Logistics']
const graph = {
  nodes: Array.from({ length: 3000 }, (_, id) => ({
    id,
    label: `Service ${id}`,
    data: { department: departments[id % 4] }
  })),
  edges: Array.from({ length: 2999 }, (_, id) => ({
    source: id + 1,
    target: Math.floor(id / 3)
  }))
}

export const App = () => (
  <Graph
    graph={graph}
    overview={{ groupBy: [(node) => node.data?.department] }}
    style={{ height: 600 }}
  />
)
```

- **New data.** New nodes join the group with most of their neighbors, and the
  others keep their group and color. A graph with mostly other nodes gets groups of
  its own.
- **The prop can change** at any time. New `groupBy` functions count for the next
  graph, so you can write them inline.
- **Few groups.** Fewer than three groups tell nothing, so every node is drawn.
- **Without a framework**, mount a `createGraphStructure`, which draws the buttons
  of the groups, and call `startInitialLayout(engine)`. `createGraphEngine` takes the
  same `overview` option, and `engine.setOverview()` changes it.
- To style the closed groups or use them together with a layout of your own, make the
  groups yourself.

### Make the groups yourself

`createOverviewGroups` gives you the same groups as data:

```tsx
import { createOverviewGroups } from '@graphspotlight/analytics'
import { createGraphStore } from '@graphspotlight/core'
import { Graph } from '@graphspotlight/react'

const graph = {
  nodes: Array.from({ length: 1000 }, (_, id) => ({ id, label: `Page ${id}` })),
  edges: Array.from({ length: 999 }, (_, id) => ({
    source: id + 1,
    target: Math.floor(id / 3)
  }))
}
const overview = createOverviewGroups(createGraphStore(graph).snapshot())

export const App = () => (
  <Graph graph={graph} {...overview} style={{ height: 600 }} />
)
```

Create it once per graph, outside the component or memoized. In Vue, Svelte and
Angular, pass `groups` and `defaultCollapsedGroupIds` of the result to the inputs
with these names.

- **Groups.** Nodes with many edges between them form a group. It is named after
  its most connected node, such as "Around API". Nodes with a name that others have
  too, such as `index.ts`, come last. Small leftovers go to "Other".
- **Your own names.** If your data has departments and teams, name them from the
  outer level to the inner one. A group that is still too large gets groups
  inside.
- **Amounts.** The area of a closed group grows with the nodes inside, and the
  button on it shows their number. The edge between two closed groups gets wider
  and darker with the edges in it. A filter lowers these amounts, and the button then shows
  for example `+12/340`.
- **Small graphs.** Up to `maxGroupSize` nodes, 200 by default, there are no
  groups and the picture stays as it is.
- **Fewer groups side by side.** `maxGroups` limits the groups of each level, 24 by
  default. `labels` translates the names "Around …" and "Other".

```ts
import { createOverviewGroups } from '@graphspotlight/analytics'
import { createGraphStore } from '@graphspotlight/core'

interface Service {
  department: string
  team?: string
}
const store = createGraphStore<Service>({
  nodes: [{ id: 'api', data: { department: 'Shop', team: 'Checkout' } }],
  edges: []
})
const { groups, defaultCollapsedGroupIds } = createOverviewGroups(
  store.snapshot(),
  {
    groupBy: [(node) => node.data?.department, (node) => node.data?.team],
    labels: {
      around: (node) => `Rund um ${node.label ?? node.id}`,
      other: 'Weitere'
    }
  }
)
```

Without `groupBy`, a graph whose nodes all link to one center, or to nothing, has
no groups to find and stays one picture.

It takes one to two seconds for 100,000 nodes and 200,000 edges and blocks the
page for that time. From a few thousand nodes on, use
`createOverviewGroupsInSlices`. It gives the same groups, but lets the page react
and draw in between. It needs no worker:

```ts
import { createOverviewGroupsInSlices } from '@graphspotlight/analytics'
import { createGraphStore } from '@graphspotlight/core'

const store = createGraphStore({ nodes: [{ id: 'home' }], edges: [] })
const controller = new AbortController()
const overview = await createOverviewGroupsInSlices(store.snapshot(), {
  // Call controller.abort() when nobody needs the result any more.
  signal: controller.signal
})
```

To find a node without opening groups by hand, add
[`<GraphSearch openGroups />` and `<GraphDetails openGroups />`](./explore.md#search).
The search then leads through all closed groups to the node, and the panel names
its neighbors in other groups.

For groups of your own, set `showAmount: true` on each
[group](../concepts/nested-groups.md#show-how-much-a-closed-group-holds) to get
the same sizes and widths.

## Choose a layout for the size

These times are from one run each in Node.js on a cloud computer with four
cores, with generated graphs of 1.5 edges per node. Your graph and computer will
differ, so use them to compare the layouts with each other.

| Layout                                  | 5,000 nodes | 20,000 nodes | 100,000 nodes |
| --------------------------------------- | ----------: | -----------: | ------------: |
| Automatic layout, without a layout prop |       0.4 s |          1 s |           3 s |
| `createForceLayout`                     |         3 s |          1 s |           4 s |
| `createForceAtlasLayout`                |       0.7 s |        1.2 s |           6 s |
| `createStressLayout`                    |       0.3 s |        1.8 s |          14 s |
| `createHierarchicalLayout`              |       1.8 s |          7 s |             – |

- **A network without a direction.** Keep the automatic layout. It is the fastest
  one with room for labels. `createForceAtlasLayout` shows clusters more clearly.
- **Steps, dependencies or a supply chain.** `createHierarchicalLayout` works up
  to about 20,000 nodes. Few people can read such a picture, so first
  [group nodes](#start-with-an-overview) or [filter](./common-tasks.md#filter-nodes).
- **More than 20,000 nodes with a direction.** Use the automatic layout and show
  the direction with arrows, or open one part at a time as a hierarchy.
- **Trees.** `createTreeLayout` and `createRadialLayout` take up to 10,000 nodes.
  [Raise `maxNodes`](../concepts/structural-layouts.md) for more. They run in one
  go: a tree with 20,000 nodes blocks the page for about 0.7 s, with 100,000 for 3 s.

All in the table except `createForceLayout` pause every few milliseconds, so the page
keeps reacting. [`GraphLoading`](./explore.md#show-that-a-large-graph-is-on-its-way)
shows that they run, and can offer a button for the faster automatic layout. Run
`createForceLayout` in a worker, as shown next.

## Run the force layout in a worker

A force layout for many nodes takes time and blocks the page while it runs. The
worker version keeps the page responsive:

```ts
import { createBrowserWorkerForceLayout } from '@graphspotlight/layouts/browser'

const layout = createBrowserWorkerForceLayout({ seed: 42 })

// When the graph is removed:
layout.dispose()
```

Pass it to `Graph` or `createGraphEngine` like any other layout. In React, create
it in an effect and dispose it in the cleanup, as in the
[Next.js example](../getting-started/isolated-consumers.md#next-js-client-recipe).
Your own layouts can [run in a worker](./layouts.md#run-custom-and-incremental-layouts-in-a-worker)
too.

If you already know the positions, for example from an earlier run, save them with
the nodes and pass no layout at all.

## Hide details while zoomed out

Display detail hides labels when the view is dense or zoomed out. Selected and
hovered items keep theirs.

```ts
engine.setDisplayDetail({ mode: 'auto' })
```

In React, get the engine with `ref.current?.getEngine()`. [Display detail](../concepts/display-detail.md)
lists the thresholds.

## Keep the graph object stable

In React, create the graph outside the component or memoize it. A new graph
object loads the data and runs the layout again. If data arrives in steps, set
[`graphUpdatePolicy="preserve"`](./common-tasks.md#load-more-data-without-moving-the-graph),
so known nodes stay where they are.

## What moves while the camera moves

The Canvas renderer does not draw a large graph again for every frame of a pan or
zoom. From 10,000 nodes and edges or 2,000 visible labels on, it moves a picture
of the graph that reaches a little beyond the page. Where drawing turns out to be
slow, for example without a graphics card, it does so from 1,000 nodes and edges
on. Text and lines scale with the picture and are sharp again as soon as the
camera rests for a moment. While you keep moving, the next picture is painted in
small parts ahead of the camera. The first picture is painted while the camera
rests, so a move starts without a pause. It takes a few dozen megabytes on a large
screen and is dropped after a minute without a move. You do not have to turn
anything on.

Hovering, selecting and changing a few items repaints only the parts of the page
that changed. Drawings of your own can
[take part in this](../concepts/custom-canvas-visuals.md).

## Try the WebGL renderer

`@graphspotlight/renderer-webgl` draws nodes and edges on the GPU. It is
experimental and does not support every feature of the Canvas renderer. While the
camera moves over more than 100,000 shapes, it [thins out long
edges](./gpu.md#very-large-graphs) and completes the picture when the camera rests.
Read the [feature table](./gpu.md#renderer-feature-matrix) and measure both before
you switch.

## Know the built-in limits

Some features stop at a fixed size, so that a surprisingly large file does not
freeze the page. You can change most of these limits.

| Feature                                                       | Default limit                 | Highest limit                  |
| ------------------------------------------------------------- | ----------------------------- | ------------------------------ |
| [Live force simulation](../concepts/continuous-simulation.md) | 5,000 nodes and 20,000 edges  | 20,000 nodes and 100,000 edges |
| [Edge bundling](../concepts/edge-bundling.md)                 | 5,000 edges                   | 20,000 nodes and 50,000 edges  |
| [GraphML import](./graphml-exchange.md)                       | 10,000 nodes and 20,000 edges | 20,000 nodes and 50,000 edges  |

## When another library fits better

If your main task is to show one very large network at once, also try
[Sigma.js](../compare/sigma.md), which draws with WebGL by default.
