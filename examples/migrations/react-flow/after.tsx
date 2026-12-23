import { useMemo, useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { GraphStyleRules } from '@graphspotlight/engine'
import { createHierarchicalLayout } from '@graphspotlight/layouts'
import { Graph } from '@graphspotlight/react'
import { fromReactFlow } from './convert'
import * as data from './data'
import type { Service } from './data'
import '../style.css'

const colors = { ok: '#16a34a', slow: '#d97706', down: '#dc2626' }

// Keep these outside the component. A new layout object rebuilds the view.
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
  const [nodes, setNodes] = useState(data.nodes)
  const [edges, setEdges] = useState(data.edges)
  const [details, setDetails] = useState('Select a service.')
  const graph = useMemo(() => fromReactFlow(nodes, edges), [nodes, edges])

  function addPayments() {
    setNodes([...nodes, data.payments])
    setEdges([...edges, data.paymentsCall])
  }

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
          const data = nodes.find(({ id }) => id === selectedNodeIds[0])?.data
          setDetails(
            data ? `${data.label}: ${data.status}` : 'Select a service.'
          )
        }}
      />
      <button disabled={nodes.length > 6} onClick={addPayments}>
        Add Payments
      </button>
      <p aria-live="polite">{details}</p>
    </>
  )
}

createRoot(document.querySelector('#root')!).render(<App />)
