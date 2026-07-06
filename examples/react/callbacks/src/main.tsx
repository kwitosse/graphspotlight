import * as React from 'react'
import { createRoot } from 'react-dom/client'

import { createCircularLayout } from '@graphora/layouts'
import { Graph, type GraphRef, type GraphSelectionState } from '@graphora/react'

import './style.css'

const graph = {
  nodes: [
    { id: 'plan', label: 'Plan' },
    { id: 'build', label: 'Build' },
    { id: 'verify', label: 'Verify' },
    { id: 'ship', label: 'Ship' }
  ],
  edges: [
    { source: 'plan', target: 'build', directed: true },
    { source: 'build', target: 'verify', directed: true },
    { source: 'verify', target: 'ship', directed: true }
  ]
}

function App(): React.ReactElement {
  const graphRef = React.useRef<GraphRef | null>(null)
  const [status, setStatus] = React.useState('Click a node')
  const [selection, setSelection] = React.useState<GraphSelectionState>({
    selectedNodeIds: [],
    selectedEdgeIds: []
  })

  return (
    <section className="callback-layout">
      <Graph
        ref={graphRef}
        graph={graph}
        layout={createCircularLayout({ radius: 130 })}
        fitToViewOnLayout={{ padding: 56 }}
        ariaLabel="React callback graph example"
        className="graph-surface"
        selection={selection}
        onNodeClick={(event) => {
          setStatus(`Selected ${String(event.nodeId)}`)
          setSelection({
            selectedNodeIds: [event.nodeId],
            selectedEdgeIds: []
          })
        }}
        onCanvasClick={() => {
          setStatus('Selection cleared')
          setSelection({ selectedNodeIds: [], selectedEdgeIds: [] })
        }}
        onSelectionChange={setSelection}
        onReady={(api) => {
          graphRef.current = api
        }}
      />
      <aside className="status-panel">
        <h2>Callback State</h2>
        <p id="status">{status}</p>
        <code>
          selectedNodeIds: [{selection.selectedNodeIds.map(String).join(', ')}]
        </code>
        <button
          type="button"
          onClick={() => {
            graphRef.current?.fitToView({ padding: 56 })
            setStatus('Fit to view')
          }}
        >
          Fit
        </button>
      </aside>
    </section>
  )
}

createRoot(document.querySelector('#root') as HTMLElement).render(<App />)
