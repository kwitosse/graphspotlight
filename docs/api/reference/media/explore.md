---
title: Search, Filter and Inspect a Graph
description: Add search, a filter, a details panel, a popover at a node, a right-click menu and a focus on nearby nodes to a graph in React, Vue, Svelte, Angular or plain JavaScript.
---

# Search, filter and inspect a graph

These parts let people explore a graph without code of your own. Take only those
you need:

| Part                | What people do with it                                      |
| ------------------- | ----------------------------------------------------------- |
| `GraphSearch`       | Type a name and jump to the node                            |
| `GraphNeighborhood` | See only what is within a few steps of a node               |
| `GraphFilter`       | Switch teams, types or other values in your data off and on |
| `GraphDetails`      | Read the data and the neighbors of the selected node        |
| `GraphPopover`      | Read or use your own content right at a node or edge        |
| `GraphContextMenu`  | Open your entries with a right click or a long press        |
| `GraphLoading`      | See that a large graph is on its way                        |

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
`graphspotlight-neighborhood` and `graphspotlight-loading`.

## Search

The search finds labels, IDs and the texts and numbers in `data`. It ignores case
and accents, so `muller` finds `Müller`. Arrow keys and Enter choose a result. The
graph then selects it and moves there. If the node is in a closed group, it moves
to the group. A node that a filter hides is listed as hidden.

| Option       | What it does                                                   |
| ------------ | -------------------------------------------------------------- |
| `searchText` | Returns the text to search instead of `data`                   |
| `edges`      | Also finds edges                                               |
| `maxResults` | Results in the list at once. Defaults to 8.                    |
| `zoom`       | Zooms in at least this far. Defaults to 1. It never zooms out. |
| `onResult`   | Reports the chosen item                                        |
| `labels`     | Translates the texts                                           |

A ref has `focus()`, for example for a shortcut.

## Filter

Each entry in `facets` becomes a list with a box per value. `nodeValue` reads a
node and `edgeValue` reads an edge. A list can have both. Return an array for an item with several
values. It shows while one of them is on. An item without a value always shows.

Hidden nodes keep their place and come back there. The filter works together with
`viewFilters` and the [timeline](./timeline.md).

| Option           | What it does                                                 |
| ---------------- | ------------------------------------------------------------ |
| `facets`         | The lists. `formatValue` changes the text of a value.        |
| `defaultHidden`  | Values that start switched off, such as `{ Team: ['Shop'] }` |
| `defaultOpen`    | Shows the lists from the start                               |
| `onHiddenChange` | Reports the values that are off. Save them to restore them.  |
| `labels`         | Translates the texts                                         |

A ref has `getHidden()` and `setHidden()`. A graph can have one filter.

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
for the background, and returns the entries. Empty entries are left out, so you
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

`GraphSearch` and `GraphFilter` take a corner as `position`. With `static` they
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
  attachGraphLoading,
  attachGraphNeighborhood,
  attachGraphPopover,
  attachGraphSearch
} from '@graphspotlight/engine'

// Empty elements of your page, for example <div id="search"></div>.
const searchElement = document.querySelector<HTMLElement>('#search')!
const filterElement = document.querySelector<HTMLElement>('#filter')!
const detailsElement = document.querySelector<HTMLElement>('#details')!

const removeSearch = attachGraphSearch(searchElement, engine)
attachGraphFilter(filterElement, engine, {
  facets: [{ label: 'Team', nodeValue: (node) => node.data?.team }]
})
attachGraphDetails(detailsElement, engine)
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
