---
title: GraphSpotlight vs. react-force-graph and reagraph
description: Three ways to show a network in React. react-force-graph for motion and VR, reagraph for WebGL and 3D, GraphSpotlight for reading and exploring.
---

# GraphSpotlight, react-force-graph or reagraph

All three show a network in React with one component. react-force-graph is made for
moving force graphs in 2D, 3D, VR and AR. reagraph draws with WebGL, also in 3D.
GraphSpotlight is made for graphs that people read and explore.

## At a glance

|                             | GraphSpotlight                                                                                                                 | react-force-graph                            | reagraph                                                       |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------- | -------------------------------------------------------------- |
| Status                      | Public alpha                                                                                                                   | Stable releases                              | Stable releases                                                |
| Drawing                     | Canvas, [WebGL experimental](../guides/gpu.md)                                                                                 | Canvas in 2D, WebGL in 3D                    | WebGL                                                          |
| Layouts                     | [Force, hierarchical, tree, radial and more](../guides/layouts.md)                                                             | Force, with levels for graphs without cycles | Force, tree, radial, hierarchical, circular and more, 2D or 3D |
| Names of nodes              | [Drawn. A dense view shows fewer](../concepts/display-detail.md)                                                               | Tooltip. You draw labels yourself            | Drawn, with settings for which to show                         |
| Groups                      | [Nested groups that open and close](../concepts/nested-groups.md)                                                              | None built in                                | Clusters by an attribute, branches that collapse               |
| Ready-made controls         | [Search, filter, details, table, notes, menus and more](../guides/explore.md), minimap, timelines                              | None                                         | Lasso, radial menu, hook for selection                         |
| Keyboard and screen readers | [A list of all nodes and edges](../concepts/accessibility-and-input.md#built-in-item-list)                                     | We found no access to nodes                  | Shortcuts for selection. We found no access to single nodes    |
| Other frameworks            | Plain TypeScript, also [Vue](../concepts/vue.md), [Svelte and Angular](../concepts/svelte-angular.md) as experimental packages | Sister packages for plain JavaScript         | React only                                                     |
| License                     | MIT                                                                                                                            | MIT                                          | Apache 2.0                                                     |

## Choose react-force-graph when

- You want a graph that moves, particles along the lines, or a view in 3D, VR
  or AR.
- You like to draw each node on the canvas yourself.
- A picture of the whole network matters more than reading single names.

[react-force-graph](https://github.com/vasturiano/react-force-graph)

## Choose reagraph when

- You want 3D or WebGL with several layouts, not only a force layout.
- You need groups by an attribute, a lasso and a radial menu, and React is your
  only framework.

[reagraph](https://reagraph.dev/docs) ·
[Layouts](https://reagraph.dev/docs/getting-started/Layouts) ·
[Clustering](https://reagraph.dev/docs/advanced/Clustering) ·
[Selection](https://reagraph.dev/docs/advanced/Selection)

## Choose GraphSpotlight when

- People read names and follow connections, so nodes should not overlap and
  labels should be readable at first sight.
- New data arrives and [known nodes should stay in place](../guides/common-tasks.md#load-more-data-without-moving-the-graph).
  react-force-graph starts its simulation again with new data.
- They search, filter and open details, with a mouse or a keyboard.

GraphSpotlight is an alpha, so its API can still change.
[Install the npm alpha](../getting-started/isolated-consumers.md#run-the-starter-in-a-new-project)
and pin the version.

## Move an existing view

The [migration guide for react-force-graph](../migrations/react-force-graph.md) maps
the props, converts `graphData` and shows the same service map in both libraries.
For reagraph there is no guide yet. Its nodes and edges already use `id`, `label`,
`source` and `target`, so that part carries over. Styles and layouts do not.

## Checked versions

Checked on **December 28, 2026** with `react-force-graph-2d` **1.29.4** and
`reagraph` **4.32.0**. Props and layouts come from the published packages. For
keyboard access, we searched both packages for focusable elements and ARIA
attributes.

[Compare other graph visualization libraries](./index.md)
