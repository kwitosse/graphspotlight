import type { RawGraph } from '@graphspotlight/core'

export const initialStart = 'gateway'
export const initialTarget = 'warehouse'

export const network = {
  nodes: [
    { id: 'gateway', label: 'Gateway' },
    { id: 'catalog', label: 'Catalog' },
    { id: 'payments', label: 'Payments' },
    { id: 'dispatch', label: 'Dispatch' },
    { id: 'ledger', label: 'Ledger' },
    { id: 'warehouse', label: 'Warehouse' },
    { id: 'audit', label: 'Audit' }
  ],
  edges: [
    {
      id: 'catalog-primary',
      source: 'gateway',
      target: 'catalog',
      directed: true
    },
    {
      id: 'catalog-retry',
      source: 'gateway',
      target: 'catalog',
      directed: true
    },
    {
      id: 'payments-request',
      source: 'gateway',
      target: 'payments',
      directed: true
    },
    {
      id: 'dispatch-request',
      source: 'catalog',
      target: 'dispatch',
      directed: true
    },
    {
      id: 'ledger-write',
      source: 'payments',
      target: 'ledger',
      directed: true
    },
    {
      id: 'stock-request',
      source: 'dispatch',
      target: 'warehouse',
      directed: true
    },
    { id: 'audit-check', source: 'audit', target: 'warehouse', directed: true }
  ]
} satisfies RawGraph
