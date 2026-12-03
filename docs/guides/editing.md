# Edit edges and ports

`@graphspotlight/editing` is an experimental opt-in package. The viewer stays the
default: nothing becomes editable until you install the extension and enable
it. It depends on `@graphspotlight/core`, `@graphspotlight/renderer` and
`@graphspotlight/engine`.

[Try the edge editing example](../../vanilla/edge-editing/index.html).

## Ports and edge editing

```ts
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

Every gesture is checked against the port rules before it changes the store.
The same checks run headless: `validateConnection`, `planReconnect`,
`planCreateEdge` and `planDeleteEdges` return a plan, and `commitEdgeEdit`
applies it as one atomic, version-checked batch.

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
import { bindHistoryKeys, createEditHistory } from '@graphspotlight/editing'

const history = createEditHistory(engine.store)
createEdgeEditing({ renderer, container: host, ports, history })
bindHistoryKeys(host, history) // Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z, Ctrl+Y
```

Each step restores the exact before and after records of the items it touched.
If something else changed those items in the meantime, undo refuses the step
instead of overwriting the newer data. Wrap a node drag in
`history.begin('Move node')` and `end()` to record it as one step.
Loading or clearing the graph resets both stacks, including when a listener
throws during the graph replacement.
An undo or redo called by a store listener while the current restore is
publishing returns `busy`.

## Clipboard and snapping

`copySubgraph` copies the selected nodes with the edges between them.
`serializeSubgraphClipboard` and `parseSubgraphClipboard` turn that into JSON
for the system clipboard. `planPasteSubgraph` pastes with fresh ids as one undo
step. `snapToGrid` rounds world positions, for example when a node is dropped.

## Resize, bend points, labels and palette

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
