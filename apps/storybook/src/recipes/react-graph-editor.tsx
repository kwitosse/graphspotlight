import {
  Graph,
  useGraphSelector,
  type GraphNodeDragLifecycleEvent,
  type GraphRef
} from '@graphspotlight/react'
import {
  bindHistoryKeys,
  createEdgeEditing,
  createEditHistory,
  type EditHistory,
  type EditTransaction
} from '@graphspotlight/editing'
import { installGraphExtension } from '@graphspotlight/engine'
import { createHierarchicalLayout } from '@graphspotlight/layouts'
import { useEffect, useRef, useState } from 'react'

// Outside the component: a new object would load the graph again and drop edits.
const steps = {
  nodes: [
    { id: 'order', label: 'Order' },
    { id: 'check', label: 'Check stock' },
    { id: 'pay', label: 'Payment' },
    { id: 'ship', label: 'Shipping' }
  ],
  edges: [
    { id: 'order-check', source: 'order', target: 'check', directed: true },
    { id: 'check-pay', source: 'check', target: 'pay', directed: true }
  ]
}
const layout = createHierarchicalLayout({ direction: 'LR', rankSpacing: 160 })

export function GraphEditor() {
  const [view, setView] = useState<GraphRef | null>(null)
  const history = useRef<EditHistory | null>(null)
  const drag = useRef<EditTransaction | null>(null)

  // The engine holds the edited graph. Read it from there, for example to save.
  const engine = view?.getEngine() ?? null
  const nodeCount = useGraphSelector(engine, (graph) => graph?.nodes.length)
  const edgeCount = useGraphSelector(engine, (graph) => graph?.edges.length)

  useEffect(() => {
    const renderer = view?.getRenderer()
    const container = view?.getElement()
    if (!engine || !renderer || !container) return
    const edits = createEditHistory(engine.store)
    history.current = edits
    const editing = installGraphExtension(
      engine,
      createEdgeEditing({
        renderer,
        container,
        history: edits,
        installAnchors: false,
        gestures: {
          // Shift and drag from one node to another draws a connection.
          createFromNode: (_node, event) => event.shiftKey,
          // The Delete key below also removes nodes.
          delete: false
        }
      }),
      { enabled: true }
    )
    // Ctrl or Cmd+Z, Ctrl or Cmd+Shift+Z.
    const unbindKeys = bindHistoryKeys(document.body, edits)
    return () => {
      unbindKeys()
      editing.dispose()
      edits.dispose()
      history.current = null
    }
  }, [view, engine])

  // One drag is one step to undo.
  function recordDrag({ phase }: GraphNodeDragLifecycleEvent) {
    if (phase === 'started')
      drag.current = history.current?.begin('Move') ?? null
    else {
      drag.current?.end()
      drag.current = null
    }
  }

  function removeSelection() {
    if (!view || !engine || drag.current) return
    const { selectedNodeIds, selectedEdgeIds } = view.getSelection()
    const nodes = new Set(selectedNodeIds)
    const edges = engine.store
      .getEdges()
      .filter(
        ({ id, source, target }) =>
          selectedEdgeIds.includes(id) || nodes.has(source) || nodes.has(target)
      )
    if (nodes.size + edges.length === 0) return
    history.current?.apply('Delete', [
      ...edges.map(({ id }) => ({ type: 'remove-edge' as const, id })),
      ...[...nodes].map((id) => ({ type: 'remove-node' as const, id }))
    ])
    view.clearSelection()
  }

  function addStep() {
    const center = view?.getViewport()?.center
    if (!engine || !center) return
    // The middle of the view, or the next free place below it.
    const position = { ...center }
    const isTaken = () =>
      engine.store
        .getNodes()
        .some(
          ({ position: other }) =>
            other && Math.hypot(other.x - position.x, other.y - position.y) < 60
        )
    while (isTaken()) position.y += 70
    const node = { id: crypto.randomUUID(), label: 'New step', position }
    history.current?.apply('Add step', [{ type: 'add-node', node }])
  }

  return (
    <div
      onKeyDown={({ key }) => {
        if (key === 'Delete' || key === 'Backspace') removeSelection()
      }}
    >
      <button type="button" onClick={addStep}>
        Add step
      </button>
      <button type="button" onClick={() => history.current?.undo()}>
        Undo
      </button>
      <button type="button" onClick={() => history.current?.redo()}>
        Redo
      </button>
      <output>
        {nodeCount} steps, {edgeCount} connections
      </output>
      <Graph
        ariaLabel="Order process"
        graph={steps}
        layout={layout}
        fitToViewOnLayout={{ padding: 32, extent: 'rendered', maxZoom: 1.25 }}
        onReady={setView}
        onNodeDragLifecycle={recordDrag}
        style={{ height: 420 }}
      />
    </div>
  )
}
