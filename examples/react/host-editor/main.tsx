import React from 'react'
import { createRoot } from 'react-dom/client'
import type { RawGraph } from '@graphspotlight/core'
import {
  createEdgeEditing,
  createPortModel,
  type EdgeEditProposal
} from '@graphspotlight/editing'
import { installGraphExtension } from '@graphspotlight/engine'
import { Graph, type GraphRef } from '@graphspotlight/react'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'
import { ContextMenuExample } from './context-menu'
import { KeyboardExample } from './keyboard'
import { RendererExample } from './renderer'
import './style.css'

const initial: RawGraph = {
  nodes: [
    {
      id: 'source',
      label: 'Source',
      position: { x: -95, y: 0 },
      attributes: { ports: [{ id: 'out', side: 'right', direction: 'out' }] }
    },
    {
      id: 'target',
      label: 'Target',
      position: { x: 95, y: 0 },
      attributes: { ports: [{ id: 'in', side: 'left', direction: 'in' }] }
    }
  ],
  edges: []
}
const surfaceStyle = { height: 330 }
const viewport = { zoom: 1, center: { x: 0, y: 0 } }
const theme = { node: { radius: 30 } }
const ports = createPortModel({ getPortPosition: (node) => node.position })

function App() {
  const [graph, setGraph] = React.useState(initial)
  const liveGraph = React.useRef(graph)
  const [pending, setPending] = React.useState<{
    proposal: EdgeEditProposal
    graph: RawGraph
  } | null>(null)
  const [status, setStatus] = React.useState('Connect Source.out to Target.in.')
  const [edgeCount, setEdgeCount] = React.useState(0)
  const [useSdkStore, setUseSdkStore] = React.useState(false)
  const surface = React.useRef<HTMLDivElement>(null)
  const renderer = React.useRef<CanvasGraphRenderer | null>(null)
  const factory = React.useCallback(() => {
    const canvas = new CanvasGraphRenderer()
    renderer.current = canvas
    return canvas
  }, [])

  const replaceGraph = (next: RawGraph) => {
    liveGraph.current = next
    setGraph(next)
  }
  const connect = (api: GraphRef) => {
    const engine = api.getEngine()
    const container = surface.current?.querySelector<HTMLElement>(
      '[aria-label="Connection editor"]'
    )
    if (!engine || !container || !renderer.current) return
    const countEdges = () => setEdgeCount(engine.snapshot().edges.length)
    countEdges()
    const editing = createEdgeEditing({
      renderer: renderer.current,
      container,
      ports,
      gestures: { reconnect: false, delete: false },
      ...(new URLSearchParams(window.location.search).has('autopan')
        ? { edgeAutoPan: { edgeZonePx: 44, speedPxPerSecond: 720 } }
        : {}),
      newEdge: ({ source, target }) => ({
        id: `${source.nodeId}:${source.portId}-${target.nodeId}:${target.portId}`
      }),
      ...(useSdkStore
        ? { onEdit: () => setStatus('Committed to the SDK store.') }
        : {
            onProposal: (proposal: EdgeEditProposal) => {
              setPending({ proposal, graph: liveGraph.current })
              setStatus('Connection proposed.')
            }
          }),
      onCancel: (event) =>
        setStatus(event.message ?? `Edit cancelled (${event.reason}).`)
    })
    installGraphExtension(engine, {
      id: editing.id,
      category: editing.category,
      activate(scope) {
        scope.onCleanup(engine.store.on('graph:changed', countEdges))
        const removePortProbe = engine.onLifecycle('render:after', () => {
          if (surface.current)
            surface.current.dataset.ports = JSON.stringify(
              editing.getPortHandles()
            )
        })
        scope.onCleanup(removePortProbe)
        return editing.activate(scope)
      }
    })
  }

  const apply = () => {
    const operation = pending?.proposal.plan.operations[0]
    if (
      !pending ||
      pending.graph !== liveGraph.current ||
      !pending.proposal.isCurrent() ||
      operation?.type !== 'add-edge'
    ) {
      setStatus('The graph changed. Propose the connection again.')
    } else {
      const edges = liveGraph.current.edges ?? []
      // Recheck the controlled graph at the host's own commit boundary.
      if (edges.some((edge) => edge.id === operation.edge.id)) {
        setStatus('This connection already exists.')
      } else {
        replaceGraph({
          ...liveGraph.current,
          edges: [...edges, operation.edge]
        })
        setStatus('Applied to the controlled graph.')
      }
    }
    setPending(null)
  }

  return (
    <main>
      <h1>Host-owned edge editing</h1>
      <p>
        Drag between the centered port handles to connect two nodes. Drag near a
        node's edge to move it.
      </p>
      <label>
        <input
          type="checkbox"
          checked={useSdkStore}
          onChange={(event) => {
            setPending(null)
            setUseSdkStore(event.target.checked)
            setStatus('Editing mode changed.')
          }}
        />
        Commit edits directly to the SDK store
      </label>
      <div ref={surface} className="graph">
        <Graph
          key={Number(useSdkStore)}
          graph={graph}
          graphUpdatePolicy="preserve"
          defaultViewport={viewport}
          theme={theme}
          style={surfaceStyle}
          ariaLabel="Connection editor"
          rendererFactory={factory}
          onReady={connect}
        />
      </div>
      <p role="status">{status}</p>
      <p>
        SDK edges <output aria-label="SDK edges">{edgeCount}</output>
      </p>
      <div className="actions">
        <button type="button" disabled={!pending} onClick={apply}>
          Apply proposal
        </button>
        <button
          type="button"
          disabled={!pending}
          onClick={() => {
            setPending(null)
            setStatus('Proposal discarded.')
          }}
        >
          Discard proposal
        </button>
        <button
          type="button"
          onClick={() => {
            const current = liveGraph.current
            replaceGraph({
              ...current,
              nodes: current.nodes.map((node) =>
                node.id === 'source'
                  ? {
                      ...node,
                      label:
                        node.label === 'Source' ? 'Updated source' : 'Source'
                    }
                  : node
              )
            })
          }}
        >
          Replace graph
        </button>
      </div>
    </main>
  )
}

const demo = new URLSearchParams(window.location.search).get('demo')
createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {demo === 'context-menu' ? (
      <ContextMenuExample />
    ) : demo === 'keyboard' ? (
      <KeyboardExample />
    ) : demo === 'renderer' ? (
      <RendererExample />
    ) : (
      <App />
    )}
  </React.StrictMode>
)
