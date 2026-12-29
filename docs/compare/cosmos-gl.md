---
title: GraphSpotlight vs. cosmos.gl
description: cosmos.gl shows hundreds of thousands of points on the graphics card. GraphSpotlight is for graphs whose nodes people read. When to use which.
---

# GraphSpotlight or cosmos.gl

cosmos.gl computes and draws a force layout on the graphics card, for hundreds of
thousands of points. GraphSpotlight is for graphs in which people read names and
follow single connections.

## At a glance

|                             | GraphSpotlight                                                                                     | cosmos.gl 3                                                 |
| --------------------------- | -------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| Size                        | [Drawing tested up to 10,000 nodes](../guides/large-graphs.md)                                     | Hundreds of thousands of points and links, says the project |
| Drawing                     | Canvas, [WebGL experimental](../guides/gpu.md)                                                     | WebGL 2                                                     |
| Layouts                     | [Force, hierarchical, tree, radial and more](../guides/layouts.md)                                 | Force on the graphics card, or your own positions           |
| Data                        | Objects with `id`, `label` and your fields                                                         | Number arrays, points by index                              |
| Names of nodes              | [Drawn. A dense view shows fewer](../concepts/display-detail.md)                                   | You draw them. It tells you where sampled points are        |
| Ready-made controls         | [Search, filter, details, table, notes, menus and more](../guides/explore.md), minimap, timelines  | None. Methods find points in an area and neighbors          |
| Keyboard and screen readers | [A list of all nodes and edges](../concepts/accessibility-and-input.md#built-in-item-list)         | We found no access to points                                |
| Frameworks                  | React. [Vue](../concepts/vue.md), [Svelte and Angular](../concepts/svelte-angular.md) experimental | None of its own                                             |
| License                     | MIT                                                                                                | MIT                                                         |

## Choose cosmos.gl when

- You want to show the shape of a very large network or a cloud of embeddings, all
  at once.
- Watching the simulation helps your users to see clusters.
- You are ready to build labels, search and details yourself.

[cosmos.gl](https://github.com/cosmosgl/graph) ·
[What is new in version 3](https://openjsf.org/blog/cosmos-gl-v3)

Cosmograph builds labels and controls on top of this engine. It is a separate
product, free for non-commercial use only.
[Cosmograph licensing](https://cosmograph.app/licensing/)

## Choose GraphSpotlight when

- People ask about single nodes: what is this, what depends on it, how do these
  two connect?
- The direction or the levels of the graph carry meaning.
- The data is large, but people look at a part of it. You can
  [start with groups](../guides/large-graphs.md#start-with-an-overview) and open
  what matters.

GraphSpotlight is an alpha, so its API can still change.
[Install the npm alpha](../getting-started/isolated-consumers.md#run-the-starter-in-a-new-project)
and pin the version.

## Use both

An overview and a reading view can be two steps. Show everything with cosmos.gl, let
people select an area, and open the selected nodes and their edges in
GraphSpotlight. `findPointsInPolygon()` returns the indices of the selected points,
which you map back to your records. We have not built this example.

For networks in between, also look at [Sigma.js](./sigma.md).

## Checked versions

Checked on **December 28, 2026** with `@cosmos.gl/graph` **3.6.2**, its README and its
published type definitions. We did not measure it. The sizes are the project's own
statement.

[Compare other graph visualization libraries](./index.md)
