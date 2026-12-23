import { useState } from 'react'
import { Graph, GraphCompanion, type GraphRef } from '@graphspotlight/react'

const graph = {
  nodes: [
    { id: 'gateway', label: 'Gateway' },
    { id: 'orders', label: 'Orders' },
    { id: 'payments', label: 'Payments' }
  ],
  edges: [
    { id: 'gateway-orders', source: 'gateway', target: 'orders' },
    { id: 'orders-payments', source: 'orders', target: 'payments' }
  ]
}

export function ServiceMapWithList() {
  const [view, setView] = useState<GraphRef | null>(null)
  const [selected, setSelected] = useState('')
  return (
    <>
      <Graph
        graph={graph}
        ariaLabel="Service map"
        style={{ width: '100%', height: 260 }}
        onReady={setView}
        onSelectionChange={({ selectedNodeIds, selectedEdgeIds }) =>
          setSelected([...selectedNodeIds, ...selectedEdgeIds].join(', '))
        }
      />
      <GraphCompanion
        view={view}
        label="Services and connections"
        searchLabel="Find a service or connection"
        pageSize={10}
        selectionMode="single"
        className="service-list"
      />
      <output aria-label="Selected items">{selected || 'None'}</output>
    </>
  )
}
