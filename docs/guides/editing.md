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

See the [API reference](../api/reference/modules/_graphspotlight_editing.html) for
every option.
