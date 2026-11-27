# @graphora/editing

Optional ports and validated edge editing for Graphora. The viewer stays the
default: nothing changes until you install the extension.

Depends on `@graphora/core`, `@graphora/renderer` and `@graphora/engine`.

```ts
import {
  createEdgeEditing,
  createPortAnchorResolver,
  createPortModel
} from '@graphora/editing'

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
- Delete: Delete/Backspace on the focused graph host removes selected edges.
- Escape, pointer cancel, empty canvas or an invalid target change nothing.

Headless APIs: `validateConnection`, `planReconnect`, `planCreateEdge`,
`planDeleteEdges` and `commitEdgeEdit` (one atomic, version-checked batch).

Contract and non-goals: [spec](../../../product/specs/ports-and-edge-editing.md),
[ADR 0067](../../../product/decisions/0067-optional-editing-package-ports.md).
Example: `examples/vanilla/edge-editing`.

## Undo/redo

```ts
const history = createEditHistory(engine.store)
createEdgeEditing({ renderer, container: host, ports, history })
attachGraphInput(host, engine, renderer, {
  onDragStart: () => (drag = history.begin('Move node')),
  onDragEnd: () => drag?.end()
})
bindHistoryKeys(host, history) // Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z, Ctrl+Y
```

Each step restores the exact before/after records of the items it touched.
Changes by others to those items make undo refuse the step rather than
overwrite them. See the [undo/redo spec](../../../product/specs/editing-undo-redo.md).

## Clipboard and snapping

`copySubgraph`, `planPasteSubgraph` and the JSON helpers copy selected nodes
with the connections between them and paste them with fresh ids as one undo
step. `snapToGrid` rounds world positions, for example on node drop. See the
[clipboard and snapping spec](../../../product/specs/editing-clipboard-and-snapping.md).

## Resize, bend points, labels and palette

```ts
const tools = createDiagramTools({ renderer, container: host, ports, history })
attachNodePalette(paletteElement, {
  engine,
  container: host,
  history,
  createNode: (key, position) => ({ id: key, position, attributes: {} })
})
```

Pass `edgeAnchors: createPortAnchorResolver(engine.store, ports)` to the
engine so bend points route edges. Each gesture is one undo step; Escape
cancels it. Details in the
[clipboard, snapping and tools spec](../../../product/specs/editing-clipboard-and-snapping.md).
