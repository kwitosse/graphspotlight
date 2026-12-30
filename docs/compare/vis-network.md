---
title: GraphSpotlight vs. vis-network
description: vis-network shows a small network that moves, with one options object. GraphSpotlight arranges it once and adds search, filters and React.
---

# GraphSpotlight or vis-network

vis-network turns two arrays into a network that moves like springs. GraphSpotlight
arranges the graph once, keeps it still, and adds the controls people need to
explore it.

## At a glance

|                     | GraphSpotlight                                                                                     | vis-network                                                    |
| ------------------- | -------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| Status              | Public alpha                                                                                       | Stable releases                                                |
| Drawing             | Canvas, [WebGL experimental](../guides/gpu.md)                                                     | Canvas                                                         |
| Layouts             | [Force, hierarchical, tree, radial and more](../guides/layouts.md)                                 | Physics and hierarchical                                       |
| Movement            | Still after the layout. [Live simulation](../concepts/continuous-simulation.md) on request         | Physics runs by default, nodes give way when you drag          |
| Groups              | [Nested groups that open and close](../concepts/nested-groups.md)                                  | Clusters that open                                             |
| Ready-made controls | [Search, filter, details, table, notes, menus and more](../guides/explore.md), minimap, timelines  | Navigation buttons, a toolbar for editing, a panel for options |
| Keyboard            | [Select, move and follow nodes](../concepts/accessibility-and-input.md#built-in-item-list)         | Moves and zooms the view when switched on                      |
| Frameworks          | React. [Vue](../concepts/vue.md), [Svelte and Angular](../concepts/svelte-angular.md) experimental | None of its own                                                |
| License             | MIT                                                                                                | Apache 2.0 or MIT                                              |

## Choose vis-network when

- The movement is the point of your view, or you like to pull at nodes and see
  the rest follow.
- You want a small network on a page with a few lines and one options object.
- People add and edit nodes with a toolbar, and the built-in one is enough.
- You need a stable library that many projects have used for years.

[Network documentation](https://visjs.github.io/vis-network/docs/network/) ·
[Layout options](https://visjs.github.io/vis-network/docs/network/layout.html)

## Choose GraphSpotlight when

- People compare the picture with yesterday's. The same data gives the same
  picture, and [new data does not move known nodes](../guides/common-tasks.md#load-more-data-without-moving-the-graph).
- They look for one node among hundreds, and need search and filters.
- You build with React, Vue, Svelte or Angular.
- Someone uses the graph without a mouse.

GraphSpotlight is an alpha, so its API can still change.
[Install the npm alpha](../getting-started/isolated-consumers.md#run-the-starter-in-a-new-project)
and pin the version.

## Move an existing view

The [migration guide](../migrations/vis-network.md) maps the options, converts your
`DataSet` and shows the same service map in both libraries. You can keep
`vis-data`.

## Checked versions

Checked on **December 28, 2026** with `vis-network` **10.3.18** and its online
documentation. The keyboard options were read from the published package.

[Compare other graph visualization libraries](./index.md)
