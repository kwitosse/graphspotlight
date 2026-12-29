---
title: 'Editable Swimlanes and Tables in a Graph'
description: Show a graph in rows and columns that people can move, resize, rename, add and remove, with keyboard support and undo.
---

# Lanes and tables that people can change

Show who does what, and when: teams as rows, months as columns, tasks in the cells.
People drag a lane to another place, change its size or title, and drop a task in
another lane.

<a href="../../storybook/?path=/story/lane-editing--plan-a-cafe" target="_self">Try it in Storybook</a>.

For lanes that nobody changes, [`createSwimlaneLayout`](../concepts/diagram-layouts.md)
is enough.

## Show a table

The table holds the lanes, the layout places the nodes, and the layer draws the
lanes with their titles.

```ts
import { createGraphEngine, createLaneTableLayer } from '@graphspotlight/engine'
import { createLaneTable, createLaneTableLayout } from '@graphspotlight/layouts'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'

interface Task {
  team: string
  month: string
}

const table = createLaneTable({
  rows: [
    { id: 'kitchen', title: 'Kitchen' },
    { id: 'guests', title: 'Guests', size: 160 }
  ],
  columns: [
    { id: 'march', title: 'March' },
    { id: 'april', title: 'April' }
  ]
})
const layout = createLaneTableLayout<Task>({
  table,
  row: 'team',
  column: 'month'
})
const renderer = new CanvasGraphRenderer<Task>()
renderer.addLayer(createLaneTableLayer({ layout }))
const engine = createGraphEngine<Task>({ graph, renderer, layout })
engine.mount(container)
await engine.runLayout({
  measureNodes: { padding: 0 },
  fitToView: { padding: 24, extent: 'rendered' }
})
```

`row` and `column` name the field in the data of a node that holds the ID of its
lane. Leave one of them out for a table with only rows or only columns. In React, Vue,
Svelte and Angular, create the table and the layout once, not on every render.

- Lanes without nodes stay visible.
- A value that no lane has gets its own lane at the end. So do nodes without a value.
- `size` is the height of a row or the width of a column. A lane gets larger when
  its nodes need more room, and returns to `size` afterwards.
- Edges run from left to right. With `direction: 'TB'` they run from top to bottom,
  which suits a narrow screen.
- The order inside a cell follows the edges, or the number in `step`.
- The top left corner stays in place when lanes change. `origin` moves it.

| Option             | What it does                                     | Default |
| ------------------ | ------------------------------------------------ | ------- |
| `nodeGap`          | smallest space between two nodes                 | `20`    |
| `stepGap`          | space between two steps                          | `72`    |
| `lanePadding`      | space between the border of a lane and its nodes | `20`    |
| `rowHeaderSize`    | width of the titles beside the rows              | `112`   |
| `columnHeaderSize` | height of the titles above the columns           | `36`    |

`createLaneTableLayer` takes `fill`, `headerFill`, `stroke`, `color` and `fontSize`.
The lanes are part of every SVG, PNG and PDF export.

## Let people change it

```ts
import { attachLaneEditing, createEditHistory } from '@graphspotlight/editing'

const history = createEditHistory(engine.store)
const lanes = attachLaneEditing({
  engine,
  renderer,
  layout,
  history,
  onCommit: ({ after, nodes }) => {
    localStorage.setItem('lanes', JSON.stringify(after))
    console.log(nodes)
  }
})
```

| Task                | Pointer                                       | Key on a title                  |
| ------------------- | --------------------------------------------- | ------------------------------- |
| Move a lane         | drag its title                                | Arrow keys                      |
| Resize a lane       | drag the border at the end of its title       | Shift and an arrow key          |
| Fit it to its nodes | double-click that border                      | call `lanes.resize(lane, null)` |
| Change the title    | double-click it, or click it and then the pen | Enter or F2                     |
| Add a lane          | click a title, then the plus                  | `+` or Insert                   |
| Remove a lane       | click a title, then the cross                 | Delete or Backspace             |
| Cancel              |                                               | Escape                          |

Tab reaches each title. Fingers work like the mouse and get wider borders.

Every change is one step in the history, and holding a key is one step too. The nodes
of a removed lane move to the lane before it. The last row and the last column cannot
be removed.

### Drop a node in another lane

A node that is dropped in another cell gets the new IDs in its data, and the layout
runs again. `onCommit` tells you which nodes moved from where to where. A node that
stays in its cell keeps the place where it was dropped until the layout runs again. A
node dropped outside the table goes back.

Moving a node with the keyboard, from the
[item list](../concepts/accessibility-and-input.md), works the same way. To move
nodes from a menu of your app, call
`lanes.assign(['menu'], { row: 'guests', column: 'april' })`.

If `row` or `column` is a function, pass `assign: (node, cell) => newData`.

### Save the table

`onCommit` runs once per finished change, also after undo and redo. `after` is plain
JSON for `createLaneTable`. A [saved view](../concepts/saved-views.md) does not
contain it. `nodes` lists every node with its lanes in `from` and `to`.

### Rules, texts and your own buttons

| Option       | What it does                                                                 |
| ------------ | ---------------------------------------------------------------------------- |
| `canChange`  | return `false` to refuse a change before it happens                          |
| `createLane` | gives a new lane its ID and title                                            |
| `runLayout`  | arranges the graph after a change, for example with `fitToView`              |
| `labels`     | all texts, for example to translate them, and the names of the history steps |

The methods `add`, `remove`, `move`, `resize`, `rename`, `editTitle`, `assign` and
`select` do the same as the pointer. `lanes.dispose()` turns editing off and leaves
the table as it is.

## Limits

- Lanes cannot contain other lanes, and two cells cannot be merged.
- The titles move with the graph. They do not stick to the edge of the view.
- The layout does not plan around pinned nodes.
- While a lane moves, its background changes at once and only the nodes glide.
- The keys have automated tests. Nobody has checked them with a real screen reader yet.
