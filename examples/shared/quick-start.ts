import type { RawGraph } from '@graphora/core'
import { GRAPHORA_STYLE_ATTRIBUTE } from '@graphora/renderer'

const services = [
  { id: 'gateway', label: 'Gateway', data: { kind: 'service' } },
  { id: 'orders', label: 'Orders', data: { kind: 'service' } },
  { id: 'database', label: 'Database', data: { kind: 'storage' } }
]

export const graph: RawGraph = {
  nodes: services.map((service) => ({
    ...service,
    attributes: {
      [GRAPHORA_STYLE_ATTRIBUTE]: {
        fill: service.data.kind === 'storage' ? '#0f766e' : '#2563eb'
      }
    }
  })),
  edges: [
    { source: 'gateway', target: 'orders', directed: true },
    { source: 'orders', target: 'database', directed: true }
  ]
}

export const withPayments: RawGraph = {
  nodes: [...graph.nodes, { id: 'payments', label: 'Payments' }],
  edges: [
    ...(graph.edges ?? []),
    { source: 'orders', target: 'payments', directed: true }
  ]
}

export const colors = {
  node: { fill: '#2563eb', radius: 18 },
  edge: { arrow: { end: true } },
  label: { visible: true }
}
