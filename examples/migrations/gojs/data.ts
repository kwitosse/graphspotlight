export interface Service {
  key: string
  text: string
  status?: 'ok' | 'slow' | 'down'
  isGroup?: boolean
  group?: string
}

export interface Call {
  key: string
  from: string
  to: string
}

export const services: Service[] = [
  { key: 'fulfillment', text: 'Fulfillment', isGroup: true },
  { key: 'web', text: 'Web shop', status: 'ok' },
  { key: 'gateway', text: 'Gateway', status: 'ok' },
  { key: 'checkout', text: 'Checkout', status: 'slow' },
  { key: 'catalog', text: 'Catalog', status: 'ok' },
  { key: 'orders', text: 'Orders', status: 'ok', group: 'fulfillment' },
  { key: 'database', text: 'Database', status: 'ok', group: 'fulfillment' }
]

const call = (from: string, to: string): Call => ({
  key: `${from}-${to}`,
  from,
  to
})

export const calls: Call[] = [
  call('web', 'gateway'),
  call('gateway', 'checkout'),
  call('gateway', 'catalog'),
  call('checkout', 'orders'),
  call('orders', 'database'),
  call('catalog', 'database')
]

/** Added at runtime by the button in the example. */
export const payments: Service = {
  key: 'payments',
  text: 'Payments',
  status: 'ok'
}
export const paymentsCall = call('checkout', 'payments')
