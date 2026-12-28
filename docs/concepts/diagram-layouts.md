---
title: 'Diagram Layouts: Swimlanes, Timeline, Mind Map'
description: Ready-made graph layouts in TypeScript, such as swimlanes, timeline, mind map, fishbone, treemap, clusters, arc diagram and stress.
---

# Diagram layouts

Besides the [general layouts](../guides/layouts.md), GraphSpotlight has a ready-made
layout for many well-known diagrams. Import only the one you need. An app does
not download the others.

```ts
import { createTimelineLayout } from '@graphspotlight/layouts'

const layout = createTimelineLayout({ time: 'date', lane: 'team' })
```

Give the result to `createGraphEngine({ layout })`, or to the `layout` prop in
React, Vue, Svelte and Angular.

<a href="/storybook/?path=/story/graph-builder--build-your-look" target="_self">Build your own look</a>
shows most layouts with the same data and gives you the React code.

## Steps and roles

| Layout                 | Use it for                                                        | Main options                         | Example                                                                                                                 |
| ---------------------- | ----------------------------------------------------------------- | ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| `createColumnsLayout`  | One column per value, sorted so that few lines cross              | `column`, `columnOrder`, `direction` | <a href="/storybook/?path=/story/columns-layout--ingredients-to-days" target="_self">Sort nodes into columns</a>        |
| `createSwimlaneLayout` | A process with one lane per team                                  | `lane`, `step`, `direction`          | <a href="/storybook/?path=/story/swimlane-layout--follow-an-order" target="_self">Give each team a lane</a>             |
| `createLineageLayout`  | One node in the middle, its sources before it, its users after it | `focusId`, `direction`               | <a href="/storybook/?path=/story/lineage-layout--trace-a-table" target="_self">Trace where data comes from and goes</a> |
| `createSnakeLayout`    | A long chain, folded into rows                                    | `order`, `columns`                   | <a href="/storybook/?path=/story/snake-layout--make-chocolate" target="_self">Fold a long process into rows</a>         |

## Trees

| Layout                   | Use it for                                  | Main options               | Example                                                                                                                  |
| ------------------------ | ------------------------------------------- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `createBalloonLayout`    | Every branch in its own circle              | `parentId`                 | <a href="/storybook/?path=/story/balloon-layout--planets-and-moons" target="_self">Give every branch its own circle</a>  |
| `createMindMapLayout`    | Branches on both sides of a topic           | `rootId`, `direction`      | <a href="/storybook/?path=/story/mind-map-layout--plan-a-trip" target="_self">Draw a mind map</a>                        |
| `createIndentedLayout`   | One line per node, like a folder list       | `parentId`, `indent`       | <a href="/storybook/?path=/story/indented-layout--folders-and-files" target="_self">Show a tree like a folder list</a>   |
| `createDendrogramLayout` | A tree with all ends on one line or circle  | `shape`, `direction`       | <a href="/storybook/?path=/story/dendrogram-layout--animal-families" target="_self">Line up the ends of a tree</a>       |
| `createOrgChartLayout`   | A company with assistants and compact teams | `assistant`, `placementOf` | <a href="/storybook/?path=/story/org-chart-layout--teams-and-assistants" target="_self">Give each team its own shape</a> |
| `createFishboneLayout`   | Causes of a problem                         | `parentId`                 | <a href="/storybook/?path=/story/fishbone-layout--bitter-coffee" target="_self">Find the causes of a problem</a>         |

The parent of a node comes from the edges, from parent to child. If your data
names the parent, set `parentId` to that field. With `rootId`, the tree starts at
that node and follows edges in both directions. Cycles are allowed: the first way
to a node counts, and all other edges are still drawn.

## Dates, numbers and distances

| Layout                 | Use it for                                            | Main options                 | Example                                                                                                             |
| ---------------------- | ----------------------------------------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `createTimelineLayout` | Events by date, with lanes                            | `time`, `lane`, `width`      | <a href="/storybook/?path=/story/timeline-layout--programming-languages" target="_self">Place nodes by date</a>     |
| `createScatterLayout`  | Two numbers as axes                                   | `x`, `y`, `xScale`, `yScale` | <a href="/storybook/?path=/story/scatter-layout--weight-and-speed" target="_self">Place nodes by two numbers</a>    |
| `createStressLayout`   | Distances on screen follow the distances of the edges | `distance`                   | <a href="/storybook/?path=/story/stress-layout--cities-from-distances" target="_self">Turn distances into a map</a> |

`positionOf()` of the timeline and the scatter layout tells where a value is, so
that you can draw axes in a [layer](custom-layers.md). In a scatter layout, nodes
with similar numbers can overlap, because moving them would change their meaning.

## Groups and networks

| Layout                   | Use it for                                                                   | Main options                      | Example                                                                                                              |
| ------------------------ | ---------------------------------------------------------------------------- | --------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `createForceAtlasLayout` | Groups and hubs in a large network                                           | `weight`, `linLog`, `gravity`     | <a href="/storybook/?path=/story/force-atlas-layout--forum-topics" target="_self">Find topics in a large network</a> |
| `createOrganicLayout`    | A network with rules: nodes on one line, some left of others, types together | `rows`, `leftToRight`, `together` | <a href="/storybook/?path=/story/organic-rules--line-up-in-a-network" target="_self">Set rules for a network</a>     |
| `createClusterLayout`    | One circle per group, related groups close together                          | `group`, `groupGap`               | <a href="/storybook/?path=/story/cluster-layout--teams-and-mails" target="_self">Keep groups in separate circles</a> |
| `createTreemapLayout`    | Rectangles as large as their values                                          | `value`, `parentId`               | <a href="/storybook/?path=/story/treemap-layout--phone-storage" target="_self">See what takes up the most space</a>  |
| `createHiveLayout`       | One axis per group                                                           | `axis`, `order`                   | <a href="/storybook/?path=/story/hive-layout--who-eats-whom" target="_self">Compare groups on axes</a>               |

## Lines and grids

| Layout                  | Use it for                       | Main options     | Example                                                                                                           |
| ----------------------- | -------------------------------- | ---------------- | ----------------------------------------------------------------------------------------------------------------- |
| `createArcLayout`       | Nodes in a row, edges as arcs    | `order`, `sides` | <a href="/storybook/?path=/story/arc-layout--romeo-and-juliet" target="_self">Draw links as arcs over a line</a>  |
| `createSpiralLayout`    | A long sequence in little space  | `order`          | <a href="/storybook/?path=/story/spiral-layout--olympic-cities" target="_self">Wind a long list into a spiral</a> |
| `createHoneycombLayout` | Many equal nodes, tightly packed | `order`          | <a href="/storybook/?path=/story/honeycomb-layout--busy-servers" target="_self">Fill a honeycomb</a>              |

## Point to your data

Options such as `lane` or `time` take the name of a field in the `data` of a node,
or a function:

```ts
import { createSwimlaneLayout } from '@graphspotlight/layouts'

interface Step {
  team: string
  owner: { office: string }
}

const byTeam = createSwimlaneLayout<Step>({ lane: 'team' })
const byOffice = createSwimlaneLayout<Step>({
  lane: ({ data }) => data?.owner.office
})
```

Prefer the name. In React and Vue, you can then write the layout inline, and the
graph is only arranged again when an option changes. A layout with a function
needs a stable reference, for example from `useMemo`.

## Draw the lanes and areas

Columns, swimlanes, timeline, clusters and treemap know the areas behind their
nodes. `createRegionLayer` draws them with their names:

```ts
import { createRegionLayer } from '@graphspotlight/engine'
import { createClusterLayout } from '@graphspotlight/layouts'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'

const layout = createClusterLayout({ group: 'team' })
const renderer = new CanvasGraphRenderer()
renderer.addLayer(createRegionLayer({ layout }))
```

`fill`, `stroke` and `labels` take a fixed value or a function of the area. To
draw something else, read `layout.getRegions()`. The areas belong to the last run
of the layout. They do not follow a dragged node, so turn dragging off or run the
layout again.

## Node sizes and labels

Each layout keeps nodes apart, except scatter. Sizes come from measured HTML nodes
or from `measureNodes`, as described in [make room for cards](../guides/layouts.md#make-room-for-cards).
Without them, a node counts as 40 by 40. A name below a node is not part of
its size, so raise `nodeGap` for long names.

In a treemap, a node whose value is very small compared with the others can be
larger than its area.

## Curved and bent edges

Arc, columns, dendrogram, fishbone, hive, indented, lineage, org chart and swimlane
bend some of their edges. When someone drags a node, its edges become straight lines until
the layout runs again.

## Large graphs

Most of these layouts place 10,000 nodes in less than half a second. Stress,
force atlas and organic take longer. They work in short steps, so the page keeps responding,
and stop when a newer layout starts. All three return the same picture for the same
graph.
