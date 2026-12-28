import { useMemo, useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { GraphStyleRules } from '@graphspotlight/engine'
import { createHierarchicalLayout } from '@graphspotlight/layouts'
import { Graph } from '@graphspotlight/react'
import { fromForceGraph } from './convert'
import * as data from './data'
import type { Service } from './data'
import '../style.css'

const colors = { ok: '#16a34a', slow: '#d97706', down: '#dc2626' }

// Keep style rules outside the component, or memoize them.
const layout = createHierarchicalLayout({ nodeSpacing: 120 })
const styleRules: GraphStyleRules<Service> = {
  nodes: [
    {
      id: 'status',
      appearance: (node) => ({
        node: { fill: colors[node.data?.status ?? 'ok'] }
      })
    }
  ]
}

function App() {
  const [graphData, setGraphData] = useState(data.graphData)
  const [details, setDetails] = useState('Select a service.')
  const graph = useMemo(() => fromForceGraph(graphData), [graphData])

  return (
    <>
      <Graph
        className="graph"
        graph={graph}
        layout={layout}
        styleRules={styleRules}
        graphUpdatePolicy="preserve"
        fitToViewOnLayout={{ padding: 32, extent: 'rendered' }}
        ariaLabel="Service map"
        onSelectionChange={({ selectedNodeIds }) => {
          const service = graphData.nodes.find(
            ({ id }) => id === selectedNodeIds[0]
          )
          setDetails(
            service ? `${service.name}: ${service.status}` : 'Select a service.'
          )
        }}
      />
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
