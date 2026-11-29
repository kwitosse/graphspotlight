import type { RawGraph } from '@graphspotlight/core'

export const graph: RawGraph = {
  nodes: [
    { id: 'gateway', label: 'Gateway' },
    { id: 'orders', label: 'Orders' },
    { id: 'database', label: 'Database' }
  ],
  edges: [
    { id: 'go', source: 'gateway', target: 'orders' },
    { id: 'od', source: 'orders', target: 'database' }
  ]
}

export const theme = {
  backgroundColor: '#ffffff',
  node: { fill: '#2563eb', radius: 22 },
  edge: { stroke: '#475569', strokeWidth: 2 },
  label: { visible: true, fill: '#0f172a', fontSize: 14 }
}
