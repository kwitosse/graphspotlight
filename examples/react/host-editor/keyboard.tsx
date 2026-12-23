import React from 'react'
import type { RawGraph } from '@graphspotlight/core'
import {
  createEdgeEditing,
  createEditHistory,
  type EdgeConnectionSession,
  type EdgeConnectionStart,
  type EdgeEditingController,
  type EditHistory
} from '@graphspotlight/editing'
import { installGraphExtension, type GraphEngine } from '@graphspotlight/engine'
import { Graph, type GraphRef } from '@graphspotlight/react'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'

const graph: RawGraph = {
  nodes: [
    {
      id: 'source',
      label: 'Source',
      position: { x: -125, y: 0 },
      attributes: { ports: [{ id: 'out', side: 'right', direction: 'out' }] }
    },
    {
      id: 'target',
      label: 'Target',
      position: { x: 20, y: -68 },
      attributes: { ports: [{ id: 'in', side: 'left', direction: 'in' }] }
    },
    {
      id: 'backup',
      label: 'Backup',
      position: { x: 140, y: 0 },
      attributes: {
        ports: [
          { id: 'in', side: 'left', direction: 'in' },
          { id: 'out', side: 'right', direction: 'out' }
        ]
      }
    },
    {
      id: 'occupied',
      label: 'Occupied',
      position: { x: 20, y: 68 },
      attributes: {
        ports: [{ id: 'in', side: 'left', direction: 'in', maxConnections: 1 }]
      }
    }
  ],
  edges: [
    {
      id: 'reserved',
      source: 'source',
      target: 'occupied',
      directed: true,
      attributes: { sourcePort: 'out', targetPort: 'in' }
    }
  ]
}

const destinations = [
  ['target', 'in', 'Target input'],
  ['backup', 'in', 'Backup input'],
  ['backup', 'out', 'Backup output'],
  ['occupied', 'in', 'Occupied input']
] as const

export function KeyboardExample() {
  const surface = React.useRef<HTMLDivElement>(null)
  const renderer = React.useRef<CanvasGraphRenderer | null>(null)
  const runtime = React.useRef<{
    editing: EdgeEditingController
    history: EditHistory
    engine: GraphEngine
  } | null>(null)
  const active = React.useRef<EdgeConnectionSession | null>(null)
  const initiator = React.useRef<HTMLButtonElement | null>(null)
  const destination = React.useRef<HTMLSelectElement>(null)
  const approve = React.useRef<HTMLButtonElement>(null)
  const approval = React.useRef<((approved: boolean) => void) | null>(null)
  const [editing, setEditing] = React.useState(false)
  const [valid, setValid] = React.useState(false)
  const [awaitingApproval, setAwaitingApproval] = React.useState(false)
  const [status, setStatus] = React.useState('Choose a connection action.')
  const [edge, setEdge] =
    React.useState<ReturnType<GraphEngine['store']['getEdge']>>()
  const [batches, setBatches] = React.useState(0)
  const [history, setHistory] = React.useState({
    canUndo: false,
    canRedo: false
  })
  const factory = React.useCallback(() => {
    const canvas = new CanvasGraphRenderer()
    renderer.current = canvas
    return canvas
  }, [])

  React.useLayoutEffect(() => {
    if (awaitingApproval) approve.current?.focus()
    else if (editing) destination.current?.focus()
    else {
      initiator.current?.focus()
      initiator.current = null
    }
  }, [editing, awaitingApproval])

  function finish(message: string) {
    active.current = null
    approval.current?.(false)
    approval.current = null
    setAwaitingApproval(false)
    setEditing(false)
    setStatus(message)
  }

  function ready(api: GraphRef) {
    const engine = api.getEngine()
    const container = surface.current?.querySelector<HTMLElement>(
      '[aria-label="Port connections"]'
    )
    if (!engine || !container || !renderer.current) return
    const history = createEditHistory(engine.store)
    const editing = createEdgeEditing({
      renderer: renderer.current,
      container,
      history,
      newEdge: () => ({ id: 'connection' }),
      isEdgeEditable: (edge) => edge.id !== 'reserved',
      confirm: () =>
        new Promise<boolean>((resolve) => {
          approval.current = resolve
          setAwaitingApproval(true)
        }),
      onEdit: ({ kind }) =>
        finish(
          kind === 'create' ? 'Connection created.' : 'Connection reconnected.'
        ),
      onCancel: ({ reason, message }) =>
        finish(
          message ??
            (reason === 'declined'
              ? 'Connection declined.'
              : 'Connection cancelled.')
        )
    })
    const current = { engine, editing, history }
    runtime.current = current
    installGraphExtension(engine, {
      id: editing.id,
      category: editing.category,
      activate(scope) {
        scope.onCleanup(() => {
          history.dispose()
          if (runtime.current === current) runtime.current = null
        })
        scope.onCleanup(history.onChange(setHistory))
        scope.onCleanup(
          engine.store.on('graph:batch-applied', () => {
            setBatches((count) => count + 1)
            setEdge(engine.store.getEdge('connection'))
          })
        )
        return editing.activate(scope)
      }
    })
  }

  function start(input: EdgeConnectionStart, button: HTMLButtonElement) {
    const result = runtime.current?.editing.startConnection(input)
    if (!result) return
    if (!result.ok) {
      setStatus(result.message)
      return
    }
    active.current = result.session
    initiator.current = button
    setValid(false)
    setEditing(true)
    setStatus('Choose a destination port.')
  }

  function decide(approved: boolean) {
    const resolve = approval.current
    approval.current = null
    resolve?.(approved)
  }

  return (
    <main>
      <h1>Connect ports by keyboard</h1>
      <p>
        Choose an action and a destination port. Confirm the choice, then
        approve the edit. Escape cancels the attempt.
      </p>
      <div ref={surface} className="graph">
        <Graph
          graph={graph}
          style={{ height: 270 }}
          defaultViewport={{ zoom: 1 }}
          ariaLabel="Port connections"
          rendererFactory={factory}
          onReady={ready}
        />
      </div>
      <div className="actions">
        <button
          type="button"
          disabled={editing}
          onClick={(event) =>
            start(
              { kind: 'create', from: { nodeId: 'source', portId: 'out' } },
              event.currentTarget
            )
          }
        >
          Start from Source output
        </button>
        <button
          type="button"
          disabled={editing || !edge}
          onClick={(event) =>
            start(
              { kind: 'reconnect', edgeId: 'connection', end: 'target' },
              event.currentTarget
            )
          }
        >
          Move connection target
        </button>
      </div>
      {editing && (
        <form
          className="actions"
          onSubmit={async (event) => {
            event.preventDefault()
            const session = active.current
            const result = await session?.confirm()
            if (result && !result.ok && active.current === session)
              setStatus(result.message)
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape' && active.current?.cancel('escape'))
              event.preventDefault()
          }}
        >
          <label>
            Destination port
            <select
              ref={destination}
              defaultValue=""
              disabled={awaitingApproval}
              aria-describedby="connection-status"
              onChange={(event) => {
                const [nodeId, portId] =
                  destinations[Number(event.target.value)]
                const result = active.current?.chooseTarget({ nodeId, portId })
                setValid(result?.ok ?? false)
                setStatus(
                  result?.ok ? 'Destination is valid.' : (result?.message ?? '')
                )
              }}
            >
              <option value="" disabled>
                Choose a port
              </option>
              {destinations.map(([node, port, label], i) => (
                <option key={`${node}.${port}`} value={i}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" disabled={!valid || awaitingApproval}>
            Confirm connection
          </button>
          <button type="button" onClick={() => active.current?.cancel()}>
            Cancel connection
          </button>
          {awaitingApproval && (
            <>
              <button ref={approve} type="button" onClick={() => decide(true)}>
                Approve edit
              </button>
              <button type="button" onClick={() => decide(false)}>
                Decline edit
              </button>
              <button
                type="button"
                onClick={() => {
                  const engine = runtime.current?.engine
                  engine?.store.updateNodeData('target', {
                    revision: engine.store.getVersion()
                  })
                }}
              >
                Refresh graph data
              </button>
            </>
          )}
        </form>
      )}
      <p id="connection-status" role="status">
        {status}
      </p>
      <p>
        Connection{' '}
        <output aria-label="Current connection" data-batches={batches}>
          {edge
            ? `${edge.id}: ${edge.source}.${edge.attributes.sourcePort} → ${edge.target}.${edge.attributes.targetPort}`
            : 'None'}
        </output>
      </p>
      <div className="actions">
        <button
          type="button"
          disabled={!history.canUndo || editing}
          onClick={() => runtime.current?.history.undo()}
        >
          Undo
        </button>
        <button
          type="button"
          disabled={!history.canRedo || editing}
          onClick={() => runtime.current?.history.redo()}
        >
          Redo
        </button>
      </div>
    </main>
  )
}
