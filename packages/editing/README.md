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
