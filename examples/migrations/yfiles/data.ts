export interface Service {
  id: string
  name: string
  status: 'ok' | 'slow' | 'down'
  team?: string
}

export interface Call {
  id: string
  from: string
  to: string
}

export interface Team {
  id: string
  name: string
}

export const services: Service[] = [
  { id: 'web', name: 'Web shop', status: 'ok' },
  { id: 'gateway', name: 'Gateway', status: 'ok' },
  { id: 'checkout', name: 'Checkout', status: 'slow' },
  { id: 'catalog', name: 'Catalog', status: 'ok' },
  { id: 'orders', name: 'Orders', status: 'ok', team: 'fulfillment' },
  { id: 'database', name: 'Database', status: 'ok', team: 'fulfillment' }
]

export const calls: Call[] = [
  { id: 'web-gateway', from: 'web', to: 'gateway' },
  { id: 'gateway-checkout', from: 'gateway', to: 'checkout' },
  { id: 'gateway-catalog', from: 'gateway', to: 'catalog' },
  { id: 'checkout-orders', from: 'checkout', to: 'orders' },
  { id: 'orders-database', from: 'orders', to: 'database' },
  { id: 'catalog-database', from: 'catalog', to: 'database' }
]

export const teams: Team[] = [{ id: 'fulfillment', name: 'Fulfillment' }]

/** Added at runtime by the button in the example. */
export const payments: Service = {
  id: 'payments',
  name: 'Payments',
  status: 'ok'
}
export const paymentsCall: Call = {
  id: 'checkout-payments',
  from: 'checkout',
  to: 'payments'
}
