import { Graph, useGraphSelector, type GraphRef } from '@graphspotlight/react'
import {
  createEdgeEditing,
  createEditCommands,
  createEditHistory,
  type EditCommand,
  type EditCommands,
  type EditHistory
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
const buttons: readonly (readonly [EditCommand, string])[] = [
  ['undo', 'Undo'],
  ['redo', 'Redo'],
  ['duplicate', 'Duplicate'],
  ['delete', 'Delete']
]
const layout = createHierarchicalLayout({ direction: 'LR', rankSpacing: 160 })

export function GraphEditor() {
  const [view, setView] = useState<GraphRef | null>(null)
  const history = useRef<EditHistory | null>(null)
  const commands = useRef<EditCommands | null>(null)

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
          // The commands below remove nodes and connections.
          delete: false
        }
      }),
      { enabled: true }
    )
    // Records every move, and copies, pastes and deletes what is selected.
    const edit = createEditCommands(engine, {
      history: edits,
      pasteOffset: { x: 0, y: 70 }
    })
    commands.current = edit
    // Ctrl or Cmd with Z, Y, C, X, V, D and A, and Delete.
    edit.bindKeys(document.body)
    return () => {
      edit.dispose()
      editing.dispose()
      commands.current = null
      edits.dispose()
      history.current = null
    }
  }, [view, engine])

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
    <div>
      <button type="button" onClick={addStep}>
        Add step
      </button>
      {buttons.map(([command, name]) => (
        <button
          key={command}
          type="button"
          onClick={() => commands.current?.run(command)}
        >
          {name}
        </button>
      ))}
      <output>
        {nodeCount} steps, {edgeCount} connections
      </output>
      <Graph
        ariaLabel="Order process"
        graph={steps}
        layout={layout}
        fitToViewOnLayout={{ padding: 32, extent: 'rendered', maxZoom: 1.25 }}
        onReady={setView}
        style={{ height: 420 }}
      />
    </div>
  )
}
