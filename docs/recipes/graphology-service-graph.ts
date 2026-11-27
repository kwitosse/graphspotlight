import Graphology from 'graphology'

type Tier = 'edge' | 'core' | 'data'
const color: Record<Tier, string> = {
  edge: '#312c85',
  core: '#0f766e',
  data: '#a16207'
}
// key, label, team, tier, x, y (null: not laid out yet)
const services: [string, string, string, Tier, number | null, number | null][] =
  [
    ['gateway', 'Gateway', 'Edge', 'edge', 0, 0],
    ['auth', 'Auth', 'Identity', 'core', -160, 120],
    ['orders', 'Orders', 'Commerce', 'core', 160, 120],
    ['payments', 'Payments', 'Commerce', 'core', 320, 240],
    ['inventory', 'Inventory', 'Fulfilment', 'core', 0, 240],
    ['shipping', 'Shipping', 'Fulfilment', 'core', 160, 360],
    ['queue', 'Events', 'Platform', 'data', -160, 360],
    ['orders-db', 'Orders DB', 'Commerce', 'data', 320, 360],
    ['orders-db-replica', 'Orders DB replica', 'Commerce', 'data', 480, 360],
    ['ledger', 'Ledger', 'Finance', 'data', null, null]
  ]
// key, source, target, protocol, critical, label
const calls: [string, string, string, string, boolean, string?][] = [
  ['gateway-auth', 'gateway', 'auth', 'http', true],
  ['gateway-orders', 'gateway', 'orders', 'http', true, 'checkout'],
  // Two keyed calls between the same services stay distinct.
  [
    'orders-payments-authorize',
    'orders',
    'payments',
    'grpc',
    true,
    'authorize'
  ],
  ['orders-payments-refund', 'orders', 'payments', 'grpc', false, 'refund'],
  ['orders-inventory', 'orders', 'inventory', 'grpc', true],
  ['orders-db', 'orders', 'orders-db', 'sql', true],
  ['orders-events', 'orders', 'queue', 'amqp', false],
  ['events-shipping', 'queue', 'shipping', 'amqp', false],
  ['payments-ledger', 'payments', 'ledger', 'sql', true],
  ['payments-retry', 'payments', 'payments', 'local', false, 'retry']
]

// A service graph as a Sigma.js/Graphology application typically holds it:
// Sigma display keys (size, color, type) next to domain data, keyed parallel
// edges, one undirected peer link, a retry self-loop, one node that has not
// been laid out yet and graph-level metadata.
export function createServiceGraph() {
  const graph = new Graphology({
    type: 'mixed',
    multi: true,
    allowSelfLoops: true
  })
  graph.replaceAttributes({ name: 'checkout', exportedBy: 'service-catalog' })
  for (const [key, label, team, tier, x, y] of services)
    graph.addNode(key, {
      label,
      ...(x === null || y === null ? {} : { x, y }),
      size: tier === 'core' ? 14 : 10,
      color: color[tier],
      owner: { team, oncall: `${team.toLowerCase()}-oncall` },
      tier,
      tags: tier === 'data' ? ['stateful'] : []
    })
  for (const [key, source, target, protocol, critical, label] of calls)
    graph.addDirectedEdgeWithKey(key, source, target, {
      ...(label === undefined ? {} : { label }),
      type: 'arrow',
      size: critical ? 3 : 1,
      color: critical ? '#b91c1c' : '#707069',
      protocol,
      sla: { critical, p99Ms: critical ? 250 : 1000 }
    })
  graph.addUndirectedEdgeWithKey(
    'orders-db-replication',
    'orders-db',
    'orders-db-replica',
    {
      type: 'line',
      size: 1,
      color: '#707069',
      protocol: 'replication',
      sla: { critical: false, p99Ms: 5000 }
    }
  )
  return graph
}
