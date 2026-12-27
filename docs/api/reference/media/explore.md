---
title: Search, Filter and Inspect a Graph
description: Add search, a filter for values and number ranges, hidden nodes with undo, colors by data, details, a popover and a menu to a graph in React, Vue, Svelte, Angular or plain JavaScript.
---

# Search, filter and inspect a graph

These parts let people explore a graph without code of your own. Take only those
you need:

| Part                | What people do with it                                     |
| ------------------- | ---------------------------------------------------------- |
| `GraphSearch`       | Type a name and jump to the node                           |
| `GraphNeighborhood` | See only what is within a few steps of a node              |
| `GraphFilter`       | Switch values in your data off, or keep a range of numbers |
| `GraphStylePicker`  | Choose what colors and sizes show, with a legend           |
| `GraphHiddenNote`   | See how many nodes they have hidden, undo it or show all   |
| `GraphDetails`      | Read the data and the neighbors of the selected node       |
| `GraphPopover`      | Read or use your own content right at a node or edge       |
| `GraphContextMenu`  | Open your entries with a right click or a long press       |
| `GraphLoading`      | See that a large graph is on its way                       |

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
`graphspotlight-popover`, `graphspotlight-context-menu`,
`graphspotlight-neighborhood`, `graphspotlight-style-picker`,
`graphspotlight-hidden-note` and `graphspotlight-loading`.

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

| Option            | What it does                                                       |
| ----------------- | ------------------------------------------------------------------ |
| `facets`          | The lists. `formatValue` changes the text of a value.              |
| `others`          | `fade` keeps filtered items pale. Defaults to `hide`.              |
| `hideUnconnected` | Also filters nodes that lose all of their edges through the filter |
| `defaultRanges`   | Ranges that start limited, such as `{ Amount: [100, null] }`       |
| `onRangesChange`  | Reports the limited ranges. Save them to restore them.             |
| `defaultHidden`   | Values that start switched off, such as `{ Team: ['Shop'] }`       |
| `defaultOpen`     | Shows the lists from the start                                     |
| `onHiddenChange`  | Reports the values that are off. Save them to restore them.        |
| `labels`          | Translates the texts                                               |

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

| Option      | What it does                                                                        |
| ----------- | ----------------------------------------------------------------------------------- |
| `nodeId`    | The node in the middle. `null` shows the whole graph again.                         |
| `steps`     | How many edges to follow. Defaults to 1. `Infinity` follows them to the end.        |
| `direction` | `out` finds what the node leads to, `in` what leads to it. Defaults to `both`.      |
| `others`    | `hide` removes everything else from view, `fade` keeps it pale. Defaults to `hide`. |
| `fitToView` | Moves the camera to the neighborhood, and back at the end. Defaults to true.        |

Edges without `directed: true` count in both directions. Nodes keep their places,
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
for the background, and the engine. It returns the entries. Empty entries are left out, so you
can write conditions inline. `'separator'` draws a line, and `disabled` greys an
entry out. Without entries, the browser shows its own menu.

For an entry that pins a node, see
<a href="../../storybook/?path=/story/react-building-blocks--pins" target="_self">the
example in Storybook</a>.

The menu opens on a right click, a long press, the menu key and Shift+F10. Use
either this or `onContextMenu`.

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

A custom layout that keeps the page busy also keeps the sign from appearing.
<a href="../../storybook/?path=/story/react-building-blocks--loading" target="_self">See
it with 3,000 nodes</a>.

## Place them yourself

`GraphSearch`, `GraphFilter`, `GraphStylePicker` and `GraphHiddenNote` take a corner as
`position`. With `static` they
stay where you put them, for example together in one `GraphPanel`. Give that panel
the style `{ zIndex: 102 }`, so that an open list covers the details.

To put a part next to the graph, pass it the view from `onReady` as `view`. The popover and the loading sign also need an element with
`position: relative` around them and the graph.
<a href="../../storybook/?path=/story/react-building-blocks--customize-explore" target="_self">See
an adapted example</a>.

## Without a framework

```ts
import {
  attachGraphContextMenu,
  attachGraphDetails,
  attachGraphFilter,
  attachGraphHiddenNote,
  attachGraphLoading,
  attachGraphNeighborhood,
  attachGraphPopover,
  attachGraphSearch,
  attachGraphStylePicker
} from '@graphspotlight/engine'

// Empty elements of your page, for example <div id="search"></div>.
const searchElement = document.querySelector<HTMLElement>('#search')!
const filterElement = document.querySelector<HTMLElement>('#filter')!
const detailsElement = document.querySelector<HTMLElement>('#details')!
const noteElement = document.querySelector<HTMLElement>('#note')!
const pickerElement = document.querySelector<HTMLElement>('#picker')!

const removeSearch = attachGraphSearch(searchElement, engine)
attachGraphFilter(filterElement, engine, {
  facets: [{ label: 'Team', nodeValue: (node) => node.data?.team }]
})
attachGraphDetails(detailsElement, engine)
attachGraphHiddenNote(noteElement, engine)
attachGraphStylePicker(pickerElement, engine, {
  fields: [{ label: 'Team', nodeValue: (node) => node.data?.team }]
})
attachGraphContextMenu(engine, { items: () => [] })
attachGraphNeighborhood(engine, { nodeId: 'orders', steps: 2 })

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
the example without React</a>.
