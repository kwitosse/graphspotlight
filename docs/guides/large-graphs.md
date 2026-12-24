---
title: Show Large Graphs in the Browser
description: 'Settings and patterns for graphs with thousands of nodes: filter and group, run layouts in a worker, hide details and know the limits.'
---

# Show large graphs

Our own performance tests go up to 10,000 nodes and 30,000 edges. That is the
largest size we test, not a promise. Labels, custom drawing, HTML nodes and the
device all change the result, so measure with your data on the devices your
users have.

Up to a few hundred nodes you need none of the settings on this page.

## Show less first

A picture with thousands of labelled nodes is hard to read, however quickly it
is drawn. Start with the part people ask about and let them open the rest.

- [Filter nodes](./common-tasks.md#filter-nodes) by team, type or status. The
  other nodes keep their place.
- [Group related nodes](../concepts/nested-groups.md) and open a group when
  someone needs it.
- [Load neighbors on request](../concepts/data-reconciliation.md#load-neighbors-with-limits)
  instead of sending the whole graph.
- [Search for a node](../concepts/reusable-exploration.md) and show what is
  connected to it.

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

## Try the WebGL renderer

`@graphspotlight/renderer-webgl` draws nodes and edges on the GPU. It is
experimental and does not support every feature of the Canvas renderer. Read the
[feature table](./gpu.md#renderer-feature-matrix) and measure both before you
switch.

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
