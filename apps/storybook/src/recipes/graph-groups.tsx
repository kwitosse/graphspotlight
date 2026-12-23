import { useState } from 'react'
import { Graph, GraphControls } from '@graphspotlight/react'

const graph = {
  nodes: [
    { id: 'web', label: 'Web' },
    { id: 'orders', label: 'Orders' },
    { id: 'payments', label: 'Payments' },
    { id: 'orders-db', label: 'Orders data' },
    { id: 'payments-db', label: 'Payments data' }
  ],
  edges: [
    { id: 'web-orders', source: 'web', target: 'orders' },
    { id: 'orders-payments', source: 'orders', target: 'payments' },
    { id: 'orders-data', source: 'orders', target: 'orders-db' },
    { id: 'payments-data', source: 'payments', target: 'payments-db' }
  ]
}

const groups = [
  { id: 'shop', label: 'Shop', nodeIds: ['orders', 'payments'] },
  {
    id: 'data',
    label: 'Databases',
    parentId: 'shop',
    nodeIds: ['orders-db', 'payments-db']
  }
]

export function GroupedServices() {
  const [closed, setClosed] = useState<readonly string[]>(['data'])
  return (
    <>
      <Graph
        graph={graph}
        groups={groups}
        collapsedGroupIds={closed}
        onCollapsedGroupsChange={setClosed}
        ariaLabel="Grouped services"
        style={{ width: '100%', height: 460 }}
      >
        <GraphControls position="top-left" />
      </Graph>
      <button type="button" onClick={() => setClosed([])}>
        Open all groups
      </button>
      <output aria-label="Closed groups">{closed.join(', ') || 'None'}</output>
    </>
  )
}
