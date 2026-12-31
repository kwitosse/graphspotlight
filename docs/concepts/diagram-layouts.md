---
title: 'Diagram Layouts: Swimlanes, Timeline, Sankey'
description: 25 ready-made graph layouts in TypeScript, such as swimlanes, timeline, mind map, Sankey, chord, fishbone, treemap, clusters and arc diagram.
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

| Layout                  | Use it for                                                                        | Main options                         | Example                                                                                                                 |
| ----------------------- | --------------------------------------------------------------------------------- | ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| `createColumnsLayout`   | One column per value, sorted so that few lines cross                              | `column`, `columnOrder`, `direction` | <a href="/storybook/?path=/story/columns-layout--ingredients-to-days" target="_self">Sort nodes into columns</a>        |
| `createSwimlaneLayout`  | A process with one lane per team                                                  | `lane`, `step`, `direction`          | <a href="/storybook/?path=/story/swimlane-layout--follow-an-order" target="_self">Give each team a lane</a>             |
| `createLaneTableLayout` | Rows, columns or both that people can [move and resize](../guides/lane-tables.md) | `table`, `row`, `column`             | <a href="/storybook/?path=/story/lane-editing--plan-a-cafe" target="_self">Change the rows and columns of a table</a>   |
| `createLineageLayout`   | One node in the middle, its sources before it, its users after it                 | `focusId`, `direction`               | <a href="/storybook/?path=/story/lineage-layout--trace-a-table" target="_self">Trace where data comes from and goes</a> |
| `createSnakeLayout`     | A long chain, folded into rows                                                    | `order`, `columns`                   | <a href="/storybook/?path=/story/snake-layout--make-chocolate" target="_self">Fold a long process into rows</a>         |

## Trees

| Layout                   | Use it for                                  | Main options               | Example                                                                                                                  |
| ------------------------ | ------------------------------------------- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `createBalloonLayout`    | Every branch in its own circle              | `parentId`                 | <a href="/storybook/?path=/story/balloon-layout--planets-and-moons" target="_self">Give every branch its own circle</a>  |
| `createMindMapLayout`    | Branches on both sides of a topic           | `rootId`, `direction`      | <a href="/storybook/?path=/story/mind-map-layout--plan-a-trip" target="_self">Draw a mind map</a>                        |
| `createIndentedLayout`   | One line per node, like a folder list       | `parentId`, `indent`       | <a href="/storybook/?path=/story/indented-layout--folders-and-files" target="_self">Show a tree like a folder list</a>   |
| `createDendrogramLayout` | A tree with all ends on one line or circle  | `shape`, `direction`       | <a href="/storybook/?path=/story/dendrogram-layout--animal-families" target="_self">Line up the ends of a tree</a>       |
| `createOrgChartLayout`   | A company with assistants and compact teams | `assistant`, `placementOf` | <a href="/storybook/?path=/story/org-chart-layout--teams-and-assistants" target="_self">Give each team its own shape</a> |
| `createFamilyTreeLayout` | Partners, children and siblings             | `partner`, `born`          | <a href="/storybook/?path=/story/family-tree-layout--two-marriages" target="_self">Draw a family tree</a>                |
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

## Amounts

| Layout               | Use it for                                     | Main options                  | Example                                                                                                     |
| -------------------- | ---------------------------------------------- | ----------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `createSankeyLayout` | Where money, energy or people go, step by step | `value`, `direction`, `align` | <a href="/storybook/?path=/story/sankey-diagram--follow-the-money" target="_self">Draw a Sankey diagram</a> |
| `createChordLayout`  | Amounts in both directions between a few nodes | `value`, `order`              | <a href="/storybook/?path=/story/chord-diagram--who-moves-where" target="_self">Draw a chord diagram</a>    |

`value` is the amount of an edge. See [draw amounts as bands](#draw-amounts-as-bands).

## Groups and networks

| Layout                   | Use it for                                                                                                           | Main options                                | Example                                                                                                              |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `createForceAtlasLayout` | Groups and hubs in a large network                                                                                   | `weight`, `linLog`, `gravity`               | <a href="/storybook/?path=/story/force-atlas-layout--forum-topics" target="_self">Find topics in a large network</a> |
| `createOrganicLayout`    | A network with clear stars, chains and rings, and with rules: nodes on one line, some left of others, types together | `shapes`, `rows`, `leftToRight`, `together` | <a href="/storybook/?path=/story/organic-rules--line-up-in-a-network" target="_self">Set rules for a network</a>     |
| `createOrthogonalLayout` | Schemas and plans with right angles, without a main direction                                                        | `nodeGap`, `edgeGap`                        | <a href="/storybook/?path=/story/orthogonal-layout--shop-tables" target="_self">Draw a schema with right angles</a>  |
| `createClusterLayout`    | One circle per group, related groups close together                                                                  | `group`, `groupGap`                         | <a href="/storybook/?path=/story/cluster-layout--teams-and-mails" target="_self">Keep groups in separate circles</a> |
| `createTreemapLayout`    | Rectangles as large as their values                                                                                  | `value`, `parentId`                         | <a href="/storybook/?path=/story/treemap-layout--phone-storage" target="_self">See what takes up the most space</a>  |
| `createHiveLayout`       | One axis per group                                                                                                   | `axis`, `order`                             | <a href="/storybook/?path=/story/hive-layout--who-eats-whom" target="_self">Compare groups on axes</a>               |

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

## Draw amounts as bands

`createSankeyLayout` and `createChordLayout` place the nodes and calculate the
bands. `createFlowVisuals` draws them. Create both once, outside your component, and
pass them together:

```tsx
import { createFlowVisuals } from '@graphspotlight/engine'
import { createSankeyLayout } from '@graphspotlight/layouts'
import { Graph } from '@graphspotlight/react'

const graph = {
  nodes: [{ id: 'Income' }, { id: 'Home' }, { id: 'Savings' }],
  edges: [
    { source: 'Income', target: 'Home', data: { euros: 1450 } },
    { source: 'Income', target: 'Savings', data: { euros: 1000 } }
  ]
}
const layout = createSankeyLayout({ value: 'euros' })
const visuals = createFlowVisuals({ layout })
const theme = { label: { placement: 'outside' as const } }

export const Budget = () => (
  <Graph
    graph={graph}
    layout={layout}
    visuals={visuals}
    theme={theme}
    fitToViewOnLayout
  />
)
```

- **Sankey:** columns follow the direction of the edges. The height of a node and
  the width of its bands show the amounts on one scale. `breadth` sets the height of
  the largest column. Use `scale` instead if several diagrams must be comparable.
  `column` takes the column from your data, and `align` decides where nodes go that
  fit into several columns.
- **Names:** with `placement: 'outside'` in the label style, they stand next to the
  bars. On a phone they break into lines, so that the bands keep most of the width.
- **Cycles:** the bands with the smallest amounts run back below the picture. See
  <a href="/storybook/?path=/story/sankey-loop--where-bottles-go" target="_self">a loop with refill and recycling</a>.
- **Chord:** the part of the ring shows everything a node sends and receives. Each
  ribbon has the amount of its edge at both ends, and an arrow at its target.
- **Colors:** a band takes the color of the node it comes from. Set `color` to
  `'target'`, `'edge'` or a function, and `opacity` to let crossings show.
- **Amounts:** they must be numbers of 0 or more. An amount of 0 stays in the graph
  but gets no band. An edge from a node to itself counts in a chord diagram and is
  left out of a Sankey diagram.

Hover, selection, search, the keyboard, and PNG, SVG and PDF export work as in every
other view. When someone drags a node, its bands stay attached. The Canvas renderer
draws the bands. The WebGL renderer draws a line along the middle of each band.

To draw the bands yourself, read `layout.getFlows()` and `layout.getArcs()` after a
run.

## Node sizes and labels

Each layout keeps nodes apart, except scatter. Sizes come from measured HTML nodes
or from `measureNodes`, as described in [make room for cards](../guides/layouts.md#make-room-for-cards).
Without them, a node counts as 40 by 40. A name below a node is not part of
its size, so raise `nodeGap` for long names.

Sankey and chord set the drawn size of their nodes. A layout of your own can do that
too: add `nodeSize` to a position. Your data stays unchanged, and the next layout
starts from the usual sizes.

In a treemap, a node whose value is very small compared with the others can be
larger than its area.

## Curved and bent edges

Arc, columns, dendrogram, family tree, fishbone, hive, indented, lineage, org chart, orthogonal and swimlane
bend some of their edges. When someone drags a node, its edges become straight lines until
the layout runs again.

## Large graphs

Most of these layouts place 10,000 nodes in less than half a second. A
family tree of that size takes about two seconds. Stress, force atlas, organic and
orthogonal take longer, too, but they work in short steps, so the page keeps responding,
and stop when a newer layout starts. All of them return the same picture for the same
graph.
