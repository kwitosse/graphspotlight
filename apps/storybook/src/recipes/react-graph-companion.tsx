import { useState } from 'react'
import { Graph, GraphCompanion, type GraphRef } from '@graphspotlight/react'

const graph = {
  nodes: [
    { id: 'gateway', label: 'Gateway', data: { team: 'Platform' } },
    { id: 'orders', label: 'Orders', data: { team: 'Shop' } },
    { id: 'payments', label: 'Payments', data: { team: 'Billing' } }
  ],
  edges: [
    { id: 'gateway-orders', source: 'gateway', target: 'orders' },
    { id: 'orders-payments', source: 'orders', target: 'payments' }
  ]
}

export function ServiceMapWithList() {
  const [view, setView] = useState<GraphRef<{ team: string }> | null>(null)
  const [selected, setSelected] = useState('')
  const [edges, setEdges] = useState(true)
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
      <label>
        <input
          type="checkbox"
          checked={edges}
          onChange={(event) => setEdges(event.target.checked)}
        />{' '}
        List connections
      </label>
      <GraphCompanion
        view={view}
        label="Services and connections"
        searchLabel="Find a service or connection"
        pageSize={10}
        selectionMode="single"
        edges={edges}
        searchText={(node) => `team ${node.data?.team}`}
        className="service-list"
      />
      <output aria-label="Selected items">{selected || 'None'}</output>
    </>
  )
}
