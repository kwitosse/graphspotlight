import Graphology from 'graphology'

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

  const service = (
    key: string,
    label: string,
    team: string,
    tier: 'edge' | 'core' | 'data',
    position: { x: number; y: number } | null,
    color: string
  ) =>
    graph.addNode(key, {
      label,
      ...(position ?? {}),
      size: tier === 'core' ? 14 : 10,
      color,
      owner: { team, oncall: `${team.toLowerCase()}-oncall` },
      tier,
      tags: tier === 'data' ? ['stateful'] : []
    })

  service('gateway', 'Gateway', 'Edge', 'edge', { x: 0, y: 0 }, '#312c85')
  service('auth', 'Auth', 'Identity', 'core', { x: -160, y: 120 }, '#0f766e')
  service('orders', 'Orders', 'Commerce', 'core', { x: 160, y: 120 }, '#0f766e')
  service(
    'payments',
    'Payments',
    'Commerce',
    'core',
    { x: 320, y: 240 },
    '#0f766e'
  )
  service(
    'inventory',
    'Inventory',
    'Fulfilment',
    'core',
    { x: 0, y: 240 },
    '#0f766e'
  )
  service(
    'shipping',
    'Shipping',
    'Fulfilment',
    'core',
    { x: 160, y: 360 },
    '#0f766e'
  )
  service('queue', 'Events', 'Platform', 'data', { x: -160, y: 360 }, '#a16207')
  service(
    'orders-db',
    'Orders DB',
    'Commerce',
    'data',
    { x: 320, y: 360 },
    '#a16207'
  )
  service(
    'orders-db-replica',
    'Orders DB replica',
    'Commerce',
    'data',
    { x: 480, y: 360 },
    '#a16207'
  )
  service('ledger', 'Ledger', 'Finance', 'data', null, '#a16207')

  const dependency = (
    key: string,
    source: string,
    target: string,
    protocol: string,
    critical: boolean,
    label?: string
  ) =>
    graph.addDirectedEdgeWithKey(key, source, target, {
      ...(label === undefined ? {} : { label }),
      type: 'arrow',
      size: critical ? 3 : 1,
      color: critical ? '#b91c1c' : '#707069',
      protocol,
      sla: { critical, p99Ms: critical ? 250 : 1000 }
    })

  dependency('gateway-auth', 'gateway', 'auth', 'http', true)
  dependency('gateway-orders', 'gateway', 'orders', 'http', true, 'checkout')
  // Two keyed calls between the same services stay distinct.
  dependency(
    'orders-payments-authorize',
    'orders',
    'payments',
    'grpc',
    true,
    'authorize'
  )
  dependency(
    'orders-payments-refund',
    'orders',
    'payments',
    'grpc',
    false,
    'refund'
  )
  dependency('orders-inventory', 'orders', 'inventory', 'grpc', true)
  dependency('orders-db', 'orders', 'orders-db', 'sql', true)
  dependency('orders-events', 'orders', 'queue', 'amqp', false)
  dependency('events-shipping', 'queue', 'shipping', 'amqp', false)
  dependency('payments-ledger', 'payments', 'ledger', 'sql', true)
  dependency('payments-retry', 'payments', 'payments', 'local', false, 'retry')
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
