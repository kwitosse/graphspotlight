---
title: 'Edit a Graph: Connect Nodes With Undo'
description: Let people reconnect, create and delete edges between ports, with optional undo, clipboard, snapping and alignment.
---

# Edit edges and ports

Let people reconnect, create and delete edges between ports, with optional undo,
clipboard and alignment tools. Use this when your graph is meant to be edited,
not only viewed.

To change the rows and columns of a diagram, see [lane tables](lane-tables.md).

`@graphspotlight/editing` is an experimental opt-in package. The viewer stays the
default: nothing becomes editable until you install the extension and enable
it. It depends on `@graphspotlight/core`, `@graphspotlight/renderer`,
`@graphspotlight/engine` and `@graphspotlight/layouts`.

[Try the edge editing example](../../vanilla/edge-editing/index.html).

## Ports and edge editing

```ts
import {
  createGraphEngine,
  installGraphExtension
} from '@graphspotlight/engine'
import {
  createEdgeEditing,
  createPortAnchorResolver,
  createPortModel
} from '@graphspotlight/editing'

// Ports live in node.attributes.ports; edges name edge.attributes.sourcePort
// and edge.attributes.targetPort.
const ports = createPortModel()
const engine = createGraphEngine({
  renderer,
  graph,
  edgeAnchors: createPortAnchorResolver(ports)
})
const editing = installGraphExtension(
  engine,
  createEdgeEditing({ renderer, container: host, ports, onEdit: console.log }),
  { enabled: false }
)
editing.enable()
```

- **Reconnect:** drag the handle at the end of a selected or hovered edge to a
  port or a portless node.
- **Create:** drag from a port to another port.
- **Delete:** Delete or Backspace on the focused graph host removes the
  selected edges.
- Escape, pointer cancel, the empty canvas or an invalid target change nothing.

For a node that declares no ports, use
`gestures: { createFromNode: (_node, event) => event.shiftKey }` to opt into
Shift-drag as a connection gesture, or set `createFromNode: true` to accept
unmodified drags too. The body connection starts after moving more than four
CSS pixels. A click still uses the viewer's selection and focus policy.
Resize handles keep their tool action, and ports retain their immediate drag
behavior. Existing connection rules still validate the new edge.

Every gesture is checked against the port rules before it changes the store.
The same checks run headless: `validateConnection`, `planReconnect`,
`planCreateEdge` and `planDeleteEdges` return a plan, and `commitEdgeEdit`
applies it as one atomic, version-checked batch.

## Touch and controls without a pointer

### Handles by keyboard

`createHandleKeys` makes every handle work without a pointer. Pass the tools that
you use:

```ts
import {
  createDiagramTools,
  createEdgeEditing,
  createEditHistory,
  createHandleKeys
} from '@graphspotlight/editing'

const history = createEditHistory(engine.store)
const edges = createEdgeEditing({ renderer, container: host, history })
const tools = createDiagramTools({ renderer, container: host, history })
for (const extension of [
  edges,
  tools,
  createHandleKeys({ container: host, edges, tools })
])
  installGraphExtension(engine, extension)
```

Select one node or edge, for example with the
[item list](../concepts/accessibility-and-input.md). Then these keys work:

| Key                    | What it does                                                        |
| ---------------------- | ------------------------------------------------------------------- |
| Tab                    | goes to the next handle of the selected item                        |
| Arrow keys             | resize the node, move the bend, or choose another end for the edge  |
| Shift and an arrow key | makes a step that is five times as large                            |
| A letter               | goes to the next possible end of the edge whose name starts with it |
| Enter or Space         | confirms. The whole change is one undo step                         |
| Escape                 | cancels                                                             |
| Delete or Backspace    | removes the bend, or your changes of a right-angled line            |

Only ends that your connection rules allow come up, the closest ones first.
Going on with Tab keeps the change. A screen reader hears the name of each handle,
each new size or place and the result.

| Option      | What it does                                                       | Default |
| ----------- | ------------------------------------------------------------------ | ------- |
| `step`      | distance of one step in CSS pixels. A grid of the tools goes first | `10`    |
| `largeStep` | how many steps Shift makes at once                                 | `5`     |
| `labels`    | all texts, for example to translate them                           | English |

<a href="../../storybook/?path=/story/edit-with-keys--handles-by-keyboard" target="_self">Try it in Storybook</a>.

### Touch

Handles are drawn for a precise pointer and grab within about 10 CSS pixels.
Set `touchHitRadius: 22` on both `createEdgeEditing` and `createDiagramTools`
to give fingers a 44 CSS pixel target. Mouse and pen keep `hitRadius`. In the
wider area a node body and a closer handle win, a tap on an edge near its port
still selects the edge, and a new bend starts only after the finger moves. The
default is unchanged.

Shift-drag and the Delete key have no touch equivalent. Provide native controls
next to the Canvas. The [edge editing example](../../vanilla/edge-editing/index.html)
lists each connection as a toggle button and adds **Delete connection**, which
calls `editing.deleteEdges(selectedEdgeIds)`. To create or reconnect without a
drag, use `editing.startConnection` with native selects. For an assistive-technology
pass, follow [the device check](../concepts/accessibility-and-input.md#check-the-editor-on-a-device).

## Insert a node into an edge

<a href="../../storybook/?path=/story/edge-split--insert-node" target="_self">Try the edge split and copy the recipe</a>.

```ts
import { createEditHistory, planEdgeSplit } from '@graphspotlight/editing'

const history = createEditHistory(store)
const proposed = planEdgeSplit(store, {
  edgeId: 'delivery',
  node: {
    id: 'relay',
    position: { x: 0, y: 0 },
    attributes: {
      ports: [
        { id: 'in', side: 'left', direction: 'in' },
        { id: 'out', side: 'right', direction: 'out' }
      ]
    }
  },
  inputPortId: 'in',
  outputPortId: 'out',
  upstream: { id: 'to-relay', attributes: { service: 'express' } },
  downstream: { id: 'to-archive', label: 'Relay to archive' }
})
if (proposed.ok && (await reviewSplit(proposed.plan.operations))) {
  const committed = history.commitEdgeSplit(proposed.plan)
  if (!committed.ok) showMessage(committed.message)
} else if (!proposed.ok) {
  showMessage(proposed.message)
}
```

Review the ordered operations and discard the plan if the host declines.
The IDs must be fresh within the node and edge namespaces, and the two edge
IDs must differ after normalization. Each segment inherits the original edge's
direction and its corresponding outer port. Choose the new node's ports and
each segment's label, data and attributes in the request. This includes any
bend points you want to retain. The port model writes the endpoint attributes.
Supply the same custom port model you use for rendering if you use custom keys.

Commit against the same store version, even if the host awaited approval. A
successful commit publishes one batch and adds one history entry. Undo restores
the original edge ID, endpoints, ports and metadata. Redo reapplies the split.
Any parallel edge stays connected. The host owns node placement, bends,
application policy and any UI that triggers the split. Opaque data remains
app-owned by reference. Use store updates for changes that should invalidate
an outstanding plan.

## Undo and redo

```ts
import {
  bindHistoryKeys,
  createEditHistory,
  type EditTransaction
} from '@graphspotlight/editing'

const history = createEditHistory(engine.store)
createEdgeEditing({ renderer, container: host, ports, history })
bindHistoryKeys(host, history) // Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z, Ctrl+Y
```

Each step restores the exact before and after records of the items it touched.
If something else changed those items in the meantime, undo refuses the step
instead of overwriting the newer data. A new place that a layout gives a node
does not count as a change, so edits stay undoable after a layout.

## Copy, paste, delete and record moves

`createEditCommands` adds the usual commands and keys of an editor. Each command
is one step in the history. It also records every node that people move with the
mouse, a finger, a pen or the keyboard:

```ts
import { createEditCommands, createEditHistory } from '@graphspotlight/editing'

const history = createEditHistory(engine.store)
const commands = createEditCommands(engine, {
  history,
  // Only some commands, for example for a visitor.
  canRun: (command) => command !== 'paste'
})
const stop = commands.bindKeys(host, { duplicate: false, delete: 'Delete' })
commands.run('select-all')
```

| Command        | Keys                        |
| -------------- | --------------------------- |
| `undo`, `redo` | Mod+Z, Mod+Shift+Z or Mod+Y |
| `copy`, `cut`  | Mod+C, Mod+X                |
| `paste`        | Mod+V                       |
| `duplicate`    | Mod+D                       |
| `delete`       | Delete or Backspace         |
| `select-all`   | Mod+A                       |

`Mod` is Command on a Mac and Ctrl elsewhere. Pass other keys to `bindKeys`, or
`false` for none. Keys in form fields keep their meaning. The copies are selected
after a paste, and pasting again places them further along. Without
`systemClipboard`, copies stay in this graph. With it, people can also paste into
another tab, so treat the data of pasted nodes as input from outside.

More options of `createEditCommands`:

| Option        | What it does                                                          |
| ------------- | --------------------------------------------------------------------- |
| `pasteOffset` | Distance between an original and its copy. Default `{ x: 40, y: 40 }` |
| `createId`    | Chooses the ids of copies                                             |
| `labels`      | Names of the steps in the history, for example to translate them      |
| `recordMoves` | `false` leaves moved nodes out of the history                         |
| `onSelect`    | Receives the new selection when your app owns it                      |
| `onResult`    | Hears about every command, also about those that did nothing          |

<a href="../../storybook/?path=/story/edit-commands--edit-commands" target="_self">Try the commands in Storybook</a>.

Set `gestures: { delete: false }` in `createEdgeEditing`, because `delete` also
removes selected edges. Undo adds deleted items at the end of the graph, so their
drawing order can change.

## Record your own edits

Without the commands, wrap a node drag in `history.begin('Move node', { nodeIds })`
and `end()` to record it as one step, or pass the engine event `nodes:moved` to
`history.recordMove`. With `nodeIds` and `edgeIds`, the step holds only these items. Without them, it
also holds data updates that arrive during the drag, and undo takes them back.
Start and end it in `onDragLifecycle`, which reports the end of every drag. A
step that stays open blocks undo and every other edit:

```ts
import { attachGraphInput } from '@graphspotlight/interactions'

let drag: EditTransaction | undefined
attachGraphInput(host, engine, renderer, {
  onDragLifecycle({ phase, nodeId, group }) {
    if (phase === 'started') {
      const nodeIds = group?.members.map(({ id }) => id) ?? [nodeId]
      drag = history.begin('Move node', { nodeIds })
    } else drag?.end()
  }
})
```

A source replacement through `engine.loadGraph(graph)` clears both undo and
redo stacks. Clearing the graph also resets both stacks, including when a
listener throws during the graph replacement. For edits that must remain
undoable in the current graph, apply them through `history.apply(label, operations)`.
An undo or redo called by a store listener while the current restore is
publishing returns `busy`.

`history.recordChange(label, { undo, redo })` adds a change outside the graph data,
for example to a [drawing](../concepts/annotations.md#draw-with-a-mouse-a-pen-or-a-finger).
Return `false` from `undo` or `redo` when something else has changed it since.

## Assign selected nodes to a group

<a href="../../storybook/?path=/story/group-selection--assign-selection" target="_self">Run the group assignment recipe</a>.

Select **API** and **Cache** and preview their move into **Billing**, a nested
group that already contains **Ledger**. The preview lists the stable original
IDs and their current and proposed memberships. Confirm with a click or by
focusing **Confirm group move** and pressing Enter or Space. Escape or **Cancel
preview** discards it. An unconfirmed preview changes neither data nor history.

The recipe stores parent IDs as application-owned node attributes and applies
the changed attributes in one `history.apply` batch. Groups and permissions are
also application-owned. The recipe rejects locked paths, cycles, and a
selection that contains both an ancestor and its descendant. A source or
visibility change makes the preview stale. A hidden original remains selected
but must be visible again before the selection can move. An unavailable ID
rejects the entire selection request and discards any prepared move. The
previous selection stays selected. Make a valid selection before previewing
again. The Canvas highlights the visible part of the same selection. Membership
can change without moving the node positions or modifying any graph edge.

The example retains one reversible move. Reconcile independent changes by
stable ID with `reconcileGraph` to keep them when undoing. An edit to a touched
record conflicts with SDK history. The recipe also checks that the recorded
group paths are still open and structurally unchanged before replay. A host
with external authorization must apply its own policy at commit and replay.

## Clipboard and snapping

`copySubgraph` copies the selected nodes with the edges between them.
`serializeSubgraphClipboard` and `parseSubgraphClipboard` turn that into JSON
for the system clipboard. `planPasteSubgraph` pastes with fresh ids as one undo
step. `snapToGrid` rounds world positions, for example when a node is dropped.

### Line up nodes while dragging

Set `snapDrag` in the `interactive` prop, or in `policy` for `attachGraphInput`.
A dragged node then stops where its edge or center meets that of a visible
neighbor, or where the gaps in a row become equal. Lines show why.

```tsx
<Graph graph={graph} interactive={{ snapDrag: { grid: 20 } }} />
```

| Option        | What it does                                               | Default     |
| ------------- | ---------------------------------------------------------- | ----------- |
| `guides`      | lines up edges and centers                                 | `true`      |
| `spacing`     | keeps the same gap as between the neighbors                | `true`      |
| `grid`        | rounds the center where nothing else fits, `20` or `{x,y}` | `false`     |
| `tolerancePx` | how near in CSS pixels a node must come                    | `6`         |
| `color`       | color of the lines                                         | `'#db2777'` |

`snapDrag: true` takes the defaults. Holding Ctrl or Command moves freely.
Several nodes or a group line up by their outline. With a grid, Shift and an
arrow key moves the focused node to the next line. The code loads when the
option is set.

<a href="../../storybook/?path=/story/line-up-nodes--line-up-nodes" target="_self">Try the options in Storybook</a>.

### Show a grid behind the graph

`GraphGrid` draws dots or lines behind the graph. They move and scale with the camera.
When people zoom out, every second dot fades away, so the grid stays calm. Give it the
same distance as `snapDrag`, and nodes land on what people see:

```tsx
import { Graph, GraphGrid, type RawGraph } from '@graphspotlight/react'

export function FloorPlan({ graph }: { graph: RawGraph }) {
  return (
    <Graph graph={graph} interactive={{ snapDrag: { grid: 40 } }}>
      <GraphGrid pattern="lines" size={40} />
    </Graph>
  )
}
```

| Option      | What it does                                       | Default                   |
| ----------- | -------------------------------------------------- | ------------------------- |
| `pattern`   | `'dots'` or `'lines'`                              | `'dots'`                  |
| `size`      | distance in graph units, `20` or `{x,y}`           | `20`                      |
| `color`     | color of the dots or lines                         | edge color of the theme   |
| `opacity`   | from 0 to 1                                        | `0.55` dots, `0.22` lines |
| `thickness` | diameter of a dot or width of a line in CSS pixels | `2` dots, `1` lines       |

It is also in the Vue, Svelte and Angular packages. Without a framework, call
`attachGraphGrid(engine, options)` once the graph is on the page. The function that it
returns takes the grid away, and its `update(options)` changes it.

The grid works with the Canvas and the WebGL renderer, but not on maps. Your own renderer
needs a `setBackdrop` method. Pictures leave the grid out. To
include it, pass `backdrop: true` to `exportImage`, `exportSvg` or `exportGraphPdf`.
<a href="../../storybook/?path=/story/background-grid--place-on-a-grid" target="_self">Try it in Storybook</a>.

### Place a prepared subgraph with a preview

<a href="../../storybook/?path=/story/prepared-subgraph-placement--place-relay-kit" target="_self">Open the relay kit recipe</a>.
Drag the palette button onto the Canvas, then choose **Place kit**. To use a
keyboard, activate **Preview relay kit**, move with the arrow keys, then press
Enter. Escape cancels the preview and restores palette focus. Dropping outside
the Canvas also cancels. The dashed sketch shows the proposed nodes and links
while the live graph, its focus and undo history keep their current state.

This local-only recipe copies its own synthetic template into memory using
`copySubgraph(..., { externalEdges: 'reject' })`. It snaps one anchor, then
uses `planPasteSubgraph` to translate the whole kit and prepare fresh IDs for
nodes and internal links. The host checks the placement area and distance from
fixed nodes. The plan records the store revision that was previewed. If the
graph changes before confirmation, choose a new point to prepare a new plan.
Confirmation checks the live revision and calls `store.applyBatch` in the same
synchronous step. Host callbacks run after the graph commits. The recipe
keeps inserted records for one undo only when the graph version proves that
every intervening commit affected only records outside the inserted kit. The
recipe checks node and edge IDs separately, including edges removed with a
node. A host link to the kit also prevents undo while the link exists.
If a callback replaces a record with the same ID or a change cannot be
accounted for, the recipe reports a committed batch with a host conflict
and refuses to remove the placement. Undo preserves independent host edits,
such as a new label on a host node or updated attributes on a host edge.

Redo checks the original IDs and footprint against the current graph before
applying the saved operations. A reused ID, occupied footprint or replacement
graph leaves the step unapplied. Freeing an occupied footprint allows a retry.
After a successful redo, the same publication check establishes ownership of
the new records before another undo can remove them.
Losing pointer capture cancels the drag and absorbs its trailing click. Enter
and Space on the palette still start a fresh preview.

Copy the three source panels from the story. Install matching tarballs for
`@graphspotlight/core`, `@graphspotlight/editing`, `@graphspotlight/engine` and
`@graphspotlight/renderer` using the [isolated consumer guide](../getting-started/isolated-consumers.md).
In Vanilla, call `mountPreparedPlacement(container)` and call its teardown when
the Canvas is removed. In React, render `<PreparedPlacement />` to mount and
dispose of the same host recipe. Include the repository `LICENSE` in copied
builds, for example as `public/GRAPHORA-LICENSE.txt` in Vite.

The recipe handles one rigid translation of a known local template. It has no
system clipboard, remote source, auto-layout or edge rerouting. The fixed-node
distance check is specific to this fixture. Multi-resize changes the
geometry of existing nodes. Group membership moves existing IDs into a
container. This recipe adds new IDs and copies only the template's internal edges.

## Resize, bend points, labels and palette

With `focusOnPointerDown: true` on `createDiagramTools`, an accepted resize or
bend gesture focuses the graph container without scrolling it. Set `tabIndex`
on the container so keyboard undo bound with `bindHistoryKeys` works after the
gesture. Leaving the option unset preserves the application's focus behavior.

```ts
import { attachNodePalette, createDiagramTools } from '@graphspotlight/editing'

const tools = createDiagramTools({ renderer, container: host, ports, history })
attachNodePalette(paletteElement, {
  engine,
  container: host,
  history,
  createNode: (key, position) => ({ id: key, position, attributes: {} })
})
```

The diagram tools resize nodes, edit edge labels and add or move bend points.
The palette drops new nodes onto the canvas. Each gesture is one undo step, and
Escape cancels it.

For an app-owned rectangle, store positive world dimensions under
`GRAPHORA_NODE_SIZE_ATTRIBUTE` (`graphora:nodeSize`). Core exports
`getSourceNodeSize` and `readAppNodeSize`. The Alpha.2 imports
`GRAPHORA_NODE_SIZE_ATTRIBUTE` and `readAppNodeSize` from
`@graphspotlight/renderer` also work.

- `rectangles: {}` enables four short corner names (`nw`, `ne`, `se`, `sw`).
  Call `tools.resizeRectangle(id, { width, height }, 'ne')` with absolute world
  dimensions. The default limits per axis are 1 to infinity.
- `resizeRectangles: true` enables the eight Alpha.2 side and corner handles,
  exposed as `handle.resizeHandle`. Call
  `tools.resizeRectangle(id, 'east', { x: 24, y: 0 })` with a world-unit
  delta. The default limits per axis are 16 to 4096. To constrain a ratio,
  use `resizeRectangles: { aspectRatio: 'initial' }` or a positive number.

Supply one option. The factory returns `DiagramToolsController` for the
modern option and `LegacyDiagramToolsController` for the Alpha.2 option.
Their `resizeRectangle` parameter tuples match the calls above. If the source
changes during a resize, the modern cancellation reason is `source-change`
and the Alpha.2 reason is `graph-updated`. Use `DiagramToolsOptions` or
`LegacyDiagramToolsOptions` for a typed configuration.

Both apply size and center together as one undo step. A rectangle sized only
through DOM measurement remains ineligible.

## Right-angled edges

<a href="../../storybook/?path=/story/move-lines--right-angled-lines" target="_self">Try it and copy the code</a>.

With `rightAngles`, edges have only right angles. Select one, and each straight part
has a bar. Drag it sideways, and the parts beside it get longer or shorter:

```ts
import { createObstacleRouter } from '@graphspotlight/layouts'
import {
  createDiagramTools,
  createPortAnchorResolver,
  createPortModel
} from '@graphspotlight/editing'

const ports = createPortModel({ rightAngles: true })
const engine = createGraphEngine({
  renderer,
  graph,
  edgeAnchors: createPortAnchorResolver(ports)
})
const tools = createDiagramTools({ renderer, container: host, ports, history })
```

- **When a node moves**, only the parts at its end change. All others stay in their
  place.
- **At a node**, the line keeps its place. If you move the part that ends there, a
  short piece stays between the node and the new corner.
- **With ports**, the line leaves a node on the side of its port.
- **Without a mouse**, `createHandleKeys` puts each part in the Tab order. The arrow
  keys move it.
- `rightAngles` can also be a function that chooses the edges. All others keep their
  free bends. Bends that were set freely before are drawn with corners.

The bends are in the `bends` attribute of the edge, so undo and saved graphs contain
them.

### Who decides: the person or the router

A line that nobody has touched follows the layout or the
[router](../concepts/obstacle-routing.md). Without a route, it gets one or two
corners and does not look for nodes in its way. As soon as someone moves a part, the
line belongs to that person, and no later route replaces it. A double-click on a bar,
or Delete with the keyboard, gives it back.

Tell the router about these lines, so that it leads the others beside them:

```ts
const router = createObstacleRouter({
  fixedBends: (id) => {
    const edge = engine.store.getEdge(id)
    const bends = edge ? ports.getEdgeBends(edge) : []
    return bends.length > 0 ? bends : undefined
  }
})
```

## Align and distribute selected nodes

<a href="../../storybook/?path=/story/node-arrangement--arrange-selected-nodes" target="_self">Run the arrangement story and copy its Canvas guide and keyboard controls</a>.

```ts
import { createEditHistory, planNodeArrangement } from '@graphspotlight/editing'

const history = createEditHistory(engine.store)
const result = planNodeArrangement(engine, {
  kind: 'align',
  axis: 'y',
  align: 'start',
  nodeIds: ['ingress', 'api', 'cache'],
  anchorId: 'ingress',
  fixedNodeIds: ['cache']
})
if (result.ok) {
  const committed = history.commitNodeArrangement(result.plan)
  if (!committed.ok) showMessage(committed.message)
} else {
  showMessage(result.message)
}
```

- **Align** at least two selected nodes. The anchor stays put. `start` uses
  left edges on `x` or top edges on `y`. `center` uses the center on
  that axis. Fixed nodes may stay off the guide. Alignment refuses a result
  in which a moved body overlaps another selected body. Edges may touch.
- **Distribute** at least three selected nodes with `kind: 'distribute'`
  and an axis. Leading edges determine order, with normalized IDs breaking
  ties. The first and last nodes stay put. The remaining space is divided
  into equal edge-to-edge gaps, including zero. If the bodies do not fit
  or a fixed interior node cannot stay in place with that gap, the plan fails.
- Both commands work on positioned source nodes in the active view. They
  use the engine's world-space body rectangles, including source sizes and
  runtime measurements. Each command changes a single axis. Unselected
  nodes, labels and edges are outside the overlap check.
- Commit while the graph, selected measurements and node pins are current.
  Make a fresh plan if a simulation locks or releases a selected node.
  `commitNodeArrangement(engine.store, plan)` is the atomic store-only
  entry point. The history entry point records one undo step for all moves.
  Repeating a satisfied command leaves the graph and history unchanged.
  A change to a moved node after the batch, including from a synchronous
  listener, causes undo to report a conflict.

Wire commands to native buttons and call `bindHistoryKeys` on their containing
element for undo and redo. The recipe projects the plan's alignment guide onto
the Canvas at draw time, so zoom changes its screen position while the
world coordinate stays fixed.

See the [API reference](../api/reference/modules/_graphspotlight_editing.html) for
every option.
