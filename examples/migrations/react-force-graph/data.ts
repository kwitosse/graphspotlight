import type { LinkObject, NodeObject } from 'react-force-graph-2d'

export interface Service {
  id: string
  name: string
  status: 'ok' | 'slow' | 'down'
}

export interface GraphData {
  nodes: NodeObject<Service>[]
  links: LinkObject<Service>[]
}

export const graphData: GraphData = {
  nodes: [
    { id: 'web', name: 'Web shop', status: 'ok' },
    { id: 'gateway', name: 'Gateway', status: 'ok' },
    { id: 'checkout', name: 'Checkout', status: 'slow' },
    { id: 'catalog', name: 'Catalog', status: 'ok' },
    { id: 'orders', name: 'Orders', status: 'ok' },
    { id: 'database', name: 'Database', status: 'ok' }
  ],
  links: [
    { source: 'web', target: 'gateway' },
    { source: 'gateway', target: 'checkout' },
    { source: 'gateway', target: 'catalog' },
    { source: 'checkout', target: 'orders' },
    { source: 'orders', target: 'database' },
    { source: 'catalog', target: 'database' }
  ]
}

/** The known nodes stay the same objects, because the library keeps x and y in them. */
export const withPayments = ({ nodes, links }: GraphData): GraphData => ({
  nodes: [...nodes, { id: 'payments', name: 'Payments', status: 'ok' }],
  links: [...links, { source: 'checkout', target: 'payments' }]
})
