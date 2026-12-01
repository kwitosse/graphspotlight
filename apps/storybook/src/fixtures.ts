import type { RawGraph } from '@graphspotlight/core'

export const serviceGraph = {
  nodes: [
    { id: 'gateway', label: 'Gateway', position: { x: -115, y: 0 } },
    { id: 'orders', label: 'Orders', position: { x: 0, y: -48 } },
    { id: 'archive', label: 'Archive', position: { x: 115, y: 0 } },
    { id: 'payments', label: 'Payments', position: { x: 0, y: 65 } }
  ],
  edges: [
    { id: 'incoming', source: 'gateway', target: 'orders', directed: true },
    { id: 'persist', source: 'orders', target: 'archive', directed: true },
    { id: 'charge', source: 'orders', target: 'payments', directed: true }
  ]
} satisfies RawGraph
