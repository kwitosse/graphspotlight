---
title: Making a Canvas graph work with the keyboard
description: A canvas has nothing inside it to focus or read. How to mirror a graph in HTML, what to announce, and how to test it with the keyboard.
date: 2026-12-23
topic: Accessibility
cover: /blog/media/making-a-canvas-graph-work-with-the-keyboard/cover.webp
coverAlt: A map of nine connected services. A thick orange ring marks Orders, the item that has the keyboard focus, and its label is bold.
---

Open a page with a graph on it, put the mouse aside and press Tab. If the graph is drawn on a canvas, one of two things usually happens. The focus skips it, or it lands on the whole graph and the arrow keys do nothing. You can see nine services and the calls between them, and you can't get to any of them.

A canvas is one element. The circles and lines are pixels, so the browser has nothing inside it to focus and nothing to tell a screen reader. This is what Chromium reports for a graph with a good label and no further work:

```text
img "Shop services"
```

This post describes a pattern that fixes this for any canvas graph, then how GraphSpotlight, our TypeScript graph library, applies it. One limit first: we test this automatically in Chromium, using key presses and the accessibility tree. **Nobody has checked it with a real screen reader yet**, and we don't claim that it meets WCAG.

## Mirror the graph in HTML

Keep the canvas for the picture. Next to it, put a real HTML list with one entry per node and one per connection. The list takes the focus and the canvas draws where the focus is.

```html [index.html]
<canvas id="map" width="600" height="300" aria-hidden="true"></canvas>
<div
  id="items"
  class="visually-hidden"
  role="listbox"
  tabindex="0"
  aria-label="Services and calls"
  aria-multiselectable="true"
></div>
<script type="module" src="./graph-list.js"></script>
```

`visually-hidden` stands for the usual CSS that clips an element to one pixel. Don't use `display: none`, because that removes the list for everyone. The script needs no library. `draw` is your own drawing function:

```js [graph-list.js]
import { draw } from './draw.js'

const gateway = { text: 'Gateway', x: 90, y: 150 }
const orders = { text: 'Orders', x: 300, y: 150 }
const payments = { text: 'Payments', x: 510, y: 150 }
const items = [
  gateway,
  orders,
  payments,
  { text: 'Gateway calls Orders', from: gateway, to: orders },
  { text: 'Orders calls Payments', from: orders, to: payments }
]

const list = document.querySelector('#items')
const selected = new Set()
let current = 0

const rows = items.map((item, index) => {
  const row = document.createElement('div')
  row.id = `item-${index}`
  row.setAttribute('role', 'option')
  row.textContent = item.text
  row.addEventListener('click', () => toggle(index))
  return row
})
list.append(...rows)

function update() {
  rows.forEach((row, index) =>
    row.setAttribute('aria-selected', String(selected.has(items[index])))
  )
  list.setAttribute('aria-activedescendant', rows[current].id)
  const hasFocus = document.activeElement === list
  draw(items, { focused: hasFocus ? items[current] : undefined, selected })
}

function toggle(index) {
  current = index
  if (!selected.delete(items[index])) selected.add(items[index])
  update()
}

list.addEventListener('focus', update)
list.addEventListener('blur', update)
list.addEventListener('keydown', (event) => {
  if (event.altKey || event.ctrlKey || event.metaKey) return
  const last = items.length - 1
  if (event.key === 'ArrowDown') current = Math.min(current + 1, last)
  else if (event.key === 'ArrowUp') current = Math.max(current - 1, 0)
  else if (event.key === 'Home') current = 0
  else if (event.key === 'End') current = last
  else if (event.key === ' ') toggle(current)
  else return
  event.preventDefault()
  update()
})
update()
```

The browser focus stays on the list, and `aria-activedescendant` says which row is current. So the graph is one Tab stop, however large it is, and a keyboard user can pass it with one key press.

## Decisions that matter more than the code

**Focus and selection are two things.** Focus is where the keyboard is. Selection is what the user picked. Arrow keys should move the first without changing the second, and each needs its own look on the canvas.

![The same map with two marks. Payments has a thin purple ring, and the line from Orders to Payments is thick and orange.](/blog/media/making-a-canvas-graph-work-with-the-keyboard/focused-edge.webp 'Payments is selected. The connection from Orders to Payments has the focus.')

**Names are words.** "Orders calls Payments" is useful. `edge-17` is not. Build the name of a connection from the names of its two ends.

**Announce only what the focus does not already say.** Moving to another row changes the active option, which is the screen reader's cue to read it. Repeating it in a live region risks hearing everything twice. Use a live region for changes without a focus move: a node changed position, or a refresh added two services. Stay quiet about zooming, hovering and layout frames.

**The camera follows the focus, but only when it must.** If the focused item is outside the view, pan to it. If it is visible, leave the picture alone.

**Leave other people's keys alone.** Ignore combinations with Ctrl, Alt and Command. Let Escape through when there is nothing to clear, so that it can still close a dialog around the graph.

**Touch needs its own check.** Screen readers on phones can activate a row with a click and no key press, hence the click handler above. Also, a canvas that handles pinching itself prevents page zoom on that area, so keep important text outside it.

## What the built-in list does

In alpha.2, the React, Vue, Svelte and Angular components contain such a list by default. In React, this is a complete example:

```tsx [ServiceMap.tsx]
import { useState } from 'react'
import { Graph } from '@graphspotlight/react'

const services = {
  nodes: [
    { id: 'svc-01', label: 'Web shop' },
    { id: 'svc-02', label: 'Gateway' },
    { id: 'svc-03', label: 'Orders' },
    { id: 'svc-04', label: 'Payments' },
    { id: 'svc-05', label: 'Catalog' }
  ],
  edges: [
    { id: 'c1', source: 'svc-01', target: 'svc-02', directed: true },
    { id: 'c2', source: 'svc-02', target: 'svc-03', directed: true },
    { id: 'c3', source: 'svc-03', target: 'svc-04', directed: true },
    { id: 'c4', source: 'svc-02', target: 'svc-05', directed: true }
  ]
}

export function ServiceMap() {
  const [selected, setSelected] = useState('nothing')
  return (
    <>
      <Graph
        graph={services}
        ariaLabel="Shop services"
        style={{ width: '100%', height: 420 }}
        onSelectionChange={({ selectedNodeIds, selectedEdgeIds }) =>
          setSelected(
            [...selectedNodeIds, ...selectedEdgeIds].join(', ') || 'nothing'
          )
        }
      />
      <p>Selected: {selected}</p>
    </>
  )
}
```

Chromium now reports a group with a list of nine options:

```text
group "Shop services":
  listbox "Nodes and edges":
    group "Nodes":
      option "Web shop"
      option "Gateway"
      ...
    group "Edges":
      option "Web shop → Gateway"
      ...
```

| Key                       | What it does                                      |
| ------------------------- | ------------------------------------------------- |
| Arrow keys                | Next or previous item, nodes first and then edges |
| Home, End                 | First or last item                                |
| Page Up, Page Down        | Ten items back or forward                         |
| Space                     | Adds the item to the selection or removes it      |
| Enter                     | Selects only this item, or deselects it           |
| Shift with an arrow key   | Moves a node a little                             |
| Escape                    | Clears the selection                              |
| Shift+F10 or the menu key | Asks your app for its context menu, if it has one |

The arrow keys follow the order of your data, so Right does not mean "the node to the right". Names come from `label`, and an item without one is read by its ID. To change the wording or the language, pass an object as `itemList`:

```tsx [item-list.ts]
import type { GraphItemListOptions } from '@graphspotlight/react'

export const itemList: GraphItemListOptions = {
  label: 'Services and calls',
  nodesLabel: 'Services',
  edgesLabel: 'Calls',
  itemLabel: (item) =>
    item.type === 'node'
      ? item.node.label || 'Unnamed service'
      : `${item.source?.label} calls ${item.target?.label}`
}
```

Keep it outside the component, as here.

## Where it falls short

- **Structure.** The list names items and connections. It does not convey clusters, distance or anything else you see at a glance. A sentence that states the main point helps everyone.
- **Focus on selected items.** The selection color currently covers the focus ring. A selected node with the focus only gets a bold label, and a selected edge shows no difference.
- **Moving nodes.** After a move, the live region gives the name and raw coordinates, which say little about the new place.
- **Large graphs.** The list keeps at most 100 rows in the page and tells assistive technology the full count. In a graph with 5,000 nodes the arrow keys reach all of them, but nobody wants to press a key 3,000 times. Such a graph needs search.

## Replace it with a visible list

A list that everyone can see is easier to find, to search and to keep correct. `itemList={false}` turns the hidden one off, and `GraphCompanion` adds a visible one:

```tsx [MapWithList.tsx]
import { useState } from 'react'
import {
  Graph,
  GraphCompanion,
  type GraphProps,
  type GraphRef
} from '@graphspotlight/react'

export function MapWithList({ graph }: Pick<GraphProps, 'graph'>) {
  const [view, setView] = useState<GraphRef | null>(null)
  return (
    <>
      <Graph
        graph={graph}
        itemList={false}
        ariaLabel="Shop services, also listed below"
        style={{ width: '100%', height: 420 }}
        onReady={setView}
      />
      <GraphCompanion
        view={view}
        label="Services and calls"
        searchLabel="Find a service or call"
      />
    </>
  )
}
```

![A service map beside a search field with the text orders. Below it are one matching node, checked, and three matching connections. The focused connection is orange in the map.](/blog/media/making-a-canvas-graph-work-with-the-keyboard/visible-list.webp 'The visible list after a search, arranged and spaced with a little CSS. Focus and selection are shared with the map.')

Each result is a normal checkbox with its own Tab stop, up to 25 per page. With the hidden list off, the graph itself becomes a single focusable image again. Use `itemList={false}` only when something else gives access to the items.

## Test it in a minute

Open the [keyboard example](/storybook/index.html?path=/story/graph-item-list--use-the-keyboard), click its heading and leave the mouse there.

1. Press Tab twice. Gateway gets an orange ring.
2. Press Down, then Space. Orders is selected, and its ID appears below the graph.
3. Press End, then Space. The last connection is selected as well.
4. Press Home, then Shift+Right. Gateway moves.
5. Press Escape. The selection is empty.
6. Press Tab. The ring disappears and the focus is behind the graph.

Try the same on your own graph. At every step, ask whether you can see where you are, and whether you can leave. Then open the accessibility tree in your browser's developer tools and read the names without looking at the picture.

This finds missing access and bad names. It does not tell you how a screen reader sounds. If you use one, a report would help us a lot, including "this makes no sense". Please [open an issue](https://github.com/kwitosse/graphspotlight/issues/new/choose) with the screen reader, browser and versions, and what you heard.

GraphSpotlight is a public alpha under the MIT license, and its APIs can still change. Install it with `npm install @graphspotlight/react`. The [accessibility guide](/docs/concepts/accessibility-and-input.html) covers the other frameworks and plain TypeScript, and the [companion list guide](/docs/concepts/graph-companion.html) covers the visible list.

_Drafted with AI assistance. The code samples and numbers were run before publishing._
