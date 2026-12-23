import {
  Graph,
  GraphControls,
  GraphMinimap,
  GraphPanel
} from '@graphspotlight/react'

const names = ['Web', 'Gateway', 'Accounts', 'Orders', 'Payments', 'Stock']
const graph = {
  nodes: names.map((label) => ({ id: label.toLowerCase(), label })),
  edges: [
    { id: 'web-gateway', source: 'web', target: 'gateway' },
    { id: 'gateway-accounts', source: 'gateway', target: 'accounts' },
    { id: 'gateway-orders', source: 'gateway', target: 'orders' },
    { id: 'orders-payments', source: 'orders', target: 'payments' },
    { id: 'orders-stock', source: 'orders', target: 'stock' }
  ]
}

export function ServiceMapWithControls() {
  return (
    <Graph
      graph={graph}
      ariaLabel="Service map"
      style={{ width: '100%', height: 420 }}
    >
      <GraphPanel position="top-left">{graph.nodes.length} services</GraphPanel>
      <GraphControls />
      <GraphMinimap label="Service overview" />
    </Graph>
  )
}
