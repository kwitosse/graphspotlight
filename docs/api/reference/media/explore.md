---
title: Search, Filter and Inspect a Graph
description: Add search, a table, a filter for values and ranges, hidden nodes with undo, colors and groups by data, details, paths, version changes, a history, a menu, notes, a pattern search and questions such as who connects the others to a graph in React, Vue, Svelte, Angular or plain JavaScript.
---

# Search, filter and inspect a graph

These parts let people explore a graph without code of your own. Take only those
you need:

| Part                 | What people do with it                                        |
| -------------------- | ------------------------------------------------------------- |
| `GraphSearch`        | Type a name and jump to the node                              |
| `GraphNeighborhood`  | See only what is within a few steps of a node                 |
| `GraphExpand`        | Load the neighbors of a node and close them again             |
| `GraphFilter`        | Switch values in your data off, or keep a range of numbers    |
| `GraphStylePicker`   | Choose what colors and sizes show, with a legend              |
| `GraphGroupPicker`   | Put nodes with the same value into groups                     |
| `GraphMergedEdges`   | See many edges between two nodes as one line, and open it     |
| `GraphLayoutPicker`  | Arrange the graph in another way, and go back                 |
| `GraphHiddenNote`    | See how many nodes they have hidden, undo it or show all      |
| `GraphPathFinder`    | Pick two or more nodes and see how they are connected         |
| `GraphHistory`       | Go back and forward through everything they did               |
| `GraphSavedViews`    | Save how the graph looks under a name and open it again       |
| `GraphDescription`   | Read the graph in a few sentences                             |
| `GraphTable`         | Sort, compare and copy nodes and edges next to the graph      |
| `GraphAnalysis`      | Ask which nodes connect the others, belong together or more   |
| `GraphPatternFinder` | Find more places like some nodes, or shapes such as triangles |
| `GraphChanges`       | See what is new, gone and different since an older version    |
| `GraphNotes`         | Write notes, sort them and mark them as done                  |
| `GraphDetails`       | Read the data and the neighbors of the selected node          |
| `GraphToolbar`       | Act on what is selected with buttons right beside it          |
| `GraphPopover`       | Read or use your own content right at a node or edge          |
| `GraphContextMenu`   | Open your entries with a right click or a long press          |
| `GraphLoading`       | See that a large graph is on its way                          |

They work with mouse, touch and keyboard, follow the theme and run with every
renderer. <a href="../../storybook/?path=/story/react-building-blocks--explore" target="_self">Try
them in Storybook</a>.

## Add them

Put the parts inside `Graph`:

```tsx
import {
  Graph,
  GraphContextMenu,
  GraphDetails,
  GraphFilter,
  GraphSearch,
  type GraphFilterFacet
} from '@graphspotlight/react'

interface Service {
  team: string
}

const graph = {
  nodes: [
    { id: 'web', label: 'Web shop', data: { team: 'Shop' } },
    { id: 'orders', label: 'Orders', data: { team: 'Shop' } },
    { id: 'ledger', label: 'Ledger', data: { team: 'Finance' } }
  ],
  edges: [
    { id: 'web-orders', source: 'web', target: 'orders' },
    { id: 'orders-ledger', source: 'orders', target: 'ledger' }
  ]
}
const facets: GraphFilterFacet<Service>[] = [
  { label: 'Team', nodeValue: (node) => node.data?.team }
]

export function Services() {
  return (
    <Graph graph={graph} style={{ height: 480 }}>
      <GraphSearch />
      <GraphFilter facets={facets} />
      <GraphDetails />
      <GraphContextMenu
        items={(target) => [
          target.type === 'node' && {
            label: 'Copy name',
            onSelect: () =>
              navigator.clipboard.writeText(String(target.node.label))
          }
        ]}
      />
    </Graph>
  )
}
```

In [Vue](../concepts/vue.md#search-filter-details-and-a-menu) and
[Svelte](../concepts/svelte-angular.md#search-filter-details-and-a-menu) the
components have the same names. In Angular they are `graphspotlight-search`,
`graphspotlight-filter`, `graphspotlight-details`,
`graphspotlight-popover`, `graphspotlight-toolbar`, `graphspotlight-context-menu`,
`graphspotlight-neighborhood`, `graphspotlight-expand`, `graphspotlight-style-picker`,
`graphspotlight-group-picker`, `graphspotlight-layout-picker`, `graphspotlight-merged-edges`,
`graphspotlight-hidden-note`, `graphspotlight-path-finder`,
`graphspotlight-history`, `graphspotlight-saved-views`, `graphspotlight-changes`, `graphspotlight-notes`,
`graphspotlight-analysis`, `graphspotlight-pattern-finder`, `graphspotlight-table`,
`graphspotlight-description` and `graphspotlight-loading`.

Path finding between more than two nodes, questions and patterns also need
`@graphspotlight/analytics`. Install it with `npm install @graphspotlight/analytics`.

## Search

The search finds labels, IDs and the texts and numbers in `data`. It ignores case
and accents, so `muller` finds `Müller`. Arrow keys and Enter choose a result. The
graph then selects it and moves there. If the node is in a closed group, it moves
to the group. With `openGroups`, it opens the group and leads to the node itself,
also through several groups. A node that a filter hides is listed as hidden.

| Option       | What it does                                                   |
| ------------ | -------------------------------------------------------------- |
| `searchText` | Returns the text to search instead of `data`                   |
| `edges`      | Also finds edges                                               |
| `maxResults` | Results in the list at once. Defaults to 8.                    |
| `zoom`       | Zooms in at least this far. Defaults to 1. It never zooms out. |
| `openGroups` | Opens the closed groups around a result. Off by default.       |
| `onResult`   | Reports the chosen item                                        |
| `labels`     | Translates the texts                                           |

A ref has `focus()`, for example for a shortcut.

## Filter

Each entry in `facets` becomes a list with a box per value. `nodeValue` reads a
node and `edgeValue` reads an edge. A list can have both. Return an array for an item with several
values. It shows while one of them is on. An item without a value always shows.

Hidden nodes keep their place and come back there. The filter works together with
`viewFilters` and the [timeline](./timeline.md).

| Option            | What it does                                                                          |
| ----------------- | ------------------------------------------------------------------------------------- |
| `facets`          | The lists. `formatValue` changes the text of a value.                                 |
| `others`          | `fade` keeps filtered items pale. Defaults to `hide`.                                 |
| `hideUnconnected` | Also filters nodes that lose all of their edges through the filter                    |
| `defaultRanges`   | Ranges that start limited, such as `{ Amount: [100, null] }`                          |
| `onRangesChange`  | Reports the limited ranges. Save them to restore them.                                |
| `defaultHidden`   | Values that start switched off, such as `{ Team: ['Shop'] }`                          |
| `defaultOpen`     | Shows the lists from the start. On a narrow graph such as on a phone it starts closed |
| `onHiddenChange`  | Reports the values that are off. Save them to restore them.                           |
| `labels`          | Translates the texts                                                                  |

In Vue, Svelte and Angular, a ref has `getHidden()`, `setHidden()`, `getRanges()` and
`setRanges()`. A graph can have one filter.

### Numbers and dates

For an amount or a date, set `range` on the entry. It then shows bars and two handles
instead of a list:

```tsx
import {
  Graph,
  GraphFilter,
  type GraphFilterFacet
} from '@graphspotlight/react'

interface Transfer {
  amount: number
}

const graph = {
  nodes: [
    { id: 'anna', label: 'Anna' },
    { id: 'ben', label: 'Ben' },
    { id: 'cleo', label: 'Cleo' }
  ],
  edges: [
    { id: 'a', source: 'anna', target: 'ben', data: { amount: 40 } },
    { id: 'b', source: 'ben', target: 'cleo', data: { amount: 900 } }
  ]
}
const facets: GraphFilterFacet<unknown, Transfer>[] = [
  { label: 'Amount', range: true, edgeValue: (edge) => edge.data?.amount }
]

export function Transfers() {
  return (
    <Graph graph={graph} style={{ height: 480 }}>
      <GraphFilter facets={facets} hideUnconnected />
    </Graph>
  )
}
```

People drag a handle, tap the line or use the arrow keys, Page Up, Page Down, Home and
End. Both ends are included. A handle at its end stays open, so larger values in new
data show too. Items without a number always show.

The line is even. If most amounts are small and a few are huge, most bars sit at the
left. Then return the logarithm and turn it back in `formatValue`.
<a href="../../storybook/?path=/story/react-building-blocks--filter-range" target="_self">Try
amounts and dates in Storybook</a>.

## Hide what is in the way

People can hide single nodes, or keep only what they selected. Add the entries to the
context menu, and the note that undoes it:

```tsx
import {
  getHideMenuItems,
  Graph,
  GraphContextMenu,
  GraphHiddenNote
} from '@graphspotlight/react'

const graph = {
  nodes: [
    { id: 'router', label: 'Router' },
    { id: 'printer', label: 'Printer' }
  ],
  edges: [{ id: 'cable', source: 'router', target: 'printer' }]
}

export function Network() {
  return (
    <Graph graph={graph} style={{ height: 480 }}>
      <GraphContextMenu
        items={(target, engine) => getHideMenuItems(engine, target)}
      />
      <GraphHiddenNote />
    </Graph>
  )
}
```

On one of several selected items, the entries apply to the whole selection. On the
background, they undo the last step or show all. Put your own entries into the same
array. The third argument of `getHideMenuItems` translates the texts.

The engine does the same from your own buttons:

| Call                                 | What it does                                             |
| ------------------------------------ | -------------------------------------------------------- |
| `engine.hideItems({ nodeIds })`      | Hides these nodes with their edges. `edgeIds` works too. |
| `engine.showOnlyItems({ nodeIds })`  | Hides everything else                                    |
| `engine.showAllItems()`              | Shows everything again                                   |
| `engine.undoHide()`                  | Undoes the last of these steps                           |
| `engine.getHiddenItems()`            | Returns what is hidden                                   |
| `engine.setHiddenItems({ nodeIds })` | Restores what you stored, without a step to undo         |

In React, the engine comes from `getEngine()` of the ref. `onHiddenItemsChange` of the
note and the engine event `hidden:changed` report each change. A
[saved view](../concepts/saved-views.md) keeps what is hidden.

With `filtered`, the note also tells how many nodes filters, the timeline or a
neighborhood take away, such as "40 of 900 nodes filtered out". Then nobody takes
a part for the whole graph:

```tsx
<GraphHiddenNote filtered />
```

Hidden nodes keep their places, and the camera does not move. They stay hidden when
the data changes, and new nodes show, also after `showOnlyItems`. Filters, the timeline
and the neighborhood work on what is left. The ID of a closed group stands for its
members.
<a href="../../storybook/?path=/story/react-building-blocks--hide-nodes" target="_self">Try
it in Storybook</a>.

To keep the connections that ran through hidden nodes, add
[`viewProjection={bridgeHiddenNodes()}`](./shared-values.md#hide-nodes-and-connect-their-neighbors).

## Color and size by data

`GraphStylePicker` shows two menus with the fields that you offer. A choice colors or
sizes the graph and brings the legend:

```tsx
import {
  Graph,
  GraphStylePicker,
  type GraphStyleField
} from '@graphspotlight/react'

interface Service {
  team: string
  requests: number
}

const graph = {
  nodes: [
    { id: 'web', label: 'Web', data: { team: 'Shop', requests: 900 } },
    { id: 'pay', label: 'Payments', data: { team: 'Finance', requests: 120 } }
  ],
  edges: [{ id: 'web-pay', source: 'web', target: 'pay' }]
}
// Keep the list outside the component.
const fields: GraphStyleField<Service>[] = [
  { label: 'Team', nodeValue: (node) => node.data?.team },
  { label: 'Requests', nodeValue: (node) => node.data?.requests }
]

export function ServiceMap() {
  return (
    <Graph graph={graph} style={{ height: 480 }}>
      <GraphStylePicker fields={fields} connections defaultColorBy="Team" />
    </Graph>
  )
}
```

Numbers and dates get a scale from one color to another. Its legend has two handles
that hide what is outside, and pointing at the scale highlights items with about that
value. Texts get up to six colors for the most common values, and all others are gray.
Only numbers and dates can set the size. A field with `edgeValue` colors edges and sets
their width.

| Option                            | What it does                                                               |
| --------------------------------- | -------------------------------------------------------------------------- |
| `fields`                          | What people can choose. `transform: 'log'` spreads very different amounts. |
| `connections`                     | Also offers the number of edges at a node, with the ID `connections`       |
| `defaultColorBy`, `defaultSizeBy` | The first choice, by `id` or label of the field                            |
| `colors`, `gradient`              | Your own colors for texts, and for the lowest and highest number           |
| `onChoiceChange`                  | Reports `{ colorBy, sizeBy }`, for example to store it                     |
| `labels`                          | Translates the texts                                                       |

For results of an [analysis](./analytics.md), return the value of the node from
`nodeValue`. The choice wins over your `styleRules` for color and size, and `None` gives
your own look back. A graph can have one picker. On a phone it covers much of the
graph, so place it next to the graph there.
<a href="../../storybook/?path=/story/react-building-blocks--style-picker" target="_self">Try
the menus in Storybook</a>.

## Group by data or by selection

`GraphGroupPicker` shows a menu with the fields that you offer. A choice puts nodes with
the same value into one group. A second menu then groups by another field inside of the
first, such as the city within the team. `None` brings the graph back as it was:

```tsx
import {
  getGroupMenuItems,
  Graph,
  GraphContextMenu,
  GraphGroupPicker,
  GraphHistory,
  type GraphGroupField
} from '@graphspotlight/react'

interface Person {
  team: string
  city: string
}

const graph = {
  nodes: [
    { id: 'ada', label: 'Ada', data: { team: 'Design', city: 'Oslo' } },
    { id: 'ben', label: 'Ben', data: { team: 'Design', city: 'Rome' } },
    { id: 'cleo', label: 'Cleo', data: { team: 'Support', city: 'Rome' } }
  ],
  edges: [
    { id: 'ada-ben', source: 'ada', target: 'ben' },
    { id: 'ben-cleo', source: 'ben', target: 'cleo' }
  ]
}
// Keep the list outside the component.
const fields: GraphGroupField<Person>[] = [
  { label: 'Team', nodeValue: (node) => node.data?.team },
  { label: 'City', nodeValue: (node) => node.data?.city }
]

export function Company() {
  return (
    <Graph
      graph={graph}
      interactive={{ regionSelection: {} }}
      style={{ height: 480 }}
    >
      <GraphGroupPicker fields={fields} />
      <GraphContextMenu
        items={(target, engine) => getGroupMenuItems(engine, target)}
      />
      <GraphHistory />
    </Graph>
  )
}
```

`getGroupMenuItems` adds entries to the context menu. They group the selected nodes, name
a group and take it apart. With `regionSelection`, people hold Shift and draw a frame to
select several nodes. The entries also work without the picker. The third argument
translates the texts.

The nodes move to their new places, the selection stays, and `GraphHistory` takes every
step back. A [saved view](../concepts/saved-views.md) keeps the groups.

| Option             | What it does                                                                  |
| ------------------ | ----------------------------------------------------------------------------- |
| `fields`           | What people can group by. Those of a `GraphStylePicker` fit as well.          |
| `defaultGrouping`  | The first choice, such as `{ groupBy: ['Team'] }`, or one that you stored     |
| `onGroupingChange` | Reports `{ groupBy, ownGroups, ungrouped, names }` as plain JSON, to store it |
| `labels`           | Translates the texts                                                          |

- A node without a value stays outside of the groups.
- Every number or date is a group of its own. Return a range such as `0 to 99` from
  `nodeValue` instead. `formatValue` changes the name of a group.
- A choice of a field replaces the `groups` of your app until `None`. Groups from a
  selection come on top of them.
- A graph can have one picker. The boxes and closed groups need the Canvas renderer.

In Vue, Svelte and Angular, a ref has `getGrouping()` and `setGrouping()`.
<a href="../../storybook/?path=/story/react-building-blocks--group-picker" target="_self">Try
it in Storybook</a>, or
<a href="../../storybook/?path=/story/react-building-blocks--group-picker-without-react" target="_self">without
React</a>.

## Merge parallel edges

Payments, calls, mails and flights often connect the same two nodes many times.
`GraphMergedEdges` draws all of them that go in one direction as one line. It gets wider
with their number and says how many there are, such as `Payment ×12`:

```tsx
import {
  getMergeMenuItems,
  Graph,
  GraphContextMenu,
  GraphDetails,
  GraphMergedEdges
} from '@graphspotlight/react'

const graph = {
  nodes: [
    { id: 'ada', label: 'Ada' },
    { id: 'ben', label: 'Ben' }
  ],
  edges: [120, 80, 45].map((amount, index) => ({
    id: `payment-${index}`,
    source: 'ada',
    target: 'ben',
    label: 'Payment',
    data: { amount }
  }))
}

export function Payments() {
  return (
    <Graph graph={graph} style={{ height: 480 }}>
      <GraphMergedEdges />
      <GraphDetails />
      <GraphContextMenu
        items={(target, engine) => getMergeMenuItems(engine, target)}
      />
    </Graph>
  )
}
```

A double click on a line shows each edge, and a double click on one of them merges them
again. `GraphDetails` lists the edges of a selected line, and a press on one opens the
line and selects it. `getMergeMenuItems` offers the same in the context menu, also for the
keyboard and touch. Its third argument translates the texts.

To show what the edges are worth instead of their number, tell the amount:

```tsx
interface Payment {
  amount: number
}

const lines = (
  <GraphMergedEdges<unknown, Payment>
    amount={(edge) => edge.data?.amount}
    label={({ amount }) => `€ ${amount}`}
  />
)
```

When most connections go both ways, such as mails or calls, `bothWays` draws one line for
both directions, with two arrowheads. A selected line lists its edges with their direction
in `GraphDetails`, and your label can count each direction:

```tsx
const calls = (
  <GraphMergedEdges
    bothWays
    label={({ edges }) => {
      const first = edges[0].source
      const there = edges.filter(({ source }) => source === first).length
      return `${there} there, ${edges.length - there} back`
    }}
  />
)
```

| Option           | What it does                                                                       |
| ---------------- | ---------------------------------------------------------------------------------- |
| `by`             | Edges with different values get a line of their own, for example one for each kind |
| `amount`         | What the width stands for. Defaults to the number of edges.                        |
| `label`          | Your own text from `{ edges, amount, value }`, or `false` for none                 |
| `data`           | The `data` of a line, for your style rules, the details and the tooltip            |
| `bothWays`       | One line for both directions, with an arrowhead at each end that an edge leads to  |
| `minEdges`       | Fewer edges than this stay on their own. Defaults to 2.                            |
| `showAmount`     | `false` draws all lines in the same width                                          |
| `doubleClick`    | `false` turns the double click off                                                 |
| `defaultOpened`  | Lines that are open at first                                                       |
| `onOpenedChange` | Reports the open lines. Save them and pass them as `defaultOpened`.                |

- **Your graph stays as it is.** Search still finds each edge, a filter changes the number
  on the line, and `hideItems`, highlights and the selection in your code still take the ids
  of your edges.
- An event such as `onEdgeClick` reports the line. Its edges are in
  `engine.viewSnapshot().mergedEdges.get(id)?.edges`.
- A line has no style of its edges, because they can differ. Give it one with `data` or a
  style rule. The width comes from the merging unless `showAmount` is `false`.
- A line that leads both ways has `directed: false` in the view, so highlights follow it from
  both nodes. Path search and analysis read your graph and see each edge with its own
  direction.
- A line to a closed group shows its number and width as well. It opens with the group. A
  saved view does not keep which lines are open.
- A ref has `open(edgeId)`, `close(edgeId)` and `getOpened()`.

<a href="../../storybook/?path=/story/react-building-blocks--merged-edges" target="_self">Try
it in Storybook</a>.

## Focus on a neighborhood

`GraphNeighborhood` shows what is within a number of steps of a node and hides the
rest. This graph focuses on the node that a person clicks:

```tsx
import { Graph, GraphNeighborhood, type GraphId } from '@graphspotlight/react'
import { useState } from 'react'

const graph = {
  nodes: [
    { id: 'orders', label: 'Orders' },
    { id: 'revenue', label: 'Revenue' },
    { id: 'report', label: 'Sales report' }
  ],
  edges: [
    { id: 'a', source: 'orders', target: 'revenue', directed: true },
    { id: 'b', source: 'revenue', target: 'report', directed: true }
  ]
}

export function Lineage() {
  const [nodeId, setNodeId] = useState<GraphId | null>(null)
  return (
    <Graph
      graph={graph}
      style={{ height: 480 }}
      onNodeClick={(event) => setNodeId(event.nodeId)}
      onCanvasClick={() => setNodeId(null)}
    >
      <GraphNeighborhood nodeId={nodeId} steps={2} direction="out" />
    </Graph>
  )
}
```

| Option          | What it does                                                                        |
| --------------- | ----------------------------------------------------------------------------------- |
| `nodeId`        | The node in the middle. `null` shows the whole graph again.                         |
| `steps`         | How many edges to follow. Defaults to 1. `Infinity` follows them to the end.        |
| `direction`     | `out` finds what the node leads to, `in` what leads to it. Defaults to `both`.      |
| `others`        | `hide` removes everything else from view, `fade` keeps it pale. Defaults to `hide`. |
| `fitToView`     | Moves the camera to the neighborhood, and back at the end. Defaults to true.        |
| `onFocusChange` | A `GraphHistory` went to another neighborhood. Keep it in your state.               |

Edges with `directed: false` count in both directions. Nodes keep their places,
and at the end the camera returns to where it was.

Steps follow only what the filter, `viewFilters` and the
[timeline](./timeline.md) leave visible. If one of them hides the node itself, the
graph is empty until the node is back. While the data has no such node, the whole
graph shows. A closed group shows when one of its members is near enough. Its ID
as `nodeId` stands for all of its members.

A graph can have one neighborhood. With `fade`, a highlight from
`highlightNeighbors` or `highlight` comes first.
<a href="../../storybook/?path=/story/react-building-blocks--neighborhood" target="_self">Try
the steps and directions in Storybook</a>.

## Find the path between two nodes

`GraphPathFinder` is a button with a panel. People click two nodes in the graph, or
type their names, and see how they are connected. Everything else fades:

```tsx
import { Graph, GraphPathFinder } from '@graphspotlight/react'

const graph = {
  nodes: [
    { id: 'web', label: 'Web' },
    { id: 'orders', label: 'Orders' },
    { id: 'payments', label: 'Payments' }
  ],
  edges: [
    { id: 'a', source: 'web', target: 'orders', directed: true },
    { id: 'b', source: 'orders', target: 'payments', directed: true }
  ]
}

export function CallPaths() {
  return (
    <Graph graph={graph} style={{ height: 480 }}>
      <GraphPathFinder direction="out" maxSteps={6} />
    </Graph>
  )
}
```

The shortest path comes first, and two buttons lead through the others. On narrow
screens, the panel then sits along the bottom. The list below
names every node on the way. If there is no path, the panel says why: nothing connects
the two, the shortest one has too many steps, it only leads against the arrows, or a
filter hides a part of it.

A path into a closed group leads to that group, and the list names the node and the
group. With `openGroups`, a press on the node opens the group.

| Option                 | What it does                                                          |
| ---------------------- | --------------------------------------------------------------------- |
| `sourceId`, `targetId` | The two ends. A new value opens the panel.                            |
| `connect`              | Lets people pick more than two nodes. Pass `connectNodes`, see below. |
| `moreIds`              | More nodes to connect with the two ends                               |
| `direction`            | `out` follows the arrows, `in` goes against them. Defaults to `both`. |
| `weight`               | What an edge costs, a number from 0. The least sum then wins.         |
| `formatWeight`         | Text for the sum, such as `12 ms`                                     |
| `maxSteps`             | Most edges in a path. No limit by default.                            |
| `maxPaths`             | Most paths to go through. Defaults to 10.                             |
| `fitToView`            | Moves the camera to each path. Defaults to true.                      |
| `openGroups`           | A press on a node of the path opens the closed groups around it       |
| `defaultOpen`          | Shows the panel from the start                                        |
| `onPathChange`         | Reports `{ sourceId, targetId, path }`. `path` is null without one.   |
| `labels`               | Translates the texts                                                  |

Define `weight` outside the component, because a new function searches again. A ref has
`open({ sourceId, targetId })` and `close()`, for example for a menu entry. A graph can
have one path finder. It follows what filters leave visible. The search runs in the
page, so in graphs with 100,000 nodes it can take one or two seconds.
<a href="../../storybook/?path=/story/react-building-blocks--find-path" target="_self">Try
it in Storybook</a>.

### Connect more than two nodes

How are five people connected? Pass `connectNodes` of the analysis package, and the
panel gets a button "Add a node":

```tsx
import { connectNodes } from '@graphspotlight/analytics'
import { Graph, GraphPathFinder } from '@graphspotlight/react'

const graph = {
  nodes: ['Ada', 'Ben', 'Cleo', 'Dan', 'Eva'].map((id) => ({ id, label: id })),
  edges: [
    { id: 'a', source: 'Ada', target: 'Dan' },
    { id: 'b', source: 'Ben', target: 'Dan' },
    { id: 'c', source: 'Cleo', target: 'Dan' },
    { id: 'd', source: 'Ada', target: 'Eva' }
  ]
}

export function CommonContact() {
  return (
    <Graph graph={graph} style={{ height: 480 }}>
      <GraphPathFinder
        connect={connectNodes}
        sourceId="Ada"
        targetId="Ben"
        moreIds={['Cleo']}
      />
    </Graph>
  )
}
```

With more than two nodes, the panel shows a small set of edges that connects them all.
The chosen nodes come first in the list, then those in between. If nothing in view
connects some of them, the panel names them. With `direction="out"`, the edges lead from
the first node to all others. `maxSteps` and `maxPaths` only count for two nodes.
`onPathChange` then also reports `moreIds` and
`connection: { nodeIds, edgeIds, weight, parts }`, and `path` is null.

For paths without a panel, use `findPaths` or `connectNodes` of the
[analysis](./analytics.md) package.

## Jump along a line

In a large graph, a line often ends outside the view. `showOtherEnd` moves the camera to
that end, keeps the zoom and selects the node there. Call it when someone clicks a line:

```tsx
import { useState } from 'react'
import { showOtherEnd } from '@graphspotlight/engine'
import { Graph, GraphControls, type GraphRef } from '@graphspotlight/react'

const graph = {
  nodes: [
    { id: 'paris', label: 'Paris', position: { x: 0, y: 0 } },
    { id: 'warsaw', label: 'Warsaw', position: { x: 3000, y: -400 } }
  ],
  edges: [{ id: 'line', source: 'paris', target: 'warsaw' }]
}

export function Trains() {
  const [view, setView] = useState<GraphRef | null>(null)
  return (
    <Graph
      graph={graph}
      style={{ height: 480 }}
      onReady={setView}
      onEdgeClick={({ edgeId, worldPoint }) => {
        const engine = view?.getEngine()
        if (engine) showOtherEnd(engine, edgeId, { from: worldPoint })
      }}
    >
      <GraphControls showFullScreen />
    </Graph>
  )
}
```

- When both ends are in view, the camera goes to the end that is further from the click.
- A second click on the same line leads back.
- `select: false` leaves the selection alone. It returns the node, or `null` when the line
  is hidden.

It works with every framework, because it needs only the engine. `showFullScreen` adds a
button for full screen, which shows the graph together with its panels. iPhones have no
full screen for web pages, so the button is missing there.
<a href="../../storybook/?path=/story/follow-lines--jump-to-other-end" target="_self">Try both in Storybook</a>.

## Look closer with a lens

`attachGraphLens` adds a round lens that follows the mouse. It shows the graph below it
larger, with names that have no room in the whole picture, and the camera stays where it
is:

```ts
import { attachGraphLens, type GraphEngine } from '@graphspotlight/engine'

export const addLens = (engine: GraphEngine) =>
  attachGraphLens(engine, { magnification: 3, size: 240 })
```

Call it once the graph is on the page, for example in `onReady`. It returns a function that
takes the lens away. Clicks go through it to the item in its middle. People who use a finger or
the keyboard do not get a lens, so keep zoom buttons. The lens draws nodes, edges and
names. For own drawings, pass it a `renderer` with the same options as that of the graph.
HTML cards do not appear in it.
<a href="../../storybook/?path=/story/lens--look-closer" target="_self">Try it in Storybook</a>.

## Turn nodes and edges off

`attachDisabledItems` fades nodes and edges and takes them out of clicks, hover, dragging,
the selection with a frame and the order of the keyboard. They stay in the picture and in
the layout:

```ts
import { attachDisabledItems, type GraphEngine } from '@graphspotlight/engine'

interface Seat {
  taken: boolean
}

export function turnOffTakenSeats(engine: GraphEngine<Seat>) {
  const disabled = attachDisabledItems(engine, {
    node: ({ data }) => data?.taken === true
  })
  return disabled
}
```

- Edges at a disabled node are disabled too. `edge` turns off single ones.
- New data counts at once. When your functions would answer differently for another reason,
  call `disabled.update({ node })`. `disabled()` turns everything on again.
- `fade: false` keeps the look, so that you can style the items yourself.
- What is selected already stays selected.

A screen reader does not hear about disabled items. When people need to know why one is
off, say it in the text next to the graph.
<a href="../../storybook/?path=/story/ferry-routes--mark-and-turn-off" target="_self">Try it in Storybook</a>.

## Go back and forward

`GraphHistory` adds two arrows and a list of steps. A step is what a person did: opened a
group, grouped nodes, set a filter, focused on a node, found a path, asked a question, searched for a pattern, hid something, selected something
or moved the view.

```tsx
<GraphHistory />
```

The arrows are in the middle of the upper edge. In a tree that would cover the root, so
choose a corner as `position` there.

Small moves of the camera belong to the step before them. After going back, something
new replaces the later steps. With the focus on the graph, the keys `<` and `>` do the
same as the arrows.

| Option            | What it does                                                                                                                                                                                |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `parts`           | What makes a step: `groups`, `neighbors`, `grouping`, `filter`, `focus`, `path`, `changes`, `analysis`, `pattern`, `merged`, `hidden`, `selection` and `camera`. All by default. Read once. |
| `maxSteps`        | Most steps to keep. Defaults to 50.                                                                                                                                                         |
| `keys`            | `false` turns the two keys off                                                                                                                                                              |
| `defaultState`    | Steps that you stored                                                                                                                                                                       |
| `onHistoryChange` | Reports `{ steps, current }` after each change                                                                                                                                              |
| `labels`          | Translates the texts. `step` names a step in your words.                                                                                                                                    |

If your app keeps the closed groups, the selection or the neighborhood in its own state,
it hears about each step through the event that it already uses, such as
`onCollapsedGroupsChange` or `onFocusChange`.

The history does not touch your data or the places of nodes. The undo of a
[graph editor](./editing.md) stays independent of it.

A ref has `back()`, `forward()`, `goTo(index)`, `clear()`, `getState()` and `setState()`.
The state is plain JSON, so you can store it next to a
[saved view](../concepts/saved-views.md). Restore the saved view first, then the steps:

```ts
import type { GraphHistoryRef, GraphHistoryState } from '@graphspotlight/react'

export function restore(steps: GraphHistoryRef, stored: GraphHistoryState) {
  steps.setState(stored)
  // Shows the graph as it was in that step.
  steps.goTo(stored.current)
}
```

<a href="../../storybook/?path=/story/react-building-blocks--exploration-history" target="_self">Try
it in Storybook</a>.

## Describe the graph in words

`Graph` gives screen readers a short text with its name. You do not have to add
anything:

> 8 nodes and 7 edges. 1 group: Coast (2 nodes). Most connected: Millbrook (3 edges),
> Easton (3 edges). Most arrows point right. The longest chain has 5 steps, from
> Springwell to Sandy Bay.

The text follows filters, groups and new data. To show it to everyone, add
`GraphDescription`. This one stands below the graph:

```tsx
import { Graph, GraphDescription, type GraphRef } from '@graphspotlight/react'
import { useState } from 'react'

const graph = {
  nodes: [
    { id: 'spring', label: 'Spring' },
    { id: 'sea', label: 'Sea' }
  ],
  edges: [{ id: 'river', source: 'spring', target: 'sea', directed: true }]
}

export function River() {
  const [view, setView] = useState<GraphRef | null>(null)
  return (
    <>
      <Graph graph={graph} style={{ height: 480 }} onReady={setView} />
      <GraphDescription view={view} />
    </>
  )
}
```

To write the text yourself, for example in another language, pass a function as `text`.
It gets the numbers and names:

```tsx
<Graph
  graph={graph}
  style={{ height: 480 }}
  description={{
    text: ({ nodeCount, edgeCount }) =>
      `${nodeCount} Orte und ${edgeCount} Flüsse.`
  }}
/>
```

`GraphDescription` has the same `text`. Pass `description={false}` to `Graph` for no
text.
<a href="../../storybook/?path=/story/react-building-blocks--describe-graph" target="_self">Try
it in Storybook</a>.

## Table next to the graph

A graph shows how things are connected. A table is better for sorting, comparing and
copying values. `GraphTable` stands next to `Graph` and gets its view:

```tsx
import { useState } from 'react'
import { Graph, GraphTable, type GraphRef } from '@graphspotlight/react'

interface Supplier {
  country: string
  staff: number
}

const graph = {
  nodes: [
    { id: 'alu', label: 'Alu North', data: { country: 'Norway', staff: 1300 } },
    { id: 'tube', label: 'Tube & Co', data: { country: 'Italy', staff: 85 } }
  ],
  edges: [{ id: 'alu-tube', source: 'alu', target: 'tube' }]
}

export function Suppliers() {
  const [view, setView] = useState<GraphRef<Supplier> | null>(null)
  return (
    <div
      style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', height: 480 }}
    >
      <Graph<Supplier> graph={graph} onReady={setView} />
      <GraphTable view={view} />
    </div>
  )
}
```

One button shows the nodes, the other the edges. The columns are the name and the
texts, numbers and dates in `data`. A press on a heading sorts by it, a second one
turns the order round, and a third one goes back to the order of the data.

- The table lists what the graph shows. Filters, a timeline and hidden nodes take
  rows away. What a filter, a path or a neighborhood fades is not in the table
  either.
- Both share the selection. When you select a node, the table scrolls to its row. The
  boxes, <kbd>Shift</kbd> and <kbd>Ctrl</kbd> or <kbd>⌘</kbd> select several rows.
- A double click moves the camera to a row. The button **Show in graph** moves it to
  all selected rows, also on touch screens.
- **Copy** puts the rows on the clipboard, ready to paste into a spreadsheet. **Save as
  CSV** makes a file. Both contain all rows of the table in their order, with plain
  numbers. A text that a spreadsheet would run as a formula gets an apostrophe in
  front.
- Nodes in a closed group stay in the table, and their rows select the group. With
  `openGroups`, a double click opens it.

Choose the columns yourself to leave out fields, compute values or add units:

```tsx
import type { GraphTableNodeColumn } from '@graphspotlight/react'

const nodeColumns: GraphTableNodeColumn<Supplier>[] = [
  { label: 'Supplier', value: (node) => node.label },
  {
    label: 'Staff',
    value: (node) => node.data?.staff,
    text: (node) => `${node.data?.staff ?? 0} people`
  }
]
```

`value` sorts and goes into copies, `text` is what the cell shows. The columns of
edges get `(edge, source, target)`. Define columns outside of your component, because
new ones read all rows again.

| Option                       | What it does                                                         |
| ---------------------------- | -------------------------------------------------------------------- |
| `nodeColumns`, `edgeColumns` | Your own columns. `false` leaves out the nodes or the edges.         |
| `defaultItems`               | `edges` shows the edges first                                        |
| `defaultSort`                | `{ column: 'Staff', direction: 'descending' }`, by the label or `id` |
| `openGroups`                 | A double click opens closed groups. Off by default.                  |
| `zoom`                       | Zooms in to at least this value for a single row. Defaults to 1.     |
| `fileName`                   | Name of the CSV file                                                 |
| `labels`                     | Translates the texts                                                 |

With the keyboard, the table is one stop for the Tab key. The arrow keys, Home, End,
Page up and Page down move between cells, Space selects a row, Enter moves the camera
there, and <kbd>Ctrl</kbd> + <kbd>A</kbd> selects all rows.

The table fills its parent, so give that a height. Only the rows in sight are in the
page, so 10,000 rows stay smooth. Browsers limit how tall an element can be, so do not
show more than about 300,000 rows.
<a href="../../storybook/?path=/story/react-building-blocks--table" target="_self">Try
the table in Storybook</a>.

## Changes between two versions

`GraphChanges` shows people what is different from an earlier version, for example since
the last release. Pass that version as `before`. The graph itself is the later one:

```tsx
import { Graph, GraphChanges } from '@graphspotlight/react'

const january = {
  nodes: [
    { id: 'shop', label: 'Shop', data: { servers: 2 } },
    { id: 'mail', label: 'Mail', data: { servers: 1 } }
  ],
  edges: [{ id: 'shop-mail', source: 'shop', target: 'mail' }]
}
const april = {
  nodes: [
    { id: 'shop', label: 'Shop', data: { servers: 5 } },
    { id: 'queue', label: 'Queue', data: { servers: 1 } }
  ],
  edges: [{ id: 'shop-queue', source: 'shop', target: 'queue' }]
}

export function SinceJanuary() {
  return (
    <Graph graph={april} style={{ height: 480 }}>
      <GraphChanges before={january} />
    </Graph>
  )
}
```

New items are green with a plus, removed ones red with a minus, and changed ones amber
with a ≠. Removed edges are dashed. Everything else fades.

- Removed nodes appear pale at their old place, or near their former neighbors when the
  graph has a new arrangement. They are only in the picture. Your data, layouts, search
  and saved views do not contain them.
- The arrows go from change to change, and the camera follows when one is out of sight.
  For a changed item, the panel names each field with its old and its new value.
- **Before**, **Both** and **After** switch between the versions. Every node keeps its
  place. **Before** shows the old names and the old styles from your rules.
- A press on **Changes** opens the list of all changes. There, people can also show or
  hide what is unchanged.
- A closed group shows how many changes are inside. A press on one in the list leads to
  the group, and with `openGroups` it opens.
- A filter hides removed items, too. The panel says when a change is hidden.
- Exported pictures show the marks as well.

The IDs of nodes and edges connect the two versions. Edges without an ID are compared by
their ends. For the earlier version, you can also keep a snapshot of the graph:

```ts
const before = engine.snapshot()
```

Keep the same object for the same version, because a new one compares again. By default,
everything in `data` and `attributes` counts, and places never do. Choose the fields
yourself to leave out what changes all the time:

```tsx
import type { GraphItem } from '@graphspotlight/react'

interface Service {
  servers: number
  importedAt?: string
}

const fields = (item: GraphItem<Service>) =>
  item.type === 'node' ? { servers: item.node.data?.servers } : null
```

| Option             | What it does                                                                         |
| ------------------ | ------------------------------------------------------------------------------------ |
| `fields`           | The values to compare and to show. Define it outside of the component.               |
| `formatValue`      | Your own text for a value, for example a date or a price                             |
| `defaultVersion`   | `before`, `both` or `after`. Defaults to `both`.                                     |
| `defaultUnchanged` | `show`, `fade` or `hide` for everything unchanged. Defaults to `fade`.               |
| `openGroups`       | Going to a node opens the closed groups around it. Off by default.                   |
| `defaultOpen`      | Shows the list from the start. On a narrow graph such as on a phone it starts closed |
| `labels`           | Translates the texts                                                                 |

`onChangesChange` reports the IDs of all differences. A ref has `next()`, `previous()` and
`setVersion()` for your own buttons. To compare in your own code without a picture, use
[`compareGraphSnapshots`](../concepts/version-comparison.md).
<a href="../../storybook/?path=/story/react-building-blocks--changes" target="_self">Try
it in Storybook</a>.

## Ask questions about the graph

`GraphAnalysis` offers questions in plain words, such as which nodes connect the
others. The answer colors and sizes the graph. A sentence says what the numbers mean,
and a list leads to the first ten:

```tsx
import {
  createConnectorsQuestion,
  createGroupsQuestion,
  createWeakPointsQuestion
} from '@graphspotlight/analytics'
import { Graph, GraphAnalysis } from '@graphspotlight/react'

const graph = {
  nodes: [
    { id: 'web', label: 'Web' },
    { id: 'orders', label: 'Orders' },
    { id: 'ledger', label: 'Ledger' }
  ],
  edges: [
    { id: 'web-orders', source: 'web', target: 'orders' },
    { id: 'orders-ledger', source: 'orders', target: 'ledger' }
  ]
}
// Keep the list outside the component.
const questions = [
  createConnectorsQuestion(),
  createWeakPointsQuestion(),
  createGroupsQuestion({ question: 'Which services belong together?' })
]

export function ServiceMap() {
  return (
    <Graph graph={graph} style={{ height: 480 }}>
      <GraphAnalysis questions={questions} />
    </Graph>
  )
}
```

People download only the questions that you list. `@graphspotlight/analytics` has eight:

| Function                    | Question                               | What the graph shows                               |
| --------------------------- | -------------------------------------- | -------------------------------------------------- |
| `createConnectionsQuestion` | Which nodes have the most connections? | Number of neighbors                                |
| `createConnectorsQuestion`  | Which nodes connect the others?        | Share of the shortest routes through a node        |
| `createLinksQuestion`       | Which edges link the groups?           | Share of the shortest routes along an edge         |
| `createInfluenceQuestion`   | Which nodes are the most influential?  | PageRank, which follows the direction of edges     |
| `createWeakPointsQuestion`  | Which nodes must not fail?             | How many others lose the rest without a node       |
| `createCoreQuestion`        | Where is the graph most tightly knit?  | Core number, for up to 100,000 nodes               |
| `createGroupsQuestion`      | Which nodes belong together?           | Groups with many edges inside and few between them |
| `createPartsQuestion`       | Is everything connected?               | The separate parts                                 |

`label`, `question` and `meaning` put them in your words or language. The questions about
influence and groups take a `weight` for each edge.

- **Only what shows counts.** The answer leaves out what a filter, a path or a
  neighborhood hides or fades, and says so: _Exact · 40 visible of 120 nodes_. It comes
  anew when the filter or the data changes. If the last run took more than a second,
  people get a button for that instead.
- **It says how sure it is.** Routes are counted exactly for up to 2,000 nodes. In larger
  graphs, they are estimated from 256 nodes, and the panel says _Estimate_. `samples`
  changes that number.
- **The page stays usable.** The work runs in short slices, and people can stop it.
- **It works with the other parts.** With a [style picker](#color-and-size-by-data), the
  answer is one more entry there, and choices of a person come back afterwards. A
  [table](#table-next-to-the-graph) gets a column with the numbers, which is also in the
  CSV file. A [history](#go-back-and-forward) goes back to the last question.

| Option            | What it does                                                                                      |
| ----------------- | ------------------------------------------------------------------------------------------------- |
| `questions`       | What people can ask                                                                               |
| `defaultQuestion` | ID of the question that is answered at first, such as `connectors`                                |
| `openGroups`      | A press on a node in a closed group opens the group. Otherwise, it leads to the group.            |
| `zoom`            | Zooms in to at least this value on the way to a single item. Defaults to 1.                       |
| `onAnswerChange`  | Reports `{ questionId, answer }` with each new answer. Both are null when there is none any more. |
| `labels`          | Translates the texts of the panel                                                                 |

A ref has `ask(questionId)` and `getQuestion()`, for your own buttons. `ask(null)` takes
the answer away.

Your own question is an object with a function, which can also ask a server:

```tsx
import type { GraphAnalysisQuestion } from '@graphspotlight/react'

interface Service {
  errors: number
}

const mostErrors: GraphAnalysisQuestion<Service> = {
  id: 'errors',
  label: 'Errors',
  question: 'Where do the most errors happen?',
  run: (graph) => ({
    nodeValues: graph.nodes.map(({ id, data }) => [id, data?.errors ?? 0]),
    meaning: 'The number says how many requests failed today.',
    certainty: 'exact'
  })
}
```

Give one of `nodeValues`, `edgeValues` and `nodeGroups`. The second argument has a
`signal` that aborts when a person stops or asks something else. For a function that
takes long, use [a worker](./analytics.md#run-a-long-analysis-in-a-worker). To style the
graph with a result in code, see [Analyze dependencies](./analytics.md).

A graph can have one panel. The answer has the ID `analysis:` and the ID of the question
in the choice that a style picker reports.
<a href="../../storybook/?path=/story/react-building-blocks--analysis" target="_self">Try
the questions in Storybook</a>.

## Find more places like this

Two customers share an address and an account. Where else does that happen? People select
the nodes, open `GraphPatternFinder` and press **Find more like this**. The graph fades
everything but the places with the same structure, and two arrows go from one to the next:

```tsx
import {
  createRingSearch,
  createTriangleSearch,
  findPatternInSlices
} from '@graphspotlight/analytics'
import { Graph, GraphPatternFinder } from '@graphspotlight/react'

const graph = {
  nodes: [
    { id: 'Ada', label: 'Ada', data: { type: 'customer' } },
    { id: 'Ben', label: 'Ben', data: { type: 'customer' } },
    { id: 'Cleo', label: 'Cleo', data: { type: 'customer' } },
    { id: 'Dan', label: 'Dan', data: { type: 'customer' } },
    { id: 'Elm Street', label: 'Elm Street', data: { type: 'address' } },
    { id: 'Mill Lane', label: 'Mill Lane', data: { type: 'address' } }
  ],
  edges: [
    { id: 'a', source: 'Ada', target: 'Elm Street' },
    { id: 'b', source: 'Ben', target: 'Elm Street' },
    { id: 'c', source: 'Cleo', target: 'Mill Lane' },
    { id: 'd', source: 'Dan', target: 'Mill Lane' }
  ]
}
// Keep the list outside the component.
const shapes = [createTriangleSearch(), createRingSearch()]

export function Customers() {
  return (
    <Graph graph={graph} style={{ height: 480 }}>
      <GraphPatternFinder find={findPatternInSlices} shapes={shapes} />
    </Graph>
  )
}
```

The panel lists the fields in the data. A person chooses which of them must be equal in
every place, and whether the direction of the edges counts. At first, it is the field that
says what kind of node or edge something is, such as `type` or `category`. A node without
a value fits everywhere. When someone selects edges, only those count.

`shapes` need no selection. People download only those that you list:

| Function               | What it finds                                                                                                  |
| ---------------------- | -------------------------------------------------------------------------------------------------------------- |
| `createTriangleSearch` | Three nodes that are all connected with each other                                                             |
| `createStarSearch`     | A node with neighbors that have no other edge. `minLeaves` is 3.                                               |
| `createRingSearch`     | A way back to the first node, over 4 to 6 nodes. With `directed`, it follows the edges, and starts at 3 nodes. |
| `createChainSearch`    | A row of nodes without a branch. `minNodes` is 4.                                                              |
| `createPatternSearch`  | [A pattern of your own](./analytics.md#find-a-pattern)                                                         |

`label` and `meaning` put them in your words.

- **Only what shows counts.** Places with hidden or faded nodes are left out. The search
  runs again when a filter or the data changes. It also looks into closed groups.
- **It says when something is missing.** _The first 1,000 places. There are more._ means
  that `maxMatches` is reached. In a very large graph, the search can end early, and says so.
- **The page stays usable.** The work runs in short slices. The code loads when the
  panel first opens.
- **A [history](#go-back-and-forward) knows it.** One step back ends the search.

| Option          | What it does                                                                                           |
| --------------- | ------------------------------------------------------------------------------------------------------ |
| `find`          | Does the search. `findPatternInSlices`, or your own function, which can ask a server.                  |
| `shapes`        | Shapes that people can search for                                                                      |
| `fields`        | What can have to be equal: `{ id, label, nodeValue, edgeValue }`. Defaults to the fields in your data. |
| `defaultFields` | IDs of the fields that must be equal at first. For edges, a field in the data is `edge:type`.          |
| `maxMatches`    | Most places to find. Defaults to 1,000.                                                                |
| `fitToView`     | `false` keeps the camera where it is                                                                   |
| `openGroups`    | A press on a node in a closed group opens the group. Otherwise, it leads to the group.                 |
| `defaultOpen`   | Shows the panel from the start                                                                         |
| `onMatchChange` | Reports `{ nodeIds, shapeId, matches, status, index }`, or null without a search                       |
| `labels`        | Translates the texts of the panel                                                                      |

A ref has `open(target)` and `close()`, for your own buttons and
[menu entries](#context-menu). `open({ nodeIds })` finds more places like these nodes, and
`open({ shapeId: 'rings' })` searches for a shape.

A graph can have one of these panels. For the places alone, use
[`findPattern`](./analytics.md#find-a-pattern).
<a href="../../storybook/?path=/story/react-building-blocks--find-pattern" target="_self">Try
it in Storybook</a>.

## Let people choose the layout

`GraphLayoutPicker` shows a small list of layouts. The nodes move to their new places, and
**Original** brings back the graph as it was, with everything that someone moved by hand:

```tsx
import { Graph, GraphLayoutPicker } from '@graphspotlight/react'

const services = {
  nodes: ['Web', 'App', 'API', 'Orders', 'Mail'].map((name) => ({
    id: name,
    label: name
  })),
  edges: [
    { source: 'Web', target: 'API' },
    { source: 'App', target: 'API' },
    { source: 'API', target: 'Orders' },
    { source: 'Orders', target: 'Mail' }
  ]
}

export function Services() {
  return (
    <Graph graph={services} style={{ height: 480 }}>
      <GraphLayoutPicker />
    </Graph>
  )
}
```

| Choice         | Good for                                                                                    |
| -------------- | ------------------------------------------------------------------------------------------- |
| `'top-down'`   | What comes first and what follows, along the direction of the edges                         |
| `'left-right'` | The same from left to right, for long names                                                 |
| `'rings'`      | How far everything is from one node: the selected one, or the one with the most connections |
| `'circle'`     | Cycles, and who has the most connections                                                    |
| `'organic'`    | Which nodes belong together                                                                 |

Each layout loads only when someone chooses it. **Organic** is in the list only when your
graph has a `layout` of its own, because it is the automatic one. With more than 5,000 nodes,
**Top to bottom** and **Left to right** are left out, because they take several seconds or
longer. All of them keep open groups together.

- A press on the current layout arranges the graph again, for example around another
  selected node.
- New data stays in the chosen layout, and nodes move as little as possible.
- With `GraphHistory`, each choice is one step. `GraphSavedViews` stores it in each view.

To choose the list yourself, or to add a layout of your own, pass `layouts`:

```tsx
import {
  GraphLayoutPicker,
  type GraphLayoutChoice,
  type GraphLayoutName
} from '@graphspotlight/react'
import { createGridLayout } from '@graphspotlight/layouts'

const layouts: readonly (GraphLayoutName | GraphLayoutChoice)[] = [
  'left-right',
  'rings',
  {
    id: 'grid',
    label: 'Grid',
    hint: 'Everything in rows',
    layout: () => createGridLayout()
  }
]

export const ServiceLayouts = () => <GraphLayoutPicker layouts={layouts} />
```

| Option           | What it does                                                                         |
| ---------------- | ------------------------------------------------------------------------------------ |
| `layouts`        | The list. `layout` can load code, such as `() => import(...)`                        |
| `defaultChoice`  | The layout to start with, for example one that you stored                            |
| `onChoiceChange` | Reports the ID of the new layout, or `null` for the original one                     |
| `layoutOptions`  | How a layout runs. `{ animate: false }` puts the nodes in place at once              |
| `defaultOpen`    | Shows the list from the start. On a narrow graph such as on a phone it starts closed |
| `labels`         | Translates the texts                                                                 |
| `onError`        | Receives the error of a layout that failed. The graph stays as it was                |

A ref has `getChoice()` and `setChoice(id)`, for buttons of your own.
<a href="../../storybook/?path=/story/react-building-blocks--layout-picker" target="_self">Try
the layouts in Storybook</a>.

## Saved views

`GraphSavedViews` lets people save how the graph looks under a name, and come back to it
with one press. Your app stores the views:

```tsx
import {
  Graph,
  GraphFilter,
  GraphSavedViews,
  type GraphNamedView
} from '@graphspotlight/react'

const shop = {
  nodes: [
    { id: 'web', label: 'Web', data: { team: 'Shop' } },
    { id: 'orders', label: 'Orders', data: { team: 'Shop' } },
    { id: 'bank', label: 'Bank', data: { team: 'Money' } }
  ],
  edges: [
    { source: 'web', target: 'orders' },
    { source: 'orders', target: 'bank' }
  ]
}
const stored: GraphNamedView[] = JSON.parse(
  localStorage.getItem('shop views') ?? '[]'
)

export function Shop() {
  return (
    <Graph graph={shop} style={{ height: 480 }}>
      <GraphFilter<{ team: string }>
        facets={[{ label: 'Team', nodeValue: (node) => node.data?.team }]}
      />
      <GraphSavedViews
        defaultViews={stored}
        onViewsChange={(views) =>
          localStorage.setItem('shop views', JSON.stringify(views))
        }
      />
    </Graph>
  )
}
```

A view holds closed groups, hidden items, the selection, the places of the nodes, pins and
the camera. It also holds what people chose in the other parts on this page, such as a
filter, a path or an analysis. It does not hold your data:

- New nodes stay where they are, and what is gone is left out.
- A view from a large screen shows the same part of the graph on a small one.
- A color or size that someone chose in `GraphStylePicker` is not part of a view.

The chosen view has **Update**, **Rename** and **Delete**. After a view opens, **Go back**
shows the graph as it was before. With `GraphHistory`, opening a view is one step.

| Option          | What it does                                                                         |
| --------------- | ------------------------------------------------------------------------------------ |
| `defaultViews`  | The views to start with                                                              |
| `defaultViewId` | Opens this view once the graph is there, for example from a link                     |
| `onViewsChange` | Reports all views after each change, as plain JSON                                   |
| `readOnly`      | People can open views, but not change them                                           |
| `positions`     | With `false`, nodes stay where they are, and a new view is much smaller              |
| `defaultOpen`   | Shows the list from the start. On a narrow graph such as on a phone it starts closed |
| `labels`        | Translates the texts                                                                 |

A ref has `save(name)`, `open(id)`, `getViews()` and `setViews(views)`, for example for
views that come from your server later. With the places, a view of 1,000 nodes takes about
25 KB. To store a view without this list and with your own filters, see
[save and restore a view](../concepts/saved-views.md).
<a href="../../storybook/?path=/story/react-building-blocks--saved-views" target="_self">Try
the saved views in Storybook</a>.

## Notes

`GraphNotes` shows notes in the graph and lists all of them. People write notes at a node,
an edge or a place, filter them by type and state, sort them, and mark them as done:

```tsx
import {
  createGraphAnnotations,
  Graph,
  GraphNotes,
  type GraphNoteType
} from '@graphspotlight/react'
import { useState } from 'react'

const plan = {
  nodes: [
    { id: 'stage', label: 'Stage' },
    { id: 'power', label: 'Power' }
  ],
  edges: [{ id: 'cable', source: 'power', target: 'stage' }]
}
const types: GraphNoteType[] = [
  { id: 'risk', name: 'Risk', color: '#b91c1c' },
  { id: 'question', name: 'Question', color: '#1d4ed8' }
]

export function Plan() {
  const [notes] = useState(() => createGraphAnnotations())
  return (
    <Graph graph={plan} style={{ height: 480 }}>
      <GraphNotes notes={notes} types={types} author="Mira" />
    </Graph>
  )
}
```

- **Add note** writes to the selected node or edge, or to the middle of the view.
- Every note has a number, in the list and in the graph. A press on a note in the graph
  shrinks it to a badge with this number, and another press opens it. People drag a note
  to move it, or press **Move** in the list.
- A press on a row leads to the place of the note. The list says when its node is hidden
  or no longer in the graph.
- A note that is done gets a check mark and shrinks.
- The choices of type and state apply to the graph as well, also to exported pictures. A
  picture shows a small badge as a badge, so open the notes that should be readable.
- A deleted note comes back with **Undo**, until the next one is deleted.

The notes belong to your app. `notes.subscribe` tells about every change, and
`notes.capture()` gives them as JSON. To store them together with the view, see
[save notes with the view](../concepts/annotations.md#save-notes-with-the-view). Accounts and
sharing are up to your app: pass the name of the person as `author`.

| Option         | What it does                                                                         |
| -------------- | ------------------------------------------------------------------------------------ |
| `types`        | Kinds of notes with an `id`, a `name` and a `color`                                  |
| `author`       | Name that new notes get                                                              |
| `readOnly`     | People can read and shrink notes, but not change them                                |
| `defaultState` | Starts with `open` or `done` notes instead of all                                    |
| `defaultSort`  | `number`, `newest`, `type` or `author`                                               |
| `defaultOpen`  | Shows the list from the start. On a narrow graph such as on a phone it starts closed |
| `openGroups`   | Going to a note opens the closed groups around its node                              |
| `formatTime`   | Your own text for the time of a note                                                 |
| `layer`        | Your own layer, when the same notes are also used with the drawing tools             |
| `labels`       | Translates the texts                                                                 |

A ref has `goTo(id)` and `add(anchor)`, for example for an entry in a context menu.
<a href="../../storybook/?path=/story/react-building-blocks--notes" target="_self">Try
the notes in Storybook</a>.

## Details

The panel opens when one node or edge is selected and closes with the selection.
It lists the texts and numbers in `data` and the neighbors, which lead to the next
node. On narrow screens it sits along the bottom.

Neighbors in a closed group are listed as that group. With `openGroups`, the panel
names each of them next to its group, and a press opens the group and leads to the
node.

To show your own content, pass a function:

```tsx
<GraphDetails<Service>>
  {(item) =>
    item.type === 'node' && <a href="/teams">{item.node.data?.team}</a>
  }
</GraphDetails>
```

| Option         | What it does                                                 |
| -------------- | ------------------------------------------------------------ |
| `position`     | Corner of the graph. Defaults to `top-right`.                |
| `fields`       | Lists `data`. Off by default when you pass your own content. |
| `connections`  | Lists the neighbors. On by default.                          |
| `openGroups`   | Names the neighbors in closed groups. Off by default.        |
| `onItemChange` | Reports the shown item, and null when the panel closes       |
| `labels`       | Translates the texts                                         |

## Popover at a node

`GraphPopover` shows your own content right at a node or edge. It stays there while
the camera or the node moves, and never leaves the graph:

```tsx
import { Graph, GraphPopover } from '@graphspotlight/react'

interface Machine {
  room: string
}

const graph = {
  nodes: [
    { id: 'roaster', label: 'Roaster', data: { room: 'Hall 2' } },
    { id: 'mill', label: 'Mill', data: { room: 'Hall 3' } }
  ],
  edges: [{ id: 'belt', source: 'roaster', target: 'mill' }]
}

export function Machines() {
  return (
    <Graph<Machine> graph={graph} style={{ height: 480 }}>
      <GraphPopover<Machine>>
        {(item) =>
          item.type === 'node' ? (
            <button type="button">Reserve in {item.node.data?.room}</button>
          ) : (
            'A conveyor belt'
          )
        }
      </GraphPopover>
    </Graph>
  )
}
```

It opens for the one node or edge that is selected. To decide yourself, for example
for a guided tour, pass `nodeId` or `edgeId`. When a person closes it with the
button or Escape, `onClose` runs: set the ID to `null` there.

| Option             | What it does                                                                                      |
| ------------------ | ------------------------------------------------------------------------------------------------- |
| `nodeId`, `edgeId` | The item it belongs to. `null` closes it. Without both, the selected one.                         |
| `side`             | `top`, `right`, `bottom` or `left`. Defaults to `top`. Without room there, it takes another side. |
| `header`           | Shows the name and a close button. On by default.                                                 |
| `fields`           | Lists `data`. Off by default when you pass your own content.                                      |
| `onClose`          | Reports that a person closed it                                                                   |
| `onItemChange`     | Reports the shown item, and null when the popover closes                                          |
| `labels`           | Translates the texts                                                                              |

While its item is outside of the view, the popover is hidden, unless the keyboard
focus is in it. Without `header`, your content needs its own button to close it,
because touch users have no Escape key.
<a href="../../storybook/?path=/story/react-building-blocks--popover" target="_self">Try
the popover and a tour in Storybook</a>.

Use the popover or the details, not both, because both open for the selected item.
For a short text under the pointer, use the
[tooltip](../concepts/interactions.md#tooltips).

## Context menu

`items` gets the node or edge under the pointer, or `{ type: 'canvas', position }`
for the background, and the engine. It returns the entries:

```tsx
import {
  Graph,
  GraphContextMenu,
  type GraphMenuEntry,
  type GraphMenuTarget
} from '@graphspotlight/react'

const graph = {
  nodes: [
    { id: 'plan', label: 'Plan' },
    { id: 'build', label: 'Build' }
  ],
  edges: [{ id: 'next', source: 'plan', target: 'build' }]
}

const items = (target: GraphMenuTarget): GraphMenuEntry[] =>
  target.type === 'node'
    ? [
        {
          label: 'State',
          items: ['Open', 'Done'].map((state) => ({
            label: state,
            checked: state === 'Open',
            onSelect: () => console.log(target.node.id, state)
          }))
        },
        'separator',
        {
          label: 'Delete',
          shortcut: 'Delete',
          danger: true,
          onSelect: () => console.log('Delete', target.node.id)
        }
      ]
    : []

export function Tasks() {
  return (
    <Graph graph={graph} style={{ height: 480 }}>
      <GraphContextMenu items={items} />
    </Graph>
  )
}
```

The menu opens on a right click, a long press, the menu key and Shift+F10. Without
entries, the browser shows its own menu. Use either this or `onContextMenu`.
<a href="../../storybook/?path=/story/react-building-blocks--context-menu" target="_self">Try
a rich menu in Storybook</a>.

| Entry         | What it does                                                                                                        |
| ------------- | ------------------------------------------------------------------------------------------------------------------- |
| `label`       | The text                                                                                                            |
| `onSelect`    | Runs when a person chooses the entry. The menu has closed by then.                                                  |
| `items`       | Opens a submenu instead: a list, or a function that returns one or loads it. On a small screen, it gets a way back. |
| `icon`        | SVG path data on a 24 x 24 grid, such as an icon of `@mdi/js`, or your own element, see below                       |
| `shortcut`    | Keys such as `Delete`, `Mod+D` or `Shift+E`. `Mod` is ⌘ on Apple devices and Ctrl elsewhere.                        |
| `checked`     | Shows a check mark. `false` keeps its place free.                                                                   |
| `danger`      | Marks an action that destroys something                                                                             |
| `disabled`    | Greys the entry out                                                                                                 |
| `description` | A second line, for example why the entry is disabled                                                                |

`'separator'` draws a line. Empty entries are left out, so you can write conditions
inline, and so are lines that separate nothing.

**Shortcuts** also work while the menu is closed and the graph has the focus. They
then run the entry for the node that the menu would open for. Keys that the graph
uses itself, such as the arrow keys, stay with it. `items` therefore also runs when
a person presses a key, so it should only return entries.

**Entries from a server:** return a promise from `items`, of the menu or of a
submenu. A sign shows until they are there. Shortcuts of such entries only work in
the open menu.

**Your own icons:** in React, `icon` takes an element such as `<Trash />`, and in Vue
`h(Trash)`. Everywhere else, pass a function. It gets an element to draw into and can
return a function that cleans up.

**Your own content** goes above the entries, for example a row of colors:

```tsx
<GraphContextMenu items={items}>
  {(target, close) =>
    target.type === 'node' && <button onClick={close}>Paint it green</button>
  }
</GraphContextMenu>
```

In Vue, it is the slot with `{ target, close }`, in Svelte a snippet with both, and in
Angular an `<ng-template let-target let-close="close">`. Without a framework, `content`
returns an element. Return nothing for no content.

**Your own button:** not everybody finds a right click. A ref has
`open({ type: 'node', id }, button)`, which opens the menu at the button and closes it
with the next press, and `close()`. `onOpenChange` reports both.

**Select alike:** `getSelectMenuItems` adds entries that select everything with the same
value, such as `Select all 12 with Team: Core`, and a node together with its neighbors. On
the background, they select all nodes or the other ones:

```tsx
<GraphContextMenu
  items={(target, engine) => getSelectMenuItems(engine, target)}
/>
```

By default, it takes the texts in `data` that others share, and the label of an edge. To
choose them yourself, pass
`{ fields: [{ label: 'Team', nodeValue: (node) => node.data?.team }] }` as the third
argument. The fields of a `GraphStylePicker` fit as well, and `labels` translates the
texts. On one of several selected items, the entries start from the whole selection. They
select only what the graph shows, and your `onSelectionChange` hears about it. To put them
into a submenu, pass them as its `items`. In a
`GraphToolbar`, pass the first of its items as `target`.

**Save a picture:** `getDownloadMenuItems` adds `Download as PNG`, `Download as SVG` and
`Download as PDF` to the menu of the background. The file shows the whole graph as it looks now, without what
is hidden or filtered out:

```tsx
<GraphContextMenu
  items={(target, engine) =>
    getDownloadMenuItems(engine, target, { fileName: 'services' })
  }
/>
```

The code for PDF files loads with the first PDF. `labels` translates the texts. For other
sizes, see [download a PNG](./common-tasks.md#download-a-png), and for paper sizes and several
pages [PDF export](../concepts/pdf-export.md).

For an entry that pins a node, see
<a href="../../storybook/?path=/story/react-building-blocks--pins" target="_self">the
example in Storybook</a>.

## Toolbar at the selection

`GraphToolbar` shows buttons right at a node, an edge or everything that is
selected. It follows the camera and the nodes, stays inside the graph and keeps off
the names. `items` gets the selected nodes and edges and returns the same entries as
for a [context menu](#context-menu):

```tsx
import {
  Graph,
  GraphToolbar,
  type GraphItem,
  type GraphMenuEntry
} from '@graphspotlight/react'

const graph = {
  nodes: [
    { id: 'plan', label: 'Plan' },
    { id: 'build', label: 'Build' }
  ],
  edges: [{ id: 'next', source: 'plan', target: 'build' }]
}
const trash = 'M6 19a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V7H6zM19 4H5v2h14z'

const buttons = (items: readonly GraphItem[]): GraphMenuEntry[] => [
  {
    label: 'State',
    items: ['Open', 'Done'].map((state) => ({
      label: state,
      onSelect: () => console.log(state, items.length)
    }))
  },
  {
    label: 'Delete',
    icon: trash,
    shortcut: 'Delete',
    danger: true,
    onSelect: () => console.log('Delete', items)
  }
]

export function Tasks() {
  return (
    <Graph graph={graph} style={{ height: 480 }}>
      <GraphToolbar items={buttons} />
    </Graph>
  )
}
```

<a href="../../storybook/?path=/story/react-building-blocks--toolbar" target="_self">Try
it in Storybook</a>.

An entry with an icon shows only the icon. Its label, shortcut and `description`
appear when the mouse rests on it or the keyboard reaches it. An entry with `items`
opens a menu. `checked` marks a button that is on. Return an empty list when there is
nothing to do, and the toolbar stays away. To show it for a single node only, return
`[]` when `items.length` is not 1.

**Keyboard:** Alt+F10 leads from the graph to the buttons, the arrow keys go from one
to the next, and Escape leads back. Shortcuts also work while the graph has the focus.
You can give the same entries to a `GraphContextMenu`: a key then runs its entry once.

**Your own content** goes before the buttons:
`{(items) => <strong>{items.length} selected</strong>}`. In Vue, it is the slot with
`{ items }`, in Svelte a snippet, and in Angular the content of
`graphspotlight-toolbar`, with the items from `itemsChange`.

**For items that nobody has selected**, pass `nodeIds`, `edgeIds` or both. An empty list
closes the toolbar. Shortcuts then only work inside the toolbar.

`side` is the preferred side, `top` by default. A `GraphPopover` for the selected node
also starts at the top, so give one of them another side. Without a framework, use
`attachGraphToolbar(element, engine, options)`.

## Show that a large graph is on its way

The first layout of a few thousand nodes can take seconds. `GraphLoading` shows a
sign and a text until it is done:

```tsx
<Graph graph={graph} style={{ height: 480 }}>
  <GraphLoading labels={{ loading: 'Loading the network' }} />
</Graph>
```

It appears after 300 ms, so small graphs do not flicker. `delayMs` changes that. Your
own children replace the sign and the text. Later layouts do not show it, because
the graph stays visible. While your data loads, show your own message.

If you chose a slow layout, `cancelAfterMs` offers a way out. After that time, a
button stops your layout and lets the automatic layout place the nodes, which takes
a few seconds even for 100,000. `labels.cancel` translates its text, "Use a faster
layout":

```tsx
<Graph graph={graph} layout={layout} style={{ height: 480 }}>
  <GraphLoading cancelAfterMs={3000} />
</Graph>
```

In your own code, `const run = engine.startLayout(layout)` gives you `run.cancel()`.

A custom layout that keeps the page busy also keeps the sign from appearing.
<a href="../../storybook/?path=/story/react-building-blocks--loading" target="_self">See
it with 3,000 nodes</a>.

## Open neighbors

Start with a few nodes and let people grow the graph. `GraphExpand` puts a button on
the node under the pointer and on the selected one. A press or a double click calls your
`load` function, and the neighbors appear beside their node:

```tsx
import { Graph, GraphExpand } from '@graphspotlight/react'

const graph = { nodes: [{ id: 'ada', label: 'Ada' }], edges: [] }

export function People() {
  return (
    <Graph graph={graph} style={{ height: 480 }}>
      <GraphExpand
        load={async ({ node, signal }) => {
          const answer = await fetch(`/api/people/${node.id}/friends`, {
            signal
          })
          return answer.json() // { nodes, edges }
        }}
      />
    </Graph>
  )
}
```

- Everything that was there keeps its place. The camera moves only when new nodes are
  out of view.
- A second press closes the node. What another opened node needs stays.
- Give each edge an `id`. Nodes that are in the graph already are recognized by theirs, and
  your own data always comes first.
- You do not have to add the neighbors to your `graph`. They also stay when you pass a
  new one, as long as it has their node.
- `!` on a node says that loading failed. A press tries again. `onError` of the graph
  gets the error.

People often have more neighbors than fit on a screen. 25 appear at once, and the next
press shows more. If your server also sends them in parts, return `next`:

```ts
import type {
  GraphNeighborRequest,
  GraphNeighbors
} from '@graphspotlight/react'

export async function load({
  node,
  next = 0,
  signal
}: GraphNeighborRequest): Promise<GraphNeighbors> {
  const url = `/api/people/${node.id}/friends?from=${next}`
  const { nodes, edges, total } = await (await fetch(url, { signal })).json()
  const end = Number(next) + nodes.length
  return end < total
    ? { nodes, edges, next: end, remaining: total - end }
    : { nodes, edges }
}
```

| Option           | What it does                                                                                           |
| ---------------- | ------------------------------------------------------------------------------------------------------ |
| `load`           | Returns the neighbors of `node`. `signal` ends requests that nobody needs any more.                    |
| `neighborCount`  | How many neighbors a node has in all. The button then shows `+320`, and it is gone when all are there. |
| `pageSize`       | Most nodes that appear in one step. Defaults to 25.                                                    |
| `buttons`        | `all` puts one on every node, `none` leaves the double click and the menu. Defaults to `active`.       |
| `doubleClick`    | `false` turns the double click off                                                                     |
| `fitToView`      | `false` leaves the camera alone                                                                        |
| `makeRoom`       | Moves other nodes aside where new ones find no place near their node. Off by default.                  |
| `defaultOpened`  | Nodes that are open at first                                                                           |
| `onOpenedChange` | Reports the opened nodes. Save them and pass them as `defaultOpened`.                                  |
| `labels`         | Translates the texts                                                                                   |

A ref has `open(id)`, `close(id)` and `getOpened()`. For a context menu, use
`getExpandMenuItems`:

```tsx
import { getExpandMenuItems, GraphContextMenu } from '@graphspotlight/react'

export const menu = (
  <GraphContextMenu
    items={(target, engine) => getExpandMenuItems(engine, target)}
  />
)
```

With a keyboard, select a node and press Tab to reach its button, or open the menu with
Shift+F10. `GraphHistory` goes back through what people opened. The buttons need the
Canvas or WebGL renderer. The rest works with every renderer.

To arrange the graph again after each step, or to keep all data in your own state, see
[explore step by step](./explore-step-by-step.md).
<a href="../../storybook/?path=/story/react-building-blocks--open-neighbors" target="_self">Try
it with 64 papers</a>, or
<a href="../../storybook/?path=/story/react-building-blocks--open-neighbors-without-react" target="_self">without
React</a>.

## Place them yourself

`GraphSearch`, `GraphFilter`, `GraphStylePicker`, `GraphGroupPicker`, `GraphLayoutPicker`, `GraphHiddenNote`, `GraphPathFinder`,
`GraphHistory`, `GraphSavedViews`, `GraphChanges`, `GraphNotes`, `GraphDescription`, `GraphAnalysis` and `GraphPatternFinder` take a corner as
`position`. Parts in the same corner move below each other, in the order in which you
write them. An open list covers what is below it.

With `static` they stay where you put them, for example together in one `GraphPanel`.
Give that panel the style `{ zIndex: 102 }`, so that an open list covers the details.

To put a part next to the graph, pass it the view from `onReady` as `view`. The popover and the loading sign also need an element with
`position: relative` around them and the graph.
<a href="../../storybook/?path=/story/react-building-blocks--customize-explore" target="_self">See
an adapted example</a>.

## Without a framework

```ts
import {
  createConnectorsQuestion,
  createGroupsQuestion,
  findPatternInSlices
} from '@graphspotlight/analytics'
import {
  attachGraphAnalysis,
  attachGraphChanges,
  attachGraphContextMenu,
  attachGraphDescription,
  attachGraphDetails,
  attachGraphExpand,
  attachGraphFilter,
  attachGraphGroupPicker,
  attachGraphHiddenNote,
  attachGraphHistory,
  attachGraphLayoutPicker,
  attachGraphLoading,
  attachGraphMergedEdges,
  attachGraphNeighborhood,
  attachGraphNotes,
  attachGraphPathFinder,
  attachGraphPatternFinder,
  attachGraphPopover,
  attachGraphSavedViews,
  attachGraphSearch,
  attachGraphStylePicker,
  attachGraphTable
} from '@graphspotlight/engine'
import { createGraphAnnotations } from '@graphspotlight/renderer'

// Empty elements of your page, for example <div id="search"></div>.
const searchElement = document.querySelector<HTMLElement>('#search')!
const filterElement = document.querySelector<HTMLElement>('#filter')!
const detailsElement = document.querySelector<HTMLElement>('#details')!
const noteElement = document.querySelector<HTMLElement>('#note')!
const pickerElement = document.querySelector<HTMLElement>('#picker')!
const groupElement = document.querySelector<HTMLElement>('#groups')!
const layoutElement = document.querySelector<HTMLElement>('#layout')!
const pathElement = document.querySelector<HTMLElement>('#path')!
const tableElement = document.querySelector<HTMLElement>('#table')!
const changesElement = document.querySelector<HTMLElement>('#changes')!
const analysisElement = document.querySelector<HTMLElement>('#analysis')!
const notesElement = document.querySelector<HTMLElement>('#notes')!
const patternElement = document.querySelector<HTMLElement>('#pattern')!
const historyElement = document.querySelector<HTMLElement>('#history')!
const viewsElement = document.querySelector<HTMLElement>('#views')!

const removeSearch = attachGraphSearch(searchElement, engine)
attachGraphFilter(filterElement, engine, {
  facets: [{ label: 'Team', nodeValue: (node) => node.data?.team }]
})
attachGraphDetails(detailsElement, engine)
attachGraphHiddenNote(noteElement, engine)
attachGraphStylePicker(pickerElement, engine, {
  fields: [{ label: 'Team', nodeValue: (node) => node.data?.team }]
})
attachGraphGroupPicker(groupElement, engine, {
  fields: [{ label: 'Team', nodeValue: (node) => node.data?.team }]
})
attachGraphLayoutPicker(layoutElement, engine)
attachGraphMergedEdges(engine)
attachGraphPathFinder(pathElement, engine)
attachGraphHistory(historyElement, engine)
attachGraphSavedViews(viewsElement, engine)
attachGraphTable(tableElement, engine)
// Everything that changes from now on.
attachGraphChanges(changesElement, engine, { before: engine.snapshot() })
attachGraphAnalysis(analysisElement, engine, {
  questions: [createConnectorsQuestion(), createGroupsQuestion()]
})
attachGraphNotes(notesElement, engine, { notes: createGraphAnnotations() })
attachGraphPatternFinder(patternElement, engine, { find: findPatternInSlices })
// Without an element, only screen readers get the text.
attachGraphDescription(null, engine)
attachGraphContextMenu(engine, { items: () => [] })
attachGraphNeighborhood(engine, { nodeId: 'orders', steps: 2 })
attachGraphExpand(engine, {
  load: async ({ node, signal }) =>
    (await fetch(`/api/neighbors/${node.id}`, { signal })).json()
})

// These two belong inside the element of the graph.
const surface = document.querySelector<HTMLElement>('#graph')!
const popover = surface.appendChild(document.createElement('div'))
attachGraphPopover(popover, engine)
const loading = surface.appendChild(document.createElement('div'))
attachGraphLoading(loading, engine)

// Later: remove the search field again.
removeSearch()
```

Each function returns a function that removes the part. Its `update` changes the
options. To place an element of your own, `engine.getItemPlace({ type: 'node', id })`
returns where a node and its name are on screen. The parts set the inline style of their element, so put margins on a
wrapper.
<a href="../../storybook/?path=/story/react-building-blocks--explore-without-react" target="_self">Open
the example without React</a>, or
<a href="../../storybook/?path=/story/react-building-blocks--paths-and-history-without-react" target="_self">the
one with paths and a history</a>.
