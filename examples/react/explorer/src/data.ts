import type { GraphLayout } from '@graphspotlight/layouts'
import type { RawGraph } from '@graphspotlight/core'
import { GRAPHORA_STYLE_ATTRIBUTE } from '@graphspotlight/renderer'

export const kinds = ['Client', 'Service', 'Data store', 'Messaging'] as const
export type Kind = (typeof kinds)[number] | 'Package'
export interface ComponentData {
  kind: Kind
  description: string
  owner: string
  version?: string
  license?: string
  manifestPath?: string
}
export interface ConnectionData {
  purpose: string
  protocol: string
  range?: string
  manifestPath?: string
}
export const colors: Record<Kind, string> = {
  Client: '#0c0c09',
  Service: '#008572',
  'Data store': '#7753df',
  Messaging: '#ca6015',
  Package: '#324fe5'
}
// Same categories on the dark page: near-black and deep blue fills would
// vanish there, so each category keeps its hue at a readable lightness.
export const darkColors: Record<Kind, string> = {
  Client: '#d5dde9',
  Service: '#82d8bd',
  'Data store': '#b9acff',
  Messaging: '#f59e3c',
  Package: '#9bb2ff'
}
const components: [string, string, Kind, string, string][] = [
  [
    'storefront',
    'Storefront',
    'Client',
    'The customer-facing shop and checkout.',
    'Experience'
  ],
  [
    'gateway',
    'API Gateway',
    'Service',
    'Routes customer requests to internal services.',
    'Platform'
  ],
  [
    'identity',
    'Identity',
    'Service',
    'Authenticates customers and verifies sessions.',
    'Platform'
  ],
  [
    'catalog',
    'Catalog',
    'Service',
    'Provides product descriptions, prices and search.',
    'Commerce'
  ],
  [
    'orders',
    'Orders',
    'Service',
    'Coordinates checkout, payment and stock reservations.',
    'Commerce'
  ],
  [
    'payments',
    'Payments',
    'Service',
    'Authorizes charges and records payment outcomes.',
    'Billing'
  ],
  [
    'inventory',
    'Inventory',
    'Service',
    'Tracks available stock and reserves items.',
    'Fulfillment'
  ],
  [
    'notifications',
    'Notifications',
    'Service',
    'Sends order confirmations and delivery updates.',
    'Experience'
  ],
  [
    'postgres',
    'PostgreSQL',
    'Data store',
    'Stores orders, customers and payment records.',
    'Platform'
  ],
  [
    'redis',
    'Redis Cache',
    'Data store',
    'Caches sessions and frequently requested products.',
    'Platform'
  ],
  [
    'search',
    'Search Index',
    'Data store',
    'Indexes products for full-text lookup.',
    'Commerce'
  ],
  [
    'events',
    'Event Bus',
    'Messaging',
    'Delivers order events to independent consumers.',
    'Platform'
  ]
]
const connections: [string, string, string, string][] = [
  ['storefront', 'gateway', 'Browse products and submit checkout', 'HTTPS'],
  ['gateway', 'identity', 'Verify the customer session', 'HTTP'],
  ['gateway', 'catalog', 'Retrieve products and prices', 'HTTP'],
  ['gateway', 'orders', 'Create and inspect orders', 'HTTP'],
  ['orders', 'payments', 'Authorize a payment', 'HTTP'],
  ['orders', 'inventory', 'Reserve stock', 'HTTP'],
  ['orders', 'postgres', 'Persist order state', 'SQL'],
  ['orders', 'events', 'Publish order-created events', 'AMQP'],
  ['events', 'notifications', 'Deliver confirmation events', 'AMQP'],
  ['events', 'inventory', 'Deliver fulfillment events', 'AMQP'],
  ['payments', 'postgres', 'Record payment outcomes', 'SQL'],
  ['identity', 'redis', 'Read and refresh sessions', 'RESP'],
  ['identity', 'postgres', 'Look up customer accounts', 'SQL'],
  ['catalog', 'redis', 'Read cached products', 'RESP'],
  ['catalog', 'search', 'Search the product index', 'HTTP'],
  ['inventory', 'postgres', 'Read and update stock', 'SQL'],
  ['gateway', 'identity', 'Refresh delegated identity', 'OIDC'],
  ['identity', 'gateway', 'Publish authentication status', 'EVENT'],
  ['events', 'events', 'Retry undelivered events', 'AMQP']
]
export const sourceGraph: RawGraph<ComponentData, ConnectionData> = {
  nodes: components.map(([id, label, kind, description, owner]) => ({
    id,
    label,
    data: { kind, description, owner },
    attributes: {
      [GRAPHORA_STYLE_ATTRIBUTE]: { fill: colors[kind], radius: 17 }
    }
  })),
  edges: connections.map(([source, target, purpose, protocol], index) => ({
    id: `${source}-${target}-${String(index)}`,
    source,
    target,
    directed: true,
    label: protocol,
    data: { purpose, protocol },
    attributes: {
      [GRAPHORA_STYLE_ATTRIBUTE]: { curved: index === 7 || index === 12 }
    }
  }))
}

// A planar layout for this specific sample. The gateway leads to the catalog
// above and orders below. Payments sits inside the order/storage cycle, so
// its links do not cross the inventory branch.
const mapPositions: Record<string, readonly [number, number]> = {
  search: [-1, -158],
  catalog: [0, -158],
  redis: [1, -158],
  storefront: [-1, -66],
  gateway: [0, -66],
  identity: [1, -66],
  payments: [0.5, 6],
  events: [-1, 76],
  orders: [0, 76],
  postgres: [1, 76],
  notifications: [-1, 158],
  inventory: [0.5, 158]
}

export const compactServiceMap = () =>
  window.matchMedia('(max-width: 500px)').matches

export const serviceMap: GraphLayout<ComponentData, ConnectionData> = {
  name: 'service-map',
  run({ nodes }) {
    const column = compactServiceMap() ? 106 : 212
    const positions = nodes.map(({ id, key }) => {
      const [x, y] = mapPositions[id]
      return { id, key, position: { x: x * column, y } }
    })
    return {
      positions,
      bounds: {
        minX: -column,
        maxX: column,
        minY: -158,
        maxY: 158,
        width: 2 * column,
        height: 316
      }
    }
  }
}
