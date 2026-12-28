import { useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import ForceGraph2D, {
  type ForceGraphMethods,
  type LinkObject,
  type NodeObject
} from 'react-force-graph-2d'
import * as data from './data'
import type { Service } from './data'
import '../style.css'

const colors = { ok: '#16a34a', slow: '#d97706', down: '#dc2626' }

function App() {
  const view = useRef<
    ForceGraphMethods<NodeObject<Service>, LinkObject<Service>> | undefined
  >(undefined)
  const [graphData, setGraphData] = useState(data.graphData)
  const [details, setDetails] = useState('Select a service.')

  return (
    <>
      <div className="graph">
        <ForceGraph2D<Service>
          ref={view}
          width={900}
          height={480}
          graphData={graphData}
          dagMode="td"
          dagLevelDistance={40}
          // Compute the layout before the first picture instead of showing it move.
          warmupTicks={200}
          cooldownTicks={0}
          onEngineStop={() => view.current?.zoomToFit(0, 60)}
          nodeColor={(node) => colors[node.status]}
          nodeCanvasObjectMode={() => 'after'}
          nodeCanvasObject={(node, context, scale) => {
            context.font = `${13 / scale}px system-ui`
            context.textAlign = 'center'
            context.textBaseline = 'top'
            context.fillStyle = '#172033'
            context.fillText(node.name, node.x!, node.y! + 6)
          }}
          linkColor={() => '#94a3b8'}
          linkDirectionalArrowLength={4}
          linkDirectionalArrowRelPos={1}
          onNodeClick={(node) => setDetails(`${node.name}: ${node.status}`)}
          onBackgroundClick={() => setDetails('Select a service.')}
        />
      </div>
      <button
        disabled={graphData.nodes.length > 6}
        onClick={() => setGraphData(data.withPayments)}
      >
        Add Payments
      </button>
      <p aria-live="polite">{details}</p>
    </>
  )
}

createRoot(document.querySelector('#root')!).render(<App />)
