# @graphspotlight/editing

Optional ports and validated edge editing for GraphSpotlight. The viewer stays the
default: nothing changes until you install the extension.

**Stability:** experimental. The API can change in any release.

Depends on `@graphspotlight/core`, `@graphspotlight/renderer`, `@graphspotlight/engine` and
`@graphspotlight/layouts`.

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

const ports = createPortModel() // node.attributes.ports, edge.attributes.sourcePort/targetPort
const engine = createGraphEngine({
  renderer,
  graph,
  edgeAnchors: createPortAnchorResolver(ports) // edges attach to ports in the viewer too
})
const editing = installGraphExtension(
  engine,
  createEdgeEditing({ renderer, container: host, ports, onEdit: console.log }),
  { enabled: false }
)
editing.enable() // edit mode on
```

- Reconnect: drag the orange end of a selected or hovered edge to a port or a
  portless node.
- Create: drag from a port to another port.
- Create without ports: `gestures: { createFromNode: (_node, event) =>
event.shiftKey }` starts a connection with Shift and a drag on a node.
- Delete: Delete/Backspace on the focused graph host removes selected edges. To
  remove nodes too, use `history.apply` with `remove-edge` and `remove-node`.
- Escape, pointer cancel, empty canvas or an invalid target change nothing.

Handles are drawn for a precise pointer and grab within about 10 CSS pixels.
Set `touchHitRadius: 22` on both `createEdgeEditing` and `createDiagramTools`
to give fingers a 44 CSS pixel target. Mouse and pen keep `hitRadius`. In the
wider area a node body and a closer handle win, a tap on an edge near its port
still selects the edge, and a new bend starts only after the finger moves. The
default is unchanged.

In React, `getRenderer()` and `getElement()` of the `Graph` ref return the renderer
and the container. The
[common tasks](../../docs/guides/common-tasks.md#edit-the-graph-in-react) hold a complete
editor with undo and redo.

Headless APIs: `validateConnection`, `planReconnect`, `planCreateEdge`,
`planDeleteEdges` and `commitEdgeEdit` (one atomic, version-checked batch).

Lanes: `attachLaneEditing` lets people move, resize, rename, add and remove the rows
and columns of a [lane table](../../docs/guides/lane-tables.md).

Example: `examples/vanilla/edge-editing`.

Set `minimumHandleZoom` to hide pointer port and reconnect handles below a zoom
level. At low zoom, node clicks and drags reach the graph surface. An active
pointer connection keeps its handles until it finishes. Keyboard and
programmatic connection APIs remain available at every zoom. Set `edgeAutoPan`
to pan during pointer connection and reconnect gestures near the edge. It
accepts the same `edgeZonePx` and `speedPxPerSecond` settings as graph input.

`isEdgeEditable` also controls which selected or hovered edges expose reconnect
handles. A read-only edge reserves only its endpoint on the node outline during
selection or when the pointer reaches it directly from the edge hover. Port
actions and node-body drags remain available. Reconnect and delete check
`isEdgeEditable` again after confirmation resolves.

## Host-owned edits

Supply `onProposal` to receive validated, version-bound plans. The controller
uses the usual port rules, can await `confirm`, and leaves the SDK store and
history untouched in this mode. Use `proposal.isCurrent()` just before a
deferred adoption and check your application's graph revision as part of the
host commit. Deliver the accepted data back through the graph prop. The React
example in `examples/react/host-editor` demonstrates adoption and discarding,
plus the standard SDK commit path.

## Connect with native controls

Call `controller.startConnection({ kind: 'create', from: { nodeId, portId } })`
or `controller.startConnection({ kind: 'reconnect', edgeId, end: 'target' })`
on the controller returned by `createEdgeEditing` after installing it as an
extension. A successful start returns a session.

- Call `session.chooseTarget({ nodeId, portId })` when the user selects a
  destination. Display the failed result's `message` and let the user try
  another port.
- Call `session.confirm()` when the user submits a valid destination. It
  checks the graph version and port rules again, runs the same approval and
  history path as pointer editing, and produces one commit or one proposal.
- Call `session.cancel('escape')` from the host's Escape handler. Graph updates
  and extension teardown also end the attempt and notify `onCancel`.

One session or pointer edit can be active at a time. The host owns the native
controls, their labels, and where focus returns after completion or
cancellation. The React host editor demonstrates this in `/?demo=keyboard`.

## Undo/redo

```ts
import { createEditHistory, bindHistoryKeys } from '@graphspotlight/editing'
import { attachGraphInput } from '@graphspotlight/interactions'

const history = createEditHistory(engine.store)
createEdgeEditing({ renderer, container: host, ports, history })
attachGraphInput(host, engine, renderer, {
  // Escape and a lost pointer cancel a drag without calling onDragEnd.
  onDragLifecycle: ({ phase, nodeId, group }) => {
    if (phase === 'started') {
      const nodeIds = group?.members.map(({ id }) => id) ?? [nodeId]
      drag = history.begin('Move node', { nodeIds })
    } else drag?.end()
  }
})
bindHistoryKeys(host, history) // Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z, Ctrl+Y
```

`apply(label, operations)` records the batch itself. A separate store mutation
from a synchronous observer remains outside that history step. Use
`begin(label)` and `end()` to group every store change in an explicit
transaction. Pass the changed items as `begin(label, { nodeIds, edgeIds })` when
your app can load data in the meantime. Changes to other items then stay out of
the step, and undo leaves them alone.

Undo and redo restore item data and preserve edge ID provenance in one batch.
Edges that survive a rewire keep their order. Deleted items that are restored
append in restoration order, so traversal tie-breaking can change. If another
write edits a recorded item or adds an incident edge that would be removed,
history reports a conflict and drops the step. If a required endpoint outside
the step is missing, history reports a conflict and keeps the step for retry.

A store observer can throw after a batch publishes. The exception still reaches
the caller and the committed step remains undoable. A validation error leaves
both the graph and history unchanged. Batch capture and generated ID
restoration are internal to the editing integration.

## Clipboard and snapping

`copySubgraph`, `planPasteSubgraph` and the JSON helpers copy selected nodes
with the connections between them and paste them with fresh ids as one undo
step. `snapToGrid` rounds world positions, for example on node drop. See the
clipboard and snapping spec.

## Insert a node into an edge

Use `planEdgeSplit(store, request)` to review inserting a node between an
edge's original ports. Supply the new node and two new edge IDs, the inserted
node's input and output ports, and each segment's metadata. Commit a current
plan through `history.commitEdgeSplit(plan)` for one undoable batch. A host can
discard a proposal, for example after a user declines it. The editing guide
links to a Canvas story and a copyable recipe.

## Align and distribute nodes

Call `planNodeArrangement(engine, request)` with selected source node IDs,
an axis and optional fixed IDs. Use `kind: 'align'` with a selected
`anchorId` and `align: 'start'` or `'center'` to align measured left/top
edges or centers. Use `kind: 'distribute'` with at least three nodes to
space their measured edges evenly between fixed outer nodes.

Pass the successful plan to `history.commitNodeArrangement(plan)` for one
undoable edit or `commitNodeArrangement(engine.store, plan)` for an atomic
store batch. The world-space `plan.guide` supports a host-drawn visual
guide. The editing guide in the repository explains fixed-node rules and
links to the copyable Canvas and keyboard recipe.

## Resize, bend points, labels and palette

```ts
import { createDiagramTools, attachNodePalette } from '@graphspotlight/editing'

const tools = createDiagramTools({ renderer, container: host, ports, history })
attachNodePalette(paletteElement, {
  engine,
  container: host,
  history,
  createNode: (key, { x, y }) => ({
    id: key,
    position: { x: Math.round(x / 25) * 25, y: Math.round(y / 25) * 25 }
  })
})
```

The palette places the node at the world position returned by `createNode`.
Omit that property or return `undefined` to use the pointer drop point or
the viewport center for Enter and Space. Invalid positions, including `null`,
follow the store's validation. Duplicate IDs still receive a suffix and a history-backed
insertion is one undo step.

For a resizable rectangle, give the source node a world-space center and
`attributes: { 'graphora:nodeSize': { width: 200, height: 40 } }`. Positive,
finite source dimensions take precedence over DOM measurements. Pass
`rectangles: { minWidth: 40, maxWidth: 320, minHeight: 20, maxHeight: 160 }`
to `createDiagramTools` to enable the four corner handles. The opposite
corner stays fixed. A drag previews an outline and commits size and center
together on release. Escape, input loss, or a concurrent change to that
source node discards the preview. DOM-only cards have no resize handles.

A keyboard-accessible control can call
`tools.resizeRectangle(id, { width: 120, height: 60 }, 'se')` with the
same limits and history. An optional `grid` snaps dimensions in world units.
With `rectangles.preserveAspectRatio`, the dominant axis snaps and the other
follows the source ratio. Incompatible limits leave the rectangle untouched.

Pass `edgeAnchors: createPortAnchorResolver(ports)` to the engine so bend
points route edges. Each gesture is one undo step; Escape cancels it. Details
in the clipboard, snapping and tools spec.
